import { getStore } from '#lib/server/context.ts';
import type { RequestHandler } from './$types';

/** Liveness check for the container and the uptime monitor. Touches the database; reveals nothing. */
export const GET: RequestHandler = () => {
	getStore().countUsers();
	return new Response('ok', { headers: { 'content-type': 'text/plain', 'cache-control': 'no-store' } });
};
