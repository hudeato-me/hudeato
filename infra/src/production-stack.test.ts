import * as Alchemy from "alchemy";
import { evalStack } from "alchemy/EvalStack";
import { inMemoryState } from "alchemy/State";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import { describe, expect, it } from "vitest";
import { productionStack } from "./production-stack.ts";

// 本番の定義を、資源を作らずに組み立てて確かめる。
// provider を渡さず状態もメモリに置くので、Cloudflare や Turso には接続しない。

const REQUIRED_ENV = {
	PRODUCTION_WEB_HOSTNAME: "words.example.com",
	PRODUCTION_BETTER_AUTH_SECRET: "test-secret-that-is-long-enough-000",
	PRODUCTION_UPSTASH_REDIS_REST_URL: "https://redis.example.com",
	PRODUCTION_UPSTASH_REDIS_REST_TOKEN: "test-token",
};

type Declared = {
	Type: string;
	LogicalId: string;
	Props: Record<string, unknown>;
	RemovalPolicy: string;
};

const evaluate = async (env: Record<string, string> = {}, stage = "production") => {
	// 手元の環境変数や .env を読まないように、この場で渡した値だけを見せる
	const provider = ConfigProvider.fromEnv({ env: { ...REQUIRED_ENV, ...env } });
	const stack = Alchemy.Stack(
		"hudeato-production-test",
		{ providers: Layer.empty, state: inMemoryState() },
		productionStack.pipe(Effect.provideService(ConfigProvider.ConfigProvider, provider)),
	);
	// evalStack の型は資源の一覧を持たないので、ここで読む形を指定する
	const declared = await Effect.runPromise(
		evalStack(
			stack as never,
			(compiled) =>
				Effect.succeed((compiled as unknown as { resources: Record<string, Declared> }).resources),
			{ stage },
		) as Effect.Effect<Record<string, Declared>>,
	);
	const resources = Object.values(declared);
	const find = (id: string) => {
		const resource = resources.find((candidate) => candidate.LogicalId === id);
		if (!resource) throw new Error(`${id} が定義されていません`);
		return resource;
	};
	return { resources, find, apiEnv: find("Api").Props.env as Record<string, unknown> };
};

const reveal = (value: unknown) =>
	Redacted.isRedacted(value) ? Redacted.value(value) : value;

describe("本番のスタック", () => {
	it("データを持つ資源は、消したり作り直したりできない", async () => {
		const { find } = await evaluate();

		for (const id of [
			"DatabaseGroup",
			"Database",
			"Images",
			"MeaningCache",
			"WordCompletionQueue",
			"WordCompletionDeadLetterQueue",
		]) {
			expect(find(id).RemovalPolicy, id).toBe("protect");
		}
		expect(find("DatabaseGroup").Props.deleteProtection).toBe(true);
		expect(find("Database").Props.deleteProtection).toBe(true);
		expect(find("Images").Props.forceDestroy).toBeUndefined();
	});

	it("資源の名前は、プレビューや手元と重ならない", async () => {
		const { resources } = await evaluate();

		const names = resources.flatMap(({ Props }) => {
			const name = Props.name ?? Props.title;
			return typeof name === "string" ? [name] : [];
		});
		expect(names.length).toBeGreaterThan(6);
		for (const name of names) expect(name).toMatch(/^hudeato-production-/);
	});

	it("キューにはデッドレターがあり、呼び出しログには URL を残さない", async () => {
		const { find } = await evaluate();

		expect(find("WordCompletionConsumer").Props.deadLetterQueue).toBeDefined();
		for (const id of ["Api", "Web"]) {
			expect(find(id).Props.observability, id).toMatchObject({
				enabled: true,
				logs: { invocationLogs: false },
			});
		}
	});

	it("任意の値が無ければ、その機能は無効のまま公開できる", async () => {
		const { apiEnv } = await evaluate();

		expect(apiEnv.ENVIRONMENT).toBe("production");
		expect(apiEnv.BETTER_AUTH_BASE_URL).toBe("https://words.example.com/api/auth");
		expect(reveal(apiEnv.ANTHROPIC_API_KEY)).toBe("");
		expect(reveal(apiEnv.POLAR_ACCESS_TOKEN)).toBe("");
		expect(apiEnv).not.toHaveProperty("EMAIL");
		expect(apiEnv).not.toHaveProperty("DEV_ALLOWED_ORIGINS");
	});

	it("差出人を設定すると、メール送信が付く", async () => {
		const { apiEnv } = await evaluate({ PRODUCTION_EMAIL_FROM: "noreply@example.com" });

		expect(apiEnv.EMAIL_FROM).toBe("noreply@example.com");
		expect(apiEnv.EMAIL).toMatchObject({
			allowedSenderAddresses: ["noreply@example.com"],
		});
	});

	it("公開ページの値は Web のビルドに渡る", async () => {
		const { find } = await evaluate({ VITE_OPERATOR_NAME: "テスト商店" });

		expect(find("Web").Props.env).toMatchObject({
			VITE_API_URL: "https://words.example.com",
			VITE_SITE_URL: "https://words.example.com",
			VITE_OPERATOR_NAME: "テスト商店",
		});
	});

	it.each([
		["production 以外の stage", {}, "pr-1", /stage は production/],
		["URL の形のホスト名", { PRODUCTION_WEB_HOSTNAME: "https://example.com/" }, "production", /ホスト名だけ/],
		["短い認証の秘密", { PRODUCTION_BETTER_AUTH_SECRET: "short" }, "production", /32 文字以上/],
		["必須の値が無い", { PRODUCTION_UPSTASH_REDIS_REST_URL: "" }, "production", /PRODUCTION_UPSTASH_REDIS_REST_URL/],
		["決済の値が一部だけ", { PRODUCTION_POLAR_ACCESS_TOKEN: "x" }, "production", /まとめて設定/],
		["Google の値が一部だけ", { PRODUCTION_GOOGLE_CLIENT_ID: "x" }, "production", /まとめて設定/],
	])("%sでは組み立てない", async (_, env, stage, message) => {
		await expect(evaluate(env, stage)).rejects.toThrow(message);
	});
});
