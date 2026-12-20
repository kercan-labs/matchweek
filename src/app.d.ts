import type { User } from '#lib/server/store.ts';

declare global {
	namespace App {
		interface Error {
			message: string;
		}
		interface Locals {
			user?: User;
			sessionId?: string;
		}
	}
}

export {};
