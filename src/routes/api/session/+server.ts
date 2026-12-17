import { env } from 'cloudflare:workers';
import { error, json } from '@sveltejs/kit';
import { checkPassword, createToken, passwordConfigured } from '#lib/server/auth.ts';
import type { RequestHandler } from './$types';

/** Whether the request is signed in (cookie or bearer token). */
export const GET: RequestHandler = ({ locals }) =>
	json({ authed: locals.authed, configured: passwordConfigured() });

/**
 * Signs the browser extension in: `{ password }` → `{ token, expires }`.
 * The token is sent back as `Authorization: Bearer <token>`.
 */
export const POST: RequestHandler = async ({ request, getClientAddress }) => {
	const { success } = await env.LOGIN_LIMITER.limit({ key: getClientAddress() });
	if (!success) error(429, 'Too many attempts. Wait a minute.');
	const body = (await request.json().catch(() => null)) as { password?: unknown } | null;
	const password = typeof body?.password === 'string' ? body.password : '';
	if (!(await checkPassword(password))) error(401, 'Wrong password.');
	return json(await createToken());
};
