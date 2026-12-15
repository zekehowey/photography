import { env } from 'cloudflare:workers';
import { error, json } from '@sveltejs/kit';
import { cleanTags } from '#lib/tags.ts';
import { deletePhoto, setPhotoTags } from '#lib/server/db.ts';
import type { RequestHandler } from './$types';

/** Replaces a photo's tags. Body: `{ tags: [{ category, name }] }` */
export const PUT: RequestHandler = async ({ params, request, locals }) => {
	if (!locals.authed) error(401, 'Sign in to edit');
	const body = (await request.json().catch(() => null)) as { tags?: unknown } | null;
	const tags = await setPhotoTags(params.id, cleanTags(body?.tags));
	if (!tags) error(404, 'Photo not found');
	return json({ tags });
};

export const DELETE: RequestHandler = async ({ params, locals }) => {
	if (!locals.authed) error(401, 'Sign in to delete');
	const deleted = await deletePhoto(params.id);
	if (!deleted) error(404, 'Photo not found');
	await env.PHOTOS.delete([
		`${params.id}/large.${deleted.ext}`,
		`${params.id}/thumb.${deleted.ext}`
	]);
	return new Response(null, { status: 204 });
};
