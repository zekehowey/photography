import { env } from 'cloudflare:workers';
import { fail, redirect } from '@sveltejs/kit';
import {
	checkPassword,
	clearSession,
	createSession,
	passwordConfigured
} from '#lib/server/auth.ts';
import type { Actions, PageServerLoad } from './$types';

function safeNext(value: string | null): string {
	// only allow same-site paths
	return value && value.startsWith('/') && !value.startsWith('//') ? value : '/';
}

export const load: PageServerLoad = ({ locals, url }) => {
	if (locals.authed) redirect(303, safeNext(url.searchParams.get('next')));
	return { configured: passwordConfigured(), next: safeNext(url.searchParams.get('next')) };
};

export const actions: Actions = {
	login: async ({ request, cookies, url, getClientAddress }) => {
		const { success } = await env.LOGIN_LIMITER.limit({ key: getClientAddress() });
		if (!success) return fail(429, { message: 'Too many attempts. Wait a minute.' });

		const data = await request.formData();
		if (!(await checkPassword(String(data.get('password') ?? '')))) {
			return fail(400, { message: 'Wrong password.' });
		}
		await createSession(cookies, url.protocol === 'https:');
		redirect(303, safeNext(String(data.get('next') ?? '')));
	},
	logout: async ({ cookies }) => {
		clearSession(cookies);
		redirect(303, '/');
	}
};
