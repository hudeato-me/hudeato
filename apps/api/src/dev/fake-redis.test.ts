import { Ratelimit } from "@upstash/ratelimit";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getRedis } from "../lib/redis/redis";
import { upstashSecondaryStorage } from "../lib/redis/auth-storage";
import { startFakeRedisServer, type FakeRedisServer } from "./fake-redis";

// 本番と同じクライアントから叩いて、REST の形式と Lua の置き換えを確かめる。
describe("ローカル開発用の Redis", () => {
	let server: FakeRedisServer;
	const params = () => ({
		upstashRedisRestUrl: server.url,
		upstashRedisRestToken: server.token,
	});

	beforeAll(async () => {
		server = await startFakeRedisServer();
	});
	afterAll(async () => {
		await server.close();
	});

	it("セッションの保存・取得・削除ができる", async () => {
		const storage = upstashSecondaryStorage(params());
		const value = JSON.stringify({ session: { token: "t" }, name: "日本語" });
		await storage.set("session", value, 60);
		expect(await storage.get("session")).toEqual(JSON.parse(value));
		await storage.delete("session");
		expect(await storage.get("session")).toBeNull();
	});

	it("期限つきの値は時間が来ると消える", async () => {
		const redis = getRedis(params());
		await redis.set("short", "OK", { px: 20 });
		expect(await redis.get("short")).toBe("OK");
		await new Promise((resolve) => setTimeout(resolve, 40));
		expect(await redis.get("short")).toBeNull();
	});

	it("パイプラインで複数のコマンドを処理できる", async () => {
		const redis = getRedis(params());
		const results = await redis.pipeline().incr("count").incr("count").exec();
		expect(results).toEqual([1, 2]);
	});

	it("レート制限が上限で止まる", async () => {
		const ratelimit = new Ratelimit({
			redis: getRedis(params()),
			limiter: Ratelimit.slidingWindow(2, "1 m"),
			ephemeralCache: new Map(),
		});
		const results = [];
		for (let i = 0; i < 3; i++) results.push(await ratelimit.limit("user"));
		expect(results.map((r) => [r.success, r.remaining])).toEqual([
			[true, 1],
			[true, 0],
			[false, 0],
		]);
	});
});
