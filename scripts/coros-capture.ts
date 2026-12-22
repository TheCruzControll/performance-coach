/**
 * COROS MCP capture (plan/coros-fitness-sync.md, S0). A local, one-off tool: it registers an
 * OAuth client with COROS (dynamic registration, PKCE), waits for the owner to sign in through a
 * localhost callback, then saves the raw JSON-RPC result of every MCP tool the sync will call.
 * The parsers (S1) are written against these results.
 *
 *   node scripts/coros-capture.ts [outDir]
 *
 * outDir defaults to ~/.coros-capture, outside the repo: the results are the owner's own health
 * data. Fixtures committed to the repo are made from them with the numbers changed. Tokens are
 * kept in outDir/tokens.json (mode 600) so a second run skips the sign-in.
 */
import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';

const BASE = process.env.COROS_MCP_BASE ?? 'https://mcpus.coros.com';
const MCP_URL = `${BASE}/mcp`;
const PORT = 8765;
const REDIRECT = `http://127.0.0.1:${PORT}/callback`;
const SCOPE = 'openid mcp.tools offline_access';
const outDir = process.argv[2] ?? join(homedir(), '.coros-capture');

type Tokens = {
	access_token: string;
	refresh_token?: string;
	expires_in?: number;
	client_id: string;
};

const b64url = (b: Buffer) => b.toString('base64url');

async function json(res: Response, what: string) {
	const text = await res.text();
	if (!res.ok) throw new Error(`${what}: HTTP ${res.status} ${text.slice(0, 500)}`);
	return JSON.parse(text);
}

async function register(): Promise<string> {
	const res = await fetch(`${BASE}/connect/register`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({
			client_name: 'Performance Coach (capture)',
			redirect_uris: [REDIRECT],
			grant_types: ['authorization_code', 'refresh_token'],
			response_types: ['code'],
			token_endpoint_auth_method: 'none',
			scope: SCOPE
		})
	});
	const body = await json(res, 'register');
	await save('register.json', body);
	return body.client_id;
}

function waitForCode(state: string): Promise<string> {
	return new Promise((resolve, reject) => {
		const server = createServer((req, res) => {
			const url = new URL(req.url ?? '/', REDIRECT);
			if (url.pathname !== '/callback') return void res.writeHead(404).end();
			const error = url.searchParams.get('error');
			const code = url.searchParams.get('code');
			res.writeHead(200, { 'content-type': 'text/plain' });
			res.end(error ? `COROS said: ${error}` : 'Signed in. You can close this tab.');
			server.close();
			if (error)
				reject(new Error(`authorize: ${error} ${url.searchParams.get('error_description')}`));
			else if (url.searchParams.get('state') !== state) reject(new Error('state mismatch'));
			else resolve(code!);
		});
		server.listen(PORT, '127.0.0.1');
	});
}

async function signIn(): Promise<Tokens> {
	const clientId = await register();
	const verifier = b64url(randomBytes(32));
	const challenge = b64url(createHash('sha256').update(verifier).digest());
	const state = b64url(randomBytes(16));
	const auth = new URL(`${BASE}/oauth2/authorize`);
	for (const [k, v] of Object.entries({
		response_type: 'code',
		client_id: clientId,
		redirect_uri: REDIRECT,
		scope: SCOPE,
		state,
		code_challenge: challenge,
		code_challenge_method: 'S256',
		resource: BASE
	}))
		auth.searchParams.set(k, v);
	console.log(`\nOpen this URL and sign in to COROS:\n\n${auth}\n`);
	await writeFile(join(outDir, 'authorize-url.txt'), String(auth));
	const code = await waitForCode(state);
	const res = await fetch(`${BASE}/oauth2/token`, {
		method: 'POST',
		headers: { 'content-type': 'application/x-www-form-urlencoded' },
		body: new URLSearchParams({
			grant_type: 'authorization_code',
			code,
			redirect_uri: REDIRECT,
			client_id: clientId,
			code_verifier: verifier,
			resource: BASE
		})
	});
	const tokens = { ...(await json(res, 'token')), client_id: clientId };
	await writeFile(join(outDir, 'tokens.json'), JSON.stringify(tokens, null, 2), { mode: 0o600 });
	await save(
		'token-shape.json',
		Object.fromEntries(Object.keys(tokens).map((k) => [k, typeof tokens[k]]))
	);
	return tokens;
}

async function save(name: string, value: unknown) {
	await writeFile(
		join(outDir, name),
		typeof value === 'string' ? value : JSON.stringify(value, null, 2)
	);
}

