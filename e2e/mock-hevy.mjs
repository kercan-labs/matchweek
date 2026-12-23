// A local stand-in for Hevy's OAuth and API, used only by the end-to-end tests.
// All data is synthetic. It records every write so tests can assert on it.
import { createServer } from 'node:http';

const PORT = Number(process.env.MOCK_PORT ?? 4174);
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const set = (type = 'normal', weight_kg = 80, reps = 5) => ({ index: 0, type, weight_kg, reps, rep_range: null, distance_meters: null, duration_seconds: null, custom_metric: null });
const ex = (title, id, sets) => ({ index: 0, title, exercise_template_id: id, superset_id: null, rest_seconds: 120, notes: null, sets });

const templates = [
	['SQ', 'Squat (Barbell)', 'quadriceps'], ['RDL', 'Romanian Deadlift (Barbell)', 'hamstrings'], ['LP', 'Leg Press (Machine)', 'quadriceps'],
	['BP', 'Bench Press (Barbell)', 'chest'], ['OHP', 'Overhead Press (Barbell)', 'shoulders'], ['PU', 'Pull Up', 'lats'], ['ROW', 'Seated Row (Cable)', 'upper_back']
].map(([id, title, primary_muscle_group]) => ({ id, title, type: 'weight_reps', primary_muscle_group, secondary_muscle_groups: [], is_custom: false }));

function freshUser(name) {
	const routines = [
		{ id: `${name}-push`, title: 'Push', folder_id: null, exercises: [ex('Bench Press (Barbell)', 'BP', [set('warmup', 40), set(), set(), set(), set()]), ex('Overhead Press (Barbell)', 'OHP', [set(), set(), set(), set()])] },
		{ id: `${name}-pull`, title: 'Pull', folder_id: null, exercises: [ex('Pull Up', 'PU', [set(), set(), set(), set()]), ex('Seated Row (Cable)', 'ROW', [set(), set(), set()])] },
		{ id: `${name}-legs`, title: name === 'bob' ? 'Bob secret legs' : 'Legs', folder_id: null, exercises: [ex('Squat (Barbell)', 'SQ', [set('warmup', 60), set(), set(), set(), set()]), ex('Romanian Deadlift (Barbell)', 'RDL', [set(), set(), set()]), ex('Leg Press (Machine)', 'LP', [set(), set(), set('failure')])] }
	];
	// Three workouts a week at 04:00 UTC on Tue/Wed/Thu for the last five weeks.
	const workouts = [];
	const today = new Date(); today.setUTCHours(4, 0, 0, 0);
	for (let back = 0; back < 35; back++) {
		const d = new Date(today.getTime() - back * DAY);
		const dow = d.getUTCDay();
		// Nothing in the current week: a test that wants a workout there adds it itself.
		const monday = new Date(today.getTime() - ((today.getUTCDay() + 6) % 7) * DAY); monday.setUTCHours(0, 0, 0, 0);
		if (![2, 3, 4].includes(dow) || d.getTime() >= monday.getTime()) continue;
		const r = routines[dow === 2 ? 0 : dow === 3 ? 2 : 1];
		workouts.push({ id: `${name}-w${back}`, title: r.title, routine_id: r.id, start_time: d.toISOString(), end_time: new Date(d.getTime() + HOUR).toISOString(), exercises: r.exercises });
	}
	return { id: 1000 + ++userCounter, username: name, routines, workouts, folders: [], nextFolder: 1 };
}

let userCounter = 0;
let users, current, writes, codes, tokens, counter;
let failWrites = false;
let freeUsers = new Set();
function reset() {
	failWrites = false;
	freeUsers = new Set();
	users = {};
	current = 'alice'; writes = []; codes = new Map(); tokens = new Map(); counter = 0;
}
reset();

const send = (res, status, body, headers = {}) => {
	const text = body === undefined ? '' : typeof body === 'string' ? body : JSON.stringify(body);
	res.writeHead(status, { 'content-type': typeof body === 'string' ? 'text/plain' : 'application/json', ...headers });
	res.end(text);
};
const readBody = (req) => new Promise((resolve) => { let d = ''; req.on('data', (c) => (d += c)); req.on('end', () => resolve(d)); });
const page = (items, key, url) => {
	const p = Number(url.searchParams.get('page') ?? 1), size = Number(url.searchParams.get('pageSize') ?? 10);
	return { page: p, page_count: Math.max(1, Math.ceil(items.length / size)), [key]: items.slice((p - 1) * size, p * size) };
};

