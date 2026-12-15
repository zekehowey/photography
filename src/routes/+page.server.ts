import { listPhotos } from '#lib/server/db.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async () => ({ photos: await listPhotos() });
