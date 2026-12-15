import { env } from 'cloudflare:workers';
import { error, json } from '@sveltejs/kit';
import { cleanPalette } from '#lib/color.ts';
import { cleanTags } from '#lib/tags.ts';
import { insertPhoto } from '#lib/server/db.ts';
import type { RequestHandler } from './$types';

const MAX_BYTES = 25 * 1024 * 1024;
const TYPES: Record<string, string> = { 'image/webp': 'webp', 'image/jpeg': 'jpg' };

/**
 * Receives a photo that the browser has already resized into a large and a
 * thumbnail rendition (see #lib/image.ts), stores both in R2 and records it in D1.
 */
export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.authed) error(401, 'Sign in to upload');

	const form = await request.formData();
	const large = form.get('large');
	const thumb = form.get('thumb');
	const width = Number(form.get('width'));
	const height = Number(form.get('height'));
	const color = String(form.get('color') ?? '');

	if (!(large instanceof File) || !(thumb instanceof File)) error(400, 'Missing image');
	const ext = TYPES[large.type];
	if (!ext || thumb.type !== large.type) error(400, 'Unsupported image type');
	if (large.size > MAX_BYTES || thumb.size > MAX_BYTES) error(413, 'Image too large');
	if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
		error(400, 'Invalid dimensions');
	}

	let tags, palette;
	try {
		tags = cleanTags(JSON.parse(String(form.get('tags') ?? '[]')));
		palette = cleanPalette(JSON.parse(String(form.get('palette') ?? 'null')));
	} catch {
		error(400, 'Invalid tags or palette');
	}

	const id = crypto.randomUUID();
	const httpMetadata = { contentType: large.type };
	await Promise.all([
		env.PHOTOS.put(`${id}/large.${ext}`, await large.arrayBuffer(), { httpMetadata }),
		env.PHOTOS.put(`${id}/thumb.${ext}`, await thumb.arrayBuffer(), { httpMetadata })
	]);

	const photo = {
		id,
		width,
		height,
		color: /^#[0-9a-f]{6}$/i.test(color) ? color : '#888888',
		ext,
		palette,
		private: form.get('private') === 'true'
	};
	try {
		await insertPhoto(photo, tags);
	} catch (e) {
		await env.PHOTOS.delete([`${id}/large.${ext}`, `${id}/thumb.${ext}`]);
		throw e;
	}

	return json({ ...photo, createdAt: Date.now(), tags }, { status: 201 });
};
