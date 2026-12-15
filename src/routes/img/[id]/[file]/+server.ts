import { env } from 'cloudflare:workers';
import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

/** Streams an image out of R2. Keys never change, so browsers may cache forever. */
export const GET: RequestHandler = async ({ params, request }) => {
	if (!/^[0-9a-f-]{36}$/.test(params.id) || !/^(large|thumb)\.(webp|jpg)$/.test(params.file)) {
		error(404, 'Not found');
	}

	const object = await env.PHOTOS.get(`${params.id}/${params.file}`, {
		onlyIf: request.headers
	});
	if (!object) error(404, 'Not found');

	const headers = new Headers();
	object.writeHttpMetadata(headers);
	headers.set('etag', object.httpEtag);
	headers.set(
		'cache-control',
		env.PUBLIC_GALLERY === 'true'
			? 'public, max-age=31536000, immutable'
			: 'private, max-age=31536000, immutable'
	);

	// `onlyIf` matched an If-None-Match: the browser already has it.
	if (!('body' in object)) return new Response(null, { status: 304, headers });
	return new Response(object.body, { headers });
};
