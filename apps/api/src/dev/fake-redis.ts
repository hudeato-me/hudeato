import { createHash, randomUUID } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";

// ===========================================================================
// ローカル開発用の Upstash Redis（REST API 互換）。
// better-auth の secondaryStorage と @upstash/ratelimit が使う範囲だけを、
// メモリ上で再現する。プロセスを止めると中身は消える。
// ===========================================================================

type Entry = { value: string; expiresAt: number | null };

// "OK" のようなステータス応答。値の文字列と違い base64 にしない。
class Status {
	constructor(readonly text: string) {}
}

type Reply = string | number | null | Status | Reply[];

const OK = new Status("OK");

class RedisError extends Error {}

// @upstash/ratelimit の slidingWindow（単一リージョン）が送る Lua の SHA1。
// Lua は実行できないので、この script だけを同じ結果になる関数に置き換える。
// ライブラリの更新で script が変わった場合は fake-redis.test.ts が失敗する。
const SLIDING_WINDOW_LIMIT_SHA = "977fb636fb5ceb7e98a96d1b3a1272ba018efdae";

export class MemoryRedis {
	private readonly store = new Map<string, Entry>();

	private read(key: string): Entry | undefined {
		const entry = this.store.get(key);
		if (entry?.expiresAt != null && Date.now() >= entry.expiresAt) {
			this.store.delete(key);
			return undefined;
		}
		return entry;
	}

	private set(args: string[]): Reply {
		const [key, value, ...options] = args;
		let expiresAt: number | null = null;
		let onlyIfMissing = false;
		let onlyIfExists = false;
		let keepTtl = false;
		let returnOld = false;
		for (let i = 0; i < options.length; i++) {
			const option = options[i].toUpperCase();
			if (option === "EX") expiresAt = Date.now() + Number(options[++i]) * 1000;
			else if (option === "PX") expiresAt = Date.now() + Number(options[++i]);
			else if (option === "EXAT") expiresAt = Number(options[++i]) * 1000;
			else if (option === "PXAT") expiresAt = Number(options[++i]);
			else if (option === "NX") onlyIfMissing = true;
			else if (option === "XX") onlyIfExists = true;
			else if (option === "KEEPTTL") keepTtl = true;
			else if (option === "GET") returnOld = true;
		}
		const current = this.read(key);
		const old = current?.value ?? null;
		if ((onlyIfMissing && current) || (onlyIfExists && !current)) {
			return returnOld ? old : null;
		}
		if (keepTtl) expiresAt = current?.expiresAt ?? null;
		this.store.set(key, { value, expiresAt });
		return returnOld ? old : OK;
	}

	private incrementBy(key: string, amount: number): number {
		const current = this.read(key);
		const next = Number(current?.value ?? 0) + amount;
		if (!Number.isInteger(next)) {
			throw new RedisError("ERR value is not an integer or out of range");
		}
		this.store.set(key, {
			value: String(next),
			expiresAt: current?.expiresAt ?? null,
		});
		return next;
	}

	private expireAt(key: string, expiresAt: number): number {
		const current = this.read(key);
		if (!current) return 0;
		current.expiresAt = expiresAt;
		return 1;
	}

	private ttlMs(key: string): number {
		const current = this.read(key);
		if (!current) return -2;
		return current.expiresAt == null ? -1 : current.expiresAt - Date.now();
	}

	private slidingWindowLimit(keys: string[], args: string[]): Reply {
		const [currentKey, previousKey, dynamicLimitKey] = keys;
		const [tokens, now, window, incrementBy] = args.map(Number);
		const dynamicLimit = dynamicLimitKey
			? this.read(dynamicLimitKey)?.value
			: undefined;
		const limit = dynamicLimit != null ? Number(dynamicLimit) : tokens;
		const current = Number(this.read(currentKey)?.value ?? 0);
		const previous = Math.floor(
			(1 - (now % window) / window) *
				Number(this.read(previousKey)?.value ?? 0),
		);
		if (incrementBy > 0 && previous + current >= limit) return [-1, limit];

		const next = this.incrementBy(currentKey, incrementBy);
		if (next === incrementBy) {
			this.expireAt(currentKey, Date.now() + window * 2 + 1000);
		}
		return [limit - (next + previous), limit];
	}

	private evaluate(sha: string, rest: string[]): Reply {
		const [keyCount, ...keysAndArgs] = rest;
		const keys = keysAndArgs.slice(0, Number(keyCount));
		const args = keysAndArgs.slice(Number(keyCount));
		if (sha === SLIDING_WINDOW_LIMIT_SHA) {
			return this.slidingWindowLimit(keys, args);
		}
		throw new RedisError("NOSCRIPT No matching script. Please use EVAL.");
	}

