import { redirect } from '@sveltejs/kit';
import { listTags } from '#lib/server/db.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.authed) redirect(303, '/login?next=/upload');
	return { tags: await listTags() };
};