createServer(async (req, res) => {
	const url = new URL(req.url, `http://localhost:${PORT}`);
	const path = url.pathname;

	if (path === '/__control/reset') { reset(); return send(res, 200, { ok: true }); }
	if (path === '/__control/user') { current = url.searchParams.get('name') ?? 'alice'; return send(res, 200, { ok: true }); }
	if (path === '/__control/writes') return send(res, 200, writes);
	if (path === '/__control/routines') return send(res, 200, users[url.searchParams.get('name') ?? current]?.routines ?? []);
	// A workout logged a moment ago from the given routine, and its removal: what the Hevy app would do.
	if (path === '/__control/workout') {
		const u = users[url.searchParams.get('name')];
		const r = u.routines.find((x) => x.id === url.searchParams.get('routine'));
		const start = new Date(Date.now() - 1000);
		u.workouts.unshift({ id: url.searchParams.get('id'), title: r.title, routine_id: r.id, start_time: start.toISOString(), end_time: new Date(start.getTime() + 500).toISOString(), exercises: r.exercises });
		return send(res, 200, { ok: true });
	}
	if (path === '/__control/unworkout') {
		const u = users[url.searchParams.get('name')];
		u.workouts = u.workouts.filter((w) => w.id !== url.searchParams.get('id'));
		return send(res, 200, { ok: true });
	}
	if (path === '/__control/revoke') { tokens.clear(); return send(res, 200, { ok: true }); }
	if (path === '/__control/failwrites') { failWrites = true; return send(res, 200, { ok: true }); }
	if (path === '/__control/free') { freeUsers.add(url.searchParams.get('name')); return send(res, 200, { ok: true }); }

	if (path === '/oauth/authorize') {
		const redirect = new URL(url.searchParams.get('redirect_uri'));
		const code = `code-${++counter}`;
		codes.set(code, { user: current, challenge: url.searchParams.get('code_challenge') });
		redirect.searchParams.set('code', code);
		redirect.searchParams.set('state', url.searchParams.get('state') ?? '');
		return send(res, 302, undefined, { location: redirect.toString() });
	}
	if (path === '/api/token' && req.method === 'POST') {
		const form = new URLSearchParams(await readBody(req));
		let user;
		if (form.get('grant_type') === 'authorization_code') {
			const entry = codes.get(form.get('code'));
			codes.delete(form.get('code'));
			if (!entry || !form.get('code_verifier')) return send(res, 400, { error: 'invalid_grant' });
			user = entry.user;
		} else {
			const entry = tokens.get(form.get('refresh_token'));
			if (!entry) return send(res, 400, { error: 'invalid_grant' });
			tokens.delete(form.get('refresh_token'));
			user = entry;
		}
		const access = `at-${user}-${++counter}`, refresh = `rt-${user}-${counter}`;
		tokens.set(access, user); tokens.set(refresh, user);
		const u = (users[user] ??= freshUser(user));
		return send(res, 200, { access_token: access, refresh_token: refresh, token_type: 'Bearer', expires_in: 3600, user_id: u.id, username: u.username, profile_pic: null });
	}

	if (path.startsWith('/v1/')) {
		const name = tokens.get((req.headers.authorization ?? '').replace('Bearer ', ''));
		if (!name) return send(res, 401, { message: 'Invalid or expired token' });
		const u = users[name];
		if (req.method !== 'GET') writes.push({ user: name, method: req.method, path, body: JSON.parse((await readBody(req)) || 'null') });
		const last = writes[writes.length - 1];

		if (req.method === 'GET' && path === '/v1/routines') return send(res, 200, page(u.routines, 'routines', url));
		if (req.method === 'GET' && path === '/v1/workouts') return send(res, 200, page(u.workouts, 'workouts', url));
		if (req.method === 'GET' && path === '/v1/routine_folders') return send(res, 200, page(u.folders, 'routine_folders', url));
		if (req.method === 'GET' && path === '/v1/exercise_templates') return send(res, 200, page(templates, 'exercise_templates', url));
		const one = /^\/v1\/routines\/([^/]+)$/.exec(path);
		if (req.method === 'GET' && one) {
			const routine = u.routines.find((r) => r.id === decodeURIComponent(one[1]));
			return routine ? send(res, 200, { routine }) : send(res, 404, { error: 'not-found' });
		}
		if (req.method !== 'GET' && failWrites) return send(res, 400, { error: 'invalid-request' });
		if (req.method === 'PUT' && one) {
			const routine = u.routines.find((r) => r.id === decodeURIComponent(one[1]));
			if (!routine) return send(res, 404, { error: 'not-found' });
			const { folder_id: _ignored, ...changes } = last.body.routine;
			Object.assign(routine, changes);
			return send(res, 200, { routine });
		}
		if (req.method === 'POST' && path === '/v1/routine_folders') {
			const folder = { id: u.nextFolder++, index: 0, title: last.body.routine_folder.title };
			u.folders.push(folder);
			return send(res, 201, folder);
		}
		if (req.method === 'POST' && path === '/v1/routines') {
			// A free Hevy account holds four routines in all.
			if (freeUsers.has(name) && u.routines.length >= 4) return send(res, 403, { error: 'routine-limit-exceeded' });
			const routine = { id: `${name}-new-${++counter}`, ...last.body.routine };
			u.routines.push(routine);
			return send(res, 201, { routine });
		}
		return send(res, 404, { error: 'not-found' });
	}
	send(res, 404, 'not found');
}).listen(PORT, '127.0.0.1', () => console.log(`mock hevy on ${PORT}`));
