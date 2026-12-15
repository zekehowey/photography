/**
 * Browser-side image preparation. Photos are resized before upload so the
 * Worker only ever stores two web-ready renditions:
 *   large: up to 2560px on the long edge (viewer)
 *   thumb: up to 1000px on the long edge (grid)
 */

import { analyzePalette, type Palette } from './color.ts';

export interface PreparedImage {
	large: Blob;
	thumb: Blob;
	width: number;
	height: number;
	color: string;
	palette: Palette;
}

const LARGE = 2560;
const THUMB = 1000;

async function encode(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
	return new Promise((resolve, reject) =>
		canvas.toBlob(
			(b) => (b ? resolve(b) : reject(new Error('Could not encode image'))),
			type,
			quality
		)
	);
}

function draw(bitmap: ImageBitmap, maxEdge: number): HTMLCanvasElement {
	const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
	const canvas = document.createElement('canvas');
	canvas.width = Math.max(1, Math.round(bitmap.width * scale));
	canvas.height = Math.max(1, Math.round(bitmap.height * scale));
	const ctx = canvas.getContext('2d')!;
	ctx.imageSmoothingQuality = 'high';
	ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
	return canvas;
}

function averageColor(bitmap: ImageBitmap): string {
	const canvas = draw(bitmap, 1);
	const [r, g, b] = canvas.getContext('2d')!.getImageData(0, 0, 1, 1).data;
	return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
}

export async function prepareImage(file: File): Promise<PreparedImage> {
	let bitmap: ImageBitmap;
	try {
		bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
	} catch {
		throw new Error('This browser can’t read that file. Try a JPEG, PNG or WebP.');
	}

	try {
		const largeCanvas = draw(bitmap, LARGE);
		const thumbCanvas = draw(bitmap, THUMB);

		// WebP where the browser can encode it, JPEG otherwise (older Safari).
		let large = await encode(largeCanvas, 'image/webp', 0.9);
		let thumb: Blob;
		if (large.type === 'image/webp') {
			thumb = await encode(thumbCanvas, 'image/webp', 0.82);
		} else {
			large = await encode(largeCanvas, 'image/jpeg', 0.9);
			thumb = await encode(thumbCanvas, 'image/jpeg', 0.82);
		}

		return {
			large,
			thumb,
			width: largeCanvas.width,
			height: largeCanvas.height,
			color: averageColor(bitmap),
			palette: analyzePalette(thumbCanvas)
		};
	} finally {
		bitmap.close();
	}
}
