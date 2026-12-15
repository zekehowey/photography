import { bindings, defineConfig } from 'cf/config';

export default defineConfig({
	worker: {
		name: 'lookbook',
		compatibilityDate: '2026-12-01',
		observability: { enabled: true },
		env: {
			// Photo + tag metadata. Provisioned automatically on first deploy.
			DB: bindings.d1({ name: 'lookbook' }),
			// Image files. Provisioned automatically on first deploy.
			PHOTOS: bindings.r2({ name: 'lookbook-photos' }),
			// Password that unlocks uploading/editing. Set with `cf workers secrets update`.
			ADMIN_PASSWORD: bindings.secret(),
			// "true" lets anyone with the link browse; "false" requires the password to view too.
			PUBLIC_GALLERY: bindings.text<string>('false'),
			// Slows down password guessing on /login.
			LOGIN_LIMITER: bindings.rateLimit({ namespace: '1001', simple: { limit: 10, period: 60 } })
		}
	}
});