/** One JSON-RPC message from a JSON or SSE response. */
async function rpcBody(res: Response): Promise<unknown> {
	const text = await res.text();
	if (!res.ok) throw new Error(`HTTP ${res.status} ${text.slice(0, 500)}`);
	if (!text) return null;
	if ((res.headers.get('content-type') ?? '').includes('text/event-stream')) {
		const data = text
			.split('\n')
			.filter((l) => l.startsWith('data:'))
			.map((l) => l.slice(5).trim())
			.filter(Boolean);
		return JSON.parse(data.at(-1) ?? 'null');
	}
	return JSON.parse(text);
}

function mcp(token: string) {
	let session: string | null = null;
	let id = 0;
	const headers = () => ({
		authorization: `Bearer ${token}`,
		'content-type': 'application/json',
		accept: 'application/json, text/event-stream',
		'mcp-protocol-version': '2025-06-18',
		...(session ? { 'mcp-session-id': session } : {})
	});
	return {
		async call(method: string, params?: unknown) {
			const res = await fetch(MCP_URL, {
				method: 'POST',
				headers: headers(),
				body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params })
			});
			session = res.headers.get('mcp-session-id') ?? session;
			return {
				status: res.status,
				contentType: res.headers.get('content-type'),
				session,
				body: await rpcBody(res)
			};
		},
		async notify(method: string) {
			const res = await fetch(MCP_URL, {
				method: 'POST',
				headers: headers(),
				body: JSON.stringify({ jsonrpc: '2.0', method })
			});
			return res.status;
		}
	};
}

const SNAPSHOT_TOOLS: Array<[string, Record<string, unknown>]> = [
	['queryEvoLab', { section: 'overview' }],
	['queryEvoLab', { section: 'trainingLoad', days: 7 }],
	['queryEvoLab', { section: 'recovery' }],
	['queryDailyHealthData', { metrics: 'heartRate', days: 7 }],
	['querySleepHrv', { days: 7 }],
	['querySleepOverview', { days: 7 }],
	['queryDailyHealthData', { days: 7 }],
	['queryUserInfo', {}],
	['queryDevices', {}]
];

async function main() {
	await mkdir(outDir, { recursive: true });
	let tokens: Tokens;
	try {
		tokens = JSON.parse(await readFile(join(outDir, 'tokens.json'), 'utf8'));
	} catch {
		tokens = await signIn();
	}
	const client = mcp(tokens.access_token);
	const init = await client.call('initialize', {
		protocolVersion: '2025-06-18',
		capabilities: {},
		clientInfo: { name: 'performance-coach-capture', version: '0' }
	});
	await save('initialize.json', init);
	await save('initialized-notify.json', {
		status: await client.notify('notifications/initialized')
	});
	await save('tools-list.json', await client.call('tools/list'));
	for (const [name, args] of SNAPSHOT_TOOLS) {
		const result = await client.call('tools/call', { name, arguments: args });
		const suffix = args.section ?? args.metrics;
		await save(suffix ? `${name}-${suffix}.json` : `${name}.json`, result);
		console.log(`saved ${name} (${result.status})`);
	}
	const end = new Date();
	const start = new Date(end.getTime() - 30 * 86_400_000);
	const ymd = (d: Date) => d.toISOString().slice(0, 10).replaceAll('-', '');
	const records = await client.call('tools/call', {
		name: 'querySportRecords',
		arguments: { startDate: ymd(start), endDate: ymd(end), limit: 50 }
	});
	await save('querySportRecords.json', records);
	console.log(`saved querySportRecords (${records.status})`);
	// Detail and laps for the newest few activities. Each record ends with a line
	// `LabelId: <id> | SportType: <code>`; the text may be JSON-encoded, so decode it first.
	const content = (records.body as { result?: { content?: { text?: string }[] } } | null)?.result
		?.content?.[0]?.text;
	let text = content ?? '';
	try {
		const decoded: unknown = JSON.parse(text);
		if (typeof decoded === 'string') text = decoded;
	} catch {
		// Already plain text.
	}
	const ids = [...text.matchAll(/LabelId:\s*(\w+)\s*\|\s*SportType:\s*(\d+)/g)].slice(0, 3);
	for (const [, labelId, sportType] of ids) {
		const args = { labelId, sportType: Number(sportType) };
		for (const name of ['queryActivitySummary', 'queryActivityLapData']) {
			const result = await client.call('tools/call', { name, arguments: args });
			await save(`${name}-${labelId}.json`, result);
			console.log(`saved ${name} ${labelId} (${result.status})`);
		}
	}
	console.log(`\nDone. Results are in ${outDir}.`);
}

main().catch((error) => {
	console.error(error);
	process.exit(1);
});
