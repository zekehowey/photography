import { env } from 'cloudflare:workers';
import { error, json } from '@sveltejs/kit';
import { cleanTags } from '#lib/tags.ts';
import { insertPhoto, listPhotos } from '#lib/server/db.ts';
import { readImageUpload, storeImages } from '#lib/server/upload.ts';
import type { RequestHandler } from './$types';

/**
 * Receives a photo that the browser has already resized into a large and a
 * thumbnail rendition (see #lib/image.ts), stores both in R2 and records it in D1.
 */
/** Only plain web links are kept as a photo's source. */
function cleanSourceUrl(value: FormDataEntryValue | null): string | null {
	if (typeof value !== 'string' || value.length > 2000) return null;
	try {
		const url = new URL(value);
		return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
	} catch {
		return null;
	}
}

/**
 * Every photo visitors can see (private ones too when signed in), newest first.
 * Used by the Room app (room.howey.dev) to fill its picture library.
 */
export const GET: RequestHandler = async ({ locals, setHeaders }) => {
	setHeaders({ 'cache-control': locals.authed ? 'private, no-store' : 'public, max-age=60' });
	return json({ photos: await listPhotos(locals.authed) });
};

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.authed) error(401, 'Sign in to upload');

	const form = await request.formData();
	const image = readImageUpload(form);
	let tags;
	try {
		tags = cleanTags(JSON.parse(String(form.get('tags') ?? '[]')));
	} catch {
		error(400, 'Invalid tags');
	}

	const id = crypto.randomUUID();
	await storeImages(env, id, image);

	const photo = {
		id,
		width: image.width,
		height: image.height,
		color: image.color,
		ext: image.ext,
		palette: image.palette,
		private: form.get('private') === 'true',
		version: 0,
		sourceUrl: cleanSourceUrl(form.get('source'))
	};
	try {
		await insertPhoto(photo, tags);
	} catch (e) {
		await env.PHOTOS.delete([`${id}/large.${image.ext}`, `${id}/thumb.${image.ext}`]);
		throw e;
	}

	return json({ ...photo, createdAt: Date.now(), tags }, { status: 201 });
};
