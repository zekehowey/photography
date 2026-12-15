import type { Handle } from '@sveltejs/kit/hooks';
import { verifySession } from '#lib/server/auth.ts';
import { ensureSchema } from '#lib/server/schema.ts';

export const handle: Handle = async ({ event, resolve }) => {
	await ensureSchema();
	// Anyone can browse public photos; signing in unlocks uploading, editing
	// and private photos (each route checks `locals.authed`).
	event.locals.authed = await verifySession(event.cookies);
	return resolve(event);
};
