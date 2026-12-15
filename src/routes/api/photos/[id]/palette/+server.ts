import { error, json } from '@sveltejs/kit';
import { cleanPalette } from '#lib/color.ts';
import { setPalette } from '#lib/server/db.ts';
import type { RequestHandler } from './$types';

/** Stores a colour analysis for a photo uploaded before colours were tracked. */
export const PUT: RequestHandler = async ({ params, request, locals }) => {
	if (!locals.authed) error(401, 'Sign in to edit');
	const palette = cleanPalette(await request.json().catch(() => null));
	if (!palette) error(400, 'Invalid palette');
	if (!(await setPalette(params.id, palette))) error(404, 'Photo not found');
	return json({ palette });
};
