import { startFakeRedisServer } from "../dev/fake-redis";
import { createDiskR2 } from "../dev/fake-r2";
import worker from "../index";
import type { EmailMessage } from "../lib/auth/reset-password-email";
import type { Bindings } from "../types";
import { createTestContext } from "./setup";

// 本番と同じ Worker（src/index.ts）を、手元の DB・Redis・R2 につないで動かす。

export const API_ORIGIN = "http://localhost:8787";
export const WEB_ORIGIN = "http://localhost:3000";

export const createWorkerContext = async (overrides: Partial<Bindings> = {}) => {
	const context = createTestContext() as ReturnType<typeof createTestContext> & {
		_applyMigrations: () => Promise<void>;
	};
	await context._applyMigrations();
	const redis = await startFakeRedisServer();
	const emails: EmailMessage[] = [];
	const background: Promise<unknown>[] = [];

	const env = {
		TURSO_DATABASE_URL: `file:${context.dbPath}`,
		TURSO_AUTH_TOKEN: "",
		BETTER_AUTH_BASE_URL: API_ORIGIN,
		BETTER_AUTH_SECRET: "test-secret-key-for-integration-tests",
		UPSTASH_REDIS_REST_URL: redis.url,
		UPSTASH_REDIS_REST_TOKEN: redis.token,
		IMAGES_BUCKET: createDiskR2(`${context.dbPath}-worker-r2`),
		ENVIRONMENT: "development",
		WEB_ORIGIN,
		EMAIL: {
			send: async (message: EmailMessage) => {
				emails.push(message);
			},
		},
		EMAIL_FROM: "noreply@example.com",
		...overrides,
	} as Bindings;

	const executionContext = {
		waitUntil: (task: Promise<unknown>) => {
			background.push(task);
		},
		passThroughOnException: () => {},
		props: {},
	};

	const request = (path: string, init?: RequestInit) =>
		worker.fetch(
			new Request(`${API_ORIGIN}${path}`, init),
			env,
			executionContext as unknown as Parameters<typeof worker.fetch>[2],
		);

	let deviceCount = 0;

	// Cookie を持ち回るブラウザ1台分。レート制限が混ざらないよう IP も分ける。
	const createDevice = () => {
		const cookies = new Map<string, string>();
		deviceCount += 1;
		const ip = `203.0.113.${deviceCount}`;

		const send = async (
			path: string,
			{
				method = "GET",
				body,
				headers = {},
			}: {
				method?: string;
				body?: unknown;
				headers?: Record<string, string>;
			} = {},
		) => {
			const isForm = body instanceof FormData;
			const response = await request(path, {
				method,
				headers: {
					"cf-connecting-ip": ip,
					Origin: WEB_ORIGIN,
					Cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join("; "),
					...(body !== undefined && !isForm
						? { "Content-Type": "application/json" }
						: {}),
					...headers,
				},
				...(body !== undefined
					? { body: isForm ? body : JSON.stringify(body) }
					: {}),
			});
			for (const setCookie of response.headers.getSetCookie()) {
				const [pair] = setCookie.split(";");
				const separator = pair.indexOf("=");
				const name = pair.slice(0, separator);
				if (/Max-Age=0(;|$)/i.test(setCookie)) cookies.delete(name);
				else cookies.set(name, pair.slice(separator + 1));
			}
			return response;
		};

		return {
			cookies,
			send,
			post: (path: string, body?: unknown, headers?: Record<string, string>) =>
				send(path, { method: "POST", body, headers }),
			session: async () =>
				(await (await send("/api/auth/get-session")).json()) as {
					user: {
						id: string;
						createdAt: string;
						onboardingCompletedAt: string | null;
					};
					session: { token: string };
				} | null,
		};
	};

	const signUp = async (email: string, password = "password-123456") => {
		const device = createDevice();
		const response = await device.post("/api/auth/sign-up/email", {
			email,
			password,
			name: "テスト",
		});
		const { user } = (await response.json()) as { user: { id: string } };
		return { device, userId: user.id, email, password };
	};

	const signIn = async (email: string, password = "password-123456") => {
		const device = createDevice();
		const response = await device.post("/api/auth/sign-in/email", {
			email,
			password,
		});
		return { device, response };
	};

	const cleanup = async () => {
		await Promise.all(background);
		await redis.close();
		const { rmSync } = await import("node:fs");
		rmSync(`${context.dbPath}-worker-r2`, { recursive: true, force: true });
		context.cleanup();
	};

	return {
		env,
		db: context.db,
		emails,
		background,
		request,
		createDevice,
		signUp,
		signIn,
		cleanup,
	};
};

export type WorkerContext = Awaited<ReturnType<typeof createWorkerContext>>;
