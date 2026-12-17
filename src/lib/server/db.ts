import { env } from 'cloudflare:workers';
import type { Palette } from '#lib/color.ts';
import { formatTagName, type Category, type Photo, type Tag } from '#lib/tags.ts';

interface PhotoRow {
	id: string;
	width: number;
	height: number;
	color: string;
	ext: string;
	created_at: number;
	palette: string | null;
	private: number;
	version: number;
	source_url: string | null;
}

interface PhotoTagRow {
	photo_id: string;
	category: Category;
	name: string;
	slug: string;
}

/** All photos, newest first. Private ones only when `includePrivate`. */
export async function listPhotos(includePrivate: boolean): Promise<Photo[]> {
	const visible = includePrivate ? '1' : 'p.private = 0';
	const [photos, tags] = await env.DB.batch<PhotoRow | PhotoTagRow>([
		env.DB.prepare(`SELECT * FROM photos p WHERE ${visible} ORDER BY created_at DESC`),
		env.DB.prepare(
			`SELECT pt.photo_id, t.category, t.name, t.slug
			 FROM photo_tags pt
			 JOIN tags t ON t.id = pt.tag_id
			 JOIN photos p ON p.id = pt.photo_id
			 WHERE ${visible}
			 ORDER BY t.name COLLATE NOCASE`
		)
	]);

	const byPhoto = new Map<string, Tag[]>();
	for (const row of tags.results as PhotoTagRow[]) {
		const list = byPhoto.get(row.photo_id) ?? [];
		list.push({
			category: row.category,
			name: formatTagName(row.category, row.name),
			slug: row.slug
		});
		byPhoto.set(row.photo_id, list);
	}

	return (photos.results as PhotoRow[]).map((row) => ({
		id: row.id,
		width: row.width,
		height: row.height,
		color: row.color,
		ext: row.ext,
		createdAt: row.created_at,
		palette: parsePalette(row.palette),
		private: row.private === 1,
		version: row.version,
		sourceUrl: row.source_url,
		tags: byPhoto.get(row.id) ?? []
	}));
}

/** Every tag in use, for autocomplete. */
export async function listTags(): Promise<Tag[]> {
	const { results } = await env.DB.prepare(
		`SELECT category, name, slug FROM tags
		 WHERE id IN (SELECT tag_id FROM photo_tags)
		 ORDER BY name COLLATE NOCASE`
	).all<Tag>();
	return results.map(withDisplayName);
}

/** Tags stored before names were title-cased still display consistently. */
function withDisplayName(tag: Tag): Tag {
	return { ...tag, name: formatTagName(tag.category, tag.name) };
}

function parsePalette(json: string | null): Palette | null {
	if (!json) return null;
	try {
		return JSON.parse(json) as Palette;
	} catch {
		return null;
	}
}

export async function isPhotoPublic(id: string): Promise<boolean> {
	const row = await env.DB.prepare('SELECT private FROM photos WHERE id = ?')
		.bind(id)
		.first<{ private: number }>();
	return row?.private === 0;
}

export async function getPhotoExt(id: string): Promise<string | null> {
	const row = await env.DB.prepare('SELECT ext FROM photos WHERE id = ?')
		.bind(id)
		.first<{ ext: string }>();
	return row?.ext ?? null;
}

/** Records a photo's replaced images and returns its new version. */
export async function replaceImage(
	id: string,
	image: Pick<Photo, 'width' | 'height' | 'color' | 'ext' | 'palette'>
): Promise<number> {
	const row = await env.DB.prepare(
		`UPDATE photos SET width = ?, height = ?, color = ?, ext = ?, palette = ?, version = version + 1
		 WHERE id = ? RETURNING version`
	)
		.bind(
			image.width,
			image.height,
			image.color,
			image.ext,
			image.palette ? JSON.stringify(image.palette) : null,
			id
		)
		.first<{ version: number }>();
	return row?.version ?? 0;
}

export async function setPrivate(id: string, isPrivate: boolean): Promise<void> {
	await env.DB.prepare('UPDATE photos SET private = ? WHERE id = ?')
		.bind(isPrivate ? 1 : 0, id)
		.run();
}

export async function setPalette(id: string, palette: Palette): Promise<boolean> {
	const { meta } = await env.DB.prepare('UPDATE photos SET palette = ? WHERE id = ?')
		.bind(JSON.stringify(palette), id)
		.run();
	return meta.changes > 0;
}

export async function insertPhoto(
	photo: Omit<Photo, 'tags' | 'createdAt' | 'version'>,
	tags: Tag[]
): Promise<void> {
	await env.DB.batch([
		env.DB.prepare(
			'INSERT INTO photos (id, width, height, color, ext, created_at, palette, private, version, source_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)'
		).bind(
			photo.id,
			photo.width,
			photo.height,
			photo.color,
			photo.ext,
			Date.now(),
			photo.palette ? JSON.stringify(photo.palette) : null,
			photo.private ? 1 : 0,
			photo.sourceUrl
		),
		...tagStatements(photo.id, tags)
	]);
}

