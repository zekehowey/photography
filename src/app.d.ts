// See https://svelte.dev/docs/kit/types#app.d.ts
declare global {
	namespace App {
		interface Locals {
			authed: boolean;
		}
		interface PageState {
			/** id of the photo open in the viewer */
			photo?: string;
		}
	}
}

export {};
