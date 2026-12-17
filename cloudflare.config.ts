import { bindings, defineConfig } from 'cf/config';

export default defineConfig({
	worker: {
		name: 'lookbook',
		compatibilityDate: '2026-12-01',
		observability: { enabled: true },
		// served at photos.howey.dev (and still at lookbook.<account>.workers.dev)
		domains: ['photos.howey.dev'],
		env: {
			// Photo + tag metadata.
			DB: bindings.d1({ id: 'a6112861-1758-4867-9ecb-443f3e6c822a', name: 'lookbook' }),
			// Image files.
			PHOTOS: bindings.r2({ name: 'lookbook-photos' }),
			// Password that unlocks uploading/editing. Set with `cf workers secrets update`.
			ADMIN_PASSWORD: bindings.secret(),
			// Slows down password guessing on /login.
			LOGIN_LIMITER: bindings.rateLimit({ namespace: '1001', simple: { limit: 10, period: 60 } })
		}
	}
});