	execute(command: unknown[]): Reply {
		const [name, ...args] = command.map(String);
		switch (name?.toUpperCase()) {
			case "PING":
				return new Status("PONG");
			case "GET":
				return this.read(args[0])?.value ?? null;
			case "MGET":
				return args.map((key) => this.read(key)?.value ?? null);
			case "SET":
				return this.set(args);
			case "SETEX":
				return this.set([args[0], args[2], "EX", args[1]]);
			case "GETDEL": {
				const value = this.read(args[0])?.value ?? null;
				this.store.delete(args[0]);
				return value;
			}
			case "DEL":
			case "UNLINK":
				return args.filter((key) => this.read(key) && this.store.delete(key))
					.length;
			case "EXISTS":
				return args.filter((key) => this.read(key)).length;
			case "INCR":
				return this.incrementBy(args[0], 1);
			case "INCRBY":
				return this.incrementBy(args[0], Number(args[1]));
			case "DECR":
				return this.incrementBy(args[0], -1);
			case "EXPIRE":
				return this.expireAt(args[0], Date.now() + Number(args[1]) * 1000);
			case "PEXPIRE":
				return this.expireAt(args[0], Date.now() + Number(args[1]));
			case "TTL": {
				const ms = this.ttlMs(args[0]);
				return ms < 0 ? ms : Math.ceil(ms / 1000);
			}
			case "PTTL":
				return this.ttlMs(args[0]);
			case "EVALSHA":
				return this.evaluate(args[0], args.slice(1));
			case "EVAL": {
				const sha = createHash("sha1").update(args[0]).digest("hex");
				if (sha !== SLIDING_WINDOW_LIMIT_SHA) {
					throw new RedisError(
						"ERR ローカルの Redis はこの Lua script を実行できません",
					);
				}
				return this.evaluate(sha, args.slice(1));
			}
			default:
				throw new RedisError(`ERR unknown command '${name}'`);
		}
	}
}

const encodeReply = (reply: Reply, base64: boolean): unknown => {
	if (reply instanceof Status) {
		// クライアントは "OK" だけを base64 として読まない
		if (!base64 || reply.text === "OK") return reply.text;
		return Buffer.from(reply.text).toString("base64");
	}
	if (Array.isArray(reply)) {
		return reply.map((item) => encodeReply(item, base64));
	}
	if (typeof reply === "string" && base64) {
		return Buffer.from(reply).toString("base64");
	}
	return reply;
};

const readJsonBody = async (request: IncomingMessage): Promise<unknown> => {
	const chunks: Buffer[] = [];
	for await (const chunk of request) chunks.push(chunk as Buffer);
	return JSON.parse(Buffer.concat(chunks).toString("utf8"));
};

export interface FakeRedisServer {
	url: string;
	token: string;
	close: () => Promise<void>;
}

// 空いているポートで待ち受ける。同じマシンの API だけが使うので 127.0.0.1 に限る。
export const startFakeRedisServer = async (): Promise<FakeRedisServer> => {
	const redis = new MemoryRedis();
	const token = randomUUID();

	const server = createServer(async (request, response) => {
		const send = (status: number, body: unknown) => {
			response.writeHead(status, { "Content-Type": "application/json" });
			response.end(JSON.stringify(body));
		};
		if (request.headers.authorization !== `Bearer ${token}`) {
			return send(401, { error: "Unauthorized" });
		}

		const base64 = request.headers["upstash-encoding"] === "base64";
		const run = (command: unknown) => {
			try {
				if (!Array.isArray(command)) throw new RedisError("ERR syntax error");
				return { result: encodeReply(redis.execute(command), base64) };
			} catch (error) {
				if (!(error instanceof RedisError)) console.error(error);
				return { error: error instanceof Error ? error.message : String(error) };
			}
		};

		try {
			const body = await readJsonBody(request);
			const path = request.url?.split("?")[0];
			if (path === "/pipeline" || path === "/multi-exec") {
				return send(200, (body as unknown[]).map(run));
			}
			const reply = run(body);
			send("error" in reply ? 400 : 200, reply);
		} catch {
			send(400, { error: "ERR invalid request" });
		}
	});

	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	const { port } = server.address() as AddressInfo;

	return {
		url: `http://127.0.0.1:${port}`,
		token,
		close: () =>
			new Promise((resolve) => {
				server.close(() => resolve());
				server.closeAllConnections();
			}),
	};
};
