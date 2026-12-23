import type { User } from '#lib/server/store.ts';

declare global {
	namespace App {
		interface Error {
			message: string;
		}
		interface Locals {
			user?: User;
			sessionId?: string;
			/** The interface language of this request: the visitor's choice, else the browser's. */
			locale: import('#lib/i18n/index.ts').Locale;
		}
	}
}

export {};
