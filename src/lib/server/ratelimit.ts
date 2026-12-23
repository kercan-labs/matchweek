import { isIP } from 'node:net';
import { env } from './env';

type Arriving = { getClientAddress(): string; request: { headers: Headers } };

/** The other end of the connection itself: a proxy on this host, the tunnel's connector, or a test. */
function peerOf(event: Arriving): string {
	try {
		return event.getClientAddress().replace(/^::ffff:/, '');
	} catch {
		return '';
	}
}

/** Whether the request came in through the tunnel. Decided by where the connection comes from, never by a header. */
export function viaTunnel(event: Arriving): boolean {
	const peer = env().TUNNEL_PEER;
	return Boolean(peer) && peerOf(event) === peer;
}

/**
 * The visitor's address. Each way in has one header that its own proxy writes, and only that
 * one is read: Cloudflare's on the tunnel, the last X-Forwarded-For entry behind the host's
 * proxy. A header for the other way in is whatever the visitor typed, and is ignored.
 */
export function visitorAddress(event: Arriving): string {
	const headers = event.request.headers;
	if (viaTunnel(event)) {
		const stated = headers.get('cf-connecting-ip')?.trim() ?? '';
		return isIP(stated) ? stated : '';
	}
	if (env().FORWARDED_BY_PROXY === '1') {
		const last = headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() ?? '';
		if (isIP(last)) return last;
	}
	return peerOf(event);
}

/** Who is asking, for rate limits and for matching the two ends of a connection. One IPv6 customer holds a whole /64, so that is the unit. */
export function clientKey(event: Arriving): string {
	const address = visitorAddress(event);
	if (!address) return 'unknown';
	return address.includes(':') && !address.includes('.') ? address.split(':').slice(0, 4).join(':') : address;
}

/** Fixed-window in-memory rate limiter. One process serves the app, so no shared store is needed. */
export class RateLimiter {
	private readonly hits = new Map<string, { count: number; resetAt: number }>();
	private lastSweep = 0;

	constructor(
		private readonly limit: number,
		private readonly windowMs: number
	) {}

	/** Records a hit and reports whether it is allowed. */
	take(key: string, now = Date.now()): boolean {
		const entry = this.hits.get(key);
		if (!entry || entry.resetAt <= now) {
			if (this.hits.size > 10_000 && now - this.lastSweep > 30_000) {
				this.lastSweep = now;
				this.sweep(now);
			}
			// Under a flood of new addresses, refuse newcomers rather than grow without bound.
			if (this.hits.size > 100_000) return false;
			this.hits.set(key, { count: 1, resetAt: now + this.windowMs });
			return true;
		}
		entry.count += 1;
		return entry.count <= this.limit;
	}

	private sweep(now: number): void {
		for (const [key, entry] of this.hits) if (entry.resetAt <= now) this.hits.delete(key);
	}
}
