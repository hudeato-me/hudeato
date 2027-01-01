import { describe, expect, it, vi } from "vitest";
import { ApiError, createApiClient } from "./api";

const clientWith = (respond: () => Response | Promise<Response>) => {
	const fetchMock = vi.fn<typeof fetch>(async () => respond());
	return {
		fetchMock,
		api: createApiClient({
			origin: "https://hudeato.me",
			fetch: fetchMock,
		}),
	};
};

const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	});

const collect = async <T>(items: AsyncIterable<T>) => {
	const all: T[] = [];
	for await (const item of items) all.push(item);
	return all;
};

describe("createApiClient", () => {
	it("Cookie を付けて /api/v1 を呼ぶ", async () => {
		const { api, fetchMock } = clientWith(() =>
			json([{ id: "s1", name: "英単語", settings: null }]),
		);
		await expect(api.listSets()).resolves.toEqual([{ id: "s1", name: "英単語" }]);
		expect(fetchMock).toHaveBeenCalledWith(
			"https://hudeato.me/api/v1/sets",
			expect.objectContaining({ credentials: "include" }),
		);
	});

	it.each([
		[401, "unauthorized"],
		[403, "forbidden"],
		[404, "notFound"],
		[429, "rateLimited"],
		[500, "server"],
	])("状態 %i は %s", async (status, kind) => {
		const { api } = clientWith(() => json({ error: "x" }, status));
		await expect(api.listSets()).rejects.toMatchObject({ kind });
	});

	it("402 は上限の種類と件数を持つ", async () => {
		const { api } = clientWith(() =>
			json(
				{ error: "limit_exceeded", limit: "words", plan: "free", max: 500 },
				402,
			),
		);
		await expect(api.listSets()).rejects.toMatchObject({
			kind: "limit",
			limit: { kind: "words", max: 500 },
		});
	});

	it("通信できなければ offline", async () => {
		const { api } = clientWith(() => {
			throw new TypeError("Failed to fetch");
		});
		await expect(api.listSets()).rejects.toBeInstanceOf(ApiError);
		await expect(api.listSets()).rejects.toMatchObject({ kind: "offline" });
	});

	it("登録は SSE を読み、形の違うイベントは捨てる", async () => {
		const events = [
			{ type: "created", wordId: "w1", completionStatus: "pending" },
			{ type: "unknown" },
			{ type: "partial", meanings: [{ meaning: "はかない" }] },
		];
		const { api, fetchMock } = clientWith(
			() =>
				new Response(
					events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(""),
					{ headers: { "content-type": "text/event-stream" } },
				),
		);
		const received = await collect(
			api.createWord("s1", { text: "ephemeral", meanings: [] }),
		);
		expect(received.map((event) => event.type)).toEqual(["created", "partial"]);
		expect(fetchMock.mock.calls[0][1]).toMatchObject({
			method: "POST",
			headers: { Accept: "text/event-stream" },
		});
	});

	it("SSE でない応答は、保存できたことだけを返す", async () => {
		const { api } = clientWith(() =>
			json({ error: null, data: { id: "w1", completionStatus: "pending" } }, 201),
		);
		await expect(
			collect(api.createWord("s1", { text: "a", meanings: [] })),
		).resolves.toEqual([
			{ type: "created", wordId: "w1", completionStatus: "pending" },
		]);
	});
});
