import { env } from 'cloudflare:workers';
import { redirect } from '@sveltejs/kit';
import type { Handle } from '@sveltejs/kit/hooks';
import { verifySession } from '#lib/server/auth.ts';
import { ensureSchema } from '#lib/server/schema.ts';

export const handle: Handle = async ({ event, resolve }) => {
	await ensureSchema();
	event.locals.authed = await verifySession(event.cookies);

	const { pathname } = event.url;
	const isPublic = env.PUBLIC_GALLERY === 'true';
	const isLogin = pathname === '/login';

	// Private mode: nothing but the login page is reachable without a session.
	if (!isPublic && !event.locals.authed && !isLogin) {
		if (pathname.startsWith('/api/') || pathname.startsWith('/img/')) {
			return new Response('Unauthorized', { status: 401 });
		}
		redirect(303, `/login?next=${encodeURIComponent(pathname + event.url.search)}`);
	}

	return resolve(event);
};
