import { error, json } from '@sveltejs/kit';
import { cleanTags, isCategory, slugify } from '#lib/tags.ts';
import { bulkUpdate } from '#lib/server/db.ts';
import type { RequestHandler } from './$types';

/**
 * Edits many photos at once.
 * Body: `{ ids: string[], add: [{ category, name }], remove: [{ category, slug }], private?: boolean }`
 */
export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.authed) error(401, 'Sign in to edit');
	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	if (!body) error(400, 'Invalid request');

	const ids = Array.isArray(body.ids)
		? [...new Set(body.ids.filter((id): id is string => typeof id === 'string'))]
		: [];
	if (ids.length === 0 || ids.length > 1000) error(400, 'Select between 1 and 1000 photos');

	const remove = (Array.isArray(body.remove) ? body.remove : []).slice(0, 100).flatMap((raw) => {
		const { category, slug } = (raw ?? {}) as Record<string, unknown>;
		return isCategory(category) && typeof slug === 'string' && slugify(slug) === slug && slug
			? [{ category, slug }]
			: [];
	});

	const tags = await bulkUpdate({
		ids,
		add: cleanTags(body.add),
		remove,
		private: typeof body.private === 'boolean' ? body.private : undefined
	});
	return json({ tags });
};
