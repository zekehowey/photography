import { env } from 'cloudflare:workers';
import { error, json } from '@sveltejs/kit';
import { getPhotoExt, replaceImage } from '#lib/server/db.ts';
import { readImageUpload, storeImages } from '#lib/server/upload.ts';
import type { RequestHandler } from './$types';

/**
 * Replaces a photo's images, e.g. after cropping it. The photo's version goes
 * up so browsers fetch the new files instead of their cached copies.
 */
export const PUT: RequestHandler = async ({ params, request, locals }) => {
	if (!locals.authed) error(401, 'Sign in to edit');

	const oldExt = await getPhotoExt(params.id);
	if (!oldExt) error(404, 'Photo not found');
	const image = readImageUpload(await request.formData());

	// files first, so the database never describes images that weren't saved
	await storeImages(env, params.id, image);
	const version = await replaceImage(params.id, image);
	if (oldExt !== image.ext) {
		await env.PHOTOS.delete([`${params.id}/large.${oldExt}`, `${params.id}/thumb.${oldExt}`]);
	}

	return json({
		width: image.width,
		height: image.height,
		color: image.color,
		ext: image.ext,
		palette: image.palette,
		version
	});
};