/** Replaces a photo's tags and returns them as stored, or null if the photo doesn't exist. */
export async function setPhotoTags(id: string, tags: Tag[]): Promise<Tag[] | null> {
	const exists = await env.DB.prepare('SELECT 1 FROM photos WHERE id = ?').bind(id).first();
	if (!exists) return null;
	const results = await env.DB.batch<Tag>([
		env.DB.prepare('DELETE FROM photo_tags WHERE photo_id = ?').bind(id),
		...tagStatements(id, tags),
		deleteUnusedTags(),
		env.DB.prepare(
			`SELECT t.category, t.name, t.slug FROM photo_tags pt JOIN tags t ON t.id = pt.tag_id
			 WHERE pt.photo_id = ? ORDER BY t.name COLLATE NOCASE`
		).bind(id)
	]);
	return results.at(-1)!.results.map(withDisplayName);
}

export async function deletePhoto(id: string): Promise<{ ext: string } | null> {
	const row = await env.DB.prepare('SELECT ext FROM photos WHERE id = ?')
		.bind(id)
		.first<{ ext: string }>();
	if (!row) return null;
	await env.DB.batch([
		env.DB.prepare('DELETE FROM photo_tags WHERE photo_id = ?').bind(id),
		env.DB.prepare('DELETE FROM photos WHERE id = ?').bind(id),
		deleteUnusedTags()
	]);
	return row;
}

export interface BulkUpdate {
	ids: string[];
	add: Tag[];
	remove: Pick<Tag, 'category' | 'slug'>[];
	private?: boolean;
}

/**
 * Adds and removes tags (and optionally sets privacy) on many photos in one
 * transaction. Returns each photo's tags afterwards.
 */
export async function bulkUpdate(update: BulkUpdate): Promise<Record<string, Tag[]>> {
	const ids = JSON.stringify(update.ids);
	const inIds = 'SELECT value FROM json_each(?)';
	const results = await env.DB.batch<PhotoTagRow>([
		...update.add.flatMap((tag) => [
			env.DB.prepare(
				'INSERT INTO tags (category, name, slug) VALUES (?, ?, ?) ON CONFLICT (category, slug) DO NOTHING'
			).bind(tag.category, tag.name, tag.slug),
			env.DB.prepare(
				`INSERT OR IGNORE INTO photo_tags (photo_id, tag_id)
				 SELECT p.id, t.id FROM photos p, tags t
				 WHERE p.id IN (${inIds}) AND t.category = ? AND t.slug = ?`
			).bind(ids, tag.category, tag.slug)
		]),
		...update.remove.map((tag) =>
			env.DB.prepare(
				`DELETE FROM photo_tags WHERE photo_id IN (${inIds})
				 AND tag_id IN (SELECT id FROM tags WHERE category = ? AND slug = ?)`
			).bind(ids, tag.category, tag.slug)
		),
		...(typeof update.private === 'boolean'
			? [
					env.DB.prepare(`UPDATE photos SET private = ? WHERE id IN (${inIds})`).bind(
						update.private ? 1 : 0,
						ids
					)
				]
			: []),
		deleteUnusedTags(),
		env.DB.prepare(
			`SELECT pt.photo_id, t.category, t.name, t.slug
			 FROM photo_tags pt JOIN tags t ON t.id = pt.tag_id
			 WHERE pt.photo_id IN (${inIds})
			 ORDER BY t.name COLLATE NOCASE`
		).bind(ids)
	]);

	const byPhoto: Record<string, Tag[]> = Object.fromEntries(update.ids.map((id) => [id, []]));
	for (const row of results.at(-1)!.results) {
		byPhoto[row.photo_id]?.push({
			category: row.category,
			name: formatTagName(row.category, row.name),
			slug: row.slug
		});
	}
	return byPhoto;
}

function tagStatements(photoId: string, tags: Tag[]): D1PreparedStatement[] {
	return tags.flatMap((tag) => [
		// The first spelling of a tag wins ("Portra 400" vs "portra 400").
		env.DB.prepare(
			'INSERT INTO tags (category, name, slug) VALUES (?, ?, ?) ON CONFLICT (category, slug) DO NOTHING'
		).bind(tag.category, tag.name, tag.slug),
		env.DB.prepare(
			`INSERT OR IGNORE INTO photo_tags (photo_id, tag_id)
			 SELECT ?, id FROM tags WHERE category = ? AND slug = ?`
		).bind(photoId, tag.category, tag.slug)
	]);
}

function deleteUnusedTags(): D1PreparedStatement {
	return env.DB.prepare('DELETE FROM tags WHERE id NOT IN (SELECT tag_id FROM photo_tags)');
}
