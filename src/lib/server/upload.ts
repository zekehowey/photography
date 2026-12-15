import { error } from '@sveltejs/kit';
import { cleanPalette, type Palette } from '#lib/color.ts';

const MAX_BYTES = 25 * 1024 * 1024;
const TYPES: Record<string, string> = { 'image/webp': 'webp', 'image/jpeg': 'jpg' };

export interface ImageUpload {
	large: File;
	thumb: File;
	ext: string;
	width: number;
	height: number;
	color: string;
	palette: Palette | null;
}

/**
 * Reads the large + thumbnail renditions (and their measurements) that the
 * browser prepared with #lib/image.ts, rejecting anything malformed.
 */
export function readImageUpload(form: FormData): ImageUpload {
	const large = form.get('large');
	const thumb = form.get('thumb');
	const width = Number(form.get('width'));
	const height = Number(form.get('height'));
	const color = String(form.get('color') ?? '');

	if (!(large instanceof File) || !(thumb instanceof File)) error(400, 'Missing image');
	const ext = TYPES[large.type];
	if (!ext || thumb.type !== large.type) error(400, 'Unsupported image type');
	if (large.size > MAX_BYTES || thumb.size > MAX_BYTES) error(413, 'Image too large');
	if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
		error(400, 'Invalid dimensions');
	}

	let palette: Palette | null;
	try {
		palette = cleanPalette(JSON.parse(String(form.get('palette') ?? 'null')));
	} catch {
		error(400, 'Invalid palette');
	}

	return {
		large,
		thumb,
		ext,
		width,
		height,
		color: /^#[0-9a-f]{6}$/i.test(color) ? color : '#888888',
		palette
	};
}

export async function storeImages(env: Env, id: string, image: ImageUpload): Promise<void> {
	const httpMetadata = { contentType: image.large.type };
	await Promise.all([
		env.PHOTOS.put(`${id}/large.${image.ext}`, await image.large.arrayBuffer(), { httpMetadata }),
		env.PHOTOS.put(`${id}/thumb.${image.ext}`, await image.thumb.arrayBuffer(), { httpMetadata })
	]);
}
