import { env } from 'cloudflare:workers';
import type { Cookies } from '@sveltejs/kit';

export const SESSION_COOKIE = 'lookbook_session';
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days

const encoder = new TextEncoder();

function toHex(buffer: ArrayBuffer): string {
	return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex: string): Uint8Array<ArrayBuffer> | null {
	if (!/^(?:[0-9a-f]{2})+$/.test(hex)) return null;
	const bytes = new Uint8Array(hex.length / 2);
	for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
	return bytes;
}

/**
 * Sessions are signed with a key derived from ADMIN_PASSWORD, so changing the
 * password signs everyone out.
 */
async function signingKey(): Promise<CryptoKey> {
	return crypto.subtle.importKey(
		'raw',
		await crypto.subtle.digest('SHA-256', encoder.encode(`lookbook-session:${env.ADMIN_PASSWORD}`)),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign', 'verify']
	);
}

export function passwordConfigured(): boolean {
	return typeof env.ADMIN_PASSWORD === 'string' && env.ADMIN_PASSWORD.length > 0;
}

/** Constant-time password check (compares digests, not the strings themselves). */
export async function checkPassword(candidate: string): Promise<boolean> {
	if (!passwordConfigured()) return false;
	const [a, b] = await Promise.all([
		crypto.subtle.digest('SHA-256', encoder.encode(candidate)),
		crypto.subtle.digest('SHA-256', encoder.encode(env.ADMIN_PASSWORD))
	]);
	const x = new Uint8Array(a);
	const y = new Uint8Array(b);
	let diff = 0;
	for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
	return diff === 0;
}

/**
 * A signed session token: "<expiry>.<hmac>". The same token is used as the
 * site's session cookie and, for the browser extension, as a bearer token.
 */
export async function createToken(): Promise<{ token: string; expires: number }> {
	const expires = Date.now() + MAX_AGE * 1000;
	const signature = await crypto.subtle.sign(
		'HMAC',
		await signingKey(),
		encoder.encode(String(expires))
	);
	return { token: `${expires}.${toHex(signature)}`, expires };
}

export async function verifyToken(value: string | null | undefined): Promise<boolean> {
	if (!passwordConfigured() || !value) return false;
	const [expires, hex] = value.split('.');
	const signature = hex ? fromHex(hex) : null;
	if (!signature || !/^\d+$/.test(expires) || Number(expires) < Date.now()) return false;
	return crypto.subtle.verify('HMAC', await signingKey(), signature, encoder.encode(expires));
}

export async function createSession(cookies: Cookies, secure: boolean): Promise<void> {
	const { token } = await createToken();
	cookies.set(SESSION_COOKIE, token, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure,
		maxAge: MAX_AGE
	});
}

/** Signed in by cookie (the site) or by `Authorization: Bearer` (the extension). */
export async function verifyRequest(cookies: Cookies, headers: Headers): Promise<boolean> {
	if (await verifyToken(cookies.get(SESSION_COOKIE))) return true;
	const auth = headers.get('authorization');
	return auth?.startsWith('Bearer ') ? verifyToken(auth.slice(7).trim()) : false;
}

export function clearSession(cookies: Cookies): void {
	cookies.delete(SESSION_COOKIE, { path: '/' });
}
