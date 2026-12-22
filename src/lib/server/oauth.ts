import { z } from 'zod';
import { open } from './crypto';
import { env } from './env';

const Started = z.object({ state: z.string().min(1).max(200), poll: z.string().min(1).max(200), expiresAt: z.number() });

/** What the browser that started a connection holds in its cookie: which state, and its own secret for picking the connection up. */
export function readStarted(raw: string | undefined): { state: string; poll: string } | undefined {
	if (!raw || raw.length > 2000) return undefined;
	try {
		const parsed = Started.parse(JSON.parse(open(env().TOKEN_ENC_KEY, Buffer.from(raw, 'base64url'), 'oauth')));
		return parsed.expiresAt > Date.now() ? parsed : undefined;
	} catch {
		return undefined;
	}
}
