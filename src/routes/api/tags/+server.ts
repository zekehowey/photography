import { error, json } from '@sveltejs/kit';
import { listTags } from '#lib/server/db.ts';
import type { RequestHandler } from './$types';

/** Every tag in use, for autocomplete in the browser extension. */
export const GET: RequestHandler = async ({ locals }) => {
	if (!locals.authed) error(401, 'Sign in first');
	return json({ tags: await listTags() });
};
