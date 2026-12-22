/** Who is asking, for rate limits and for matching the two ends of a connection. One IPv6 customer holds a whole /64, so that is the unit. */
export function clientKey(event: { getClientAddress(): string }): string {
	try {
		const address = event.getClientAddress();
		return address.includes(':') && !address.includes('.') ? address.split(':').slice(0, 4).join(':') : address;
	} catch {
		return 'unknown';
	}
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
