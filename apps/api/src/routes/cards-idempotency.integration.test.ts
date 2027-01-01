import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
	clientReview,
	reviewLog,
	reviewState,
	user,
	word,
	wordMeaning,
	wordSet,
} from "../db";
import {
	createStudyTestApp,
	createTestDb,
	requestJson,
	signUpAndGetSession,
} from "../test/helpers";
import { createTestContext, type TestContext } from "../test/setup";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

// ===========================================================================
// 単語帳のスワイプの二重記録の防止（clientReviewId）
// ===========================================================================

let ctx: TestContext & { _applyMigrations: () => Promise<void> };
let app: ReturnType<typeof createStudyTestApp>;
let db: ReturnType<typeof createTestDb>;
let cookie: string;
let myUserId: string;

const setId = "idem-set";
const wordId = "idem-word";
const otherWordId = "idem-word-2";
const clientReviewId = "3f0c5a52-8e1a-4f6b-9a1d-0b7b0c2f9a11";

beforeAll(async () => {
	ctx = createTestContext() as TestContext & {
		_applyMigrations: () => Promise<void>;
	};
	await ctx._applyMigrations();
	app = createStudyTestApp(ctx);
	db = createTestDb(ctx);

	cookie = (await signUpAndGetSession(app)).cookie;
	const me = await db.query.user.findFirst({
		where: eq(user.email, "test@example.com"),
	});
	myUserId = me!.id;
	await db.insert(user).values({
		id: "idem-other-user",
		name: "Other",
		email: "idem-other@example.com",
	});
});

afterAll(() => {
	ctx.cleanup();
});

beforeEach(async () => {
	await db.delete(clientReview);
	await db.delete(wordSet);
	await db.insert(wordSet).values({ id: setId, userId: myUserId, name: "Set" });
	await db.insert(word).values([
		{ id: wordId, userId: myUserId, wordSetId: setId, text: "ephemeral" },
		{ id: otherWordId, userId: myUserId, wordSetId: setId, text: "resilient" },
	]);
	await db.insert(wordMeaning).values([
		{ id: "idem-meaning-1", wordId, meaning: "短命な", slot: 1 },
		{ id: "idem-meaning-2", wordId, meaning: "はかない", slot: 2 },
		{ id: "idem-meaning-3", wordId: otherWordId, meaning: "回復力のある", slot: 1 },
	]);
});

const swipe = (body: Record<string, unknown>) =>
	requestJson(app, "POST", `/api/v1/cards/${setId}/swipe`, cookie, {
		wordId,
		remembered: true,
		...body,
	});

const logCount = async () => (await db.select().from(reviewLog)).length;

describe("POST /cards/:setId/swipe の clientReviewId", () => {
	it("同じ ID の送り直しは記録を増やさず、最初の応答を返す", async () => {
		const first = await swipe({ clientReviewId });
		const firstBody = (await first.json()) as Json;
		const stateBefore = await db.select().from(reviewState);

		const second = await swipe({ clientReviewId });

		expect(second.status).toBe(201);
		expect(await second.json()).toEqual(firstBody);
		expect(await logCount()).toBe(2);
		expect(await db.select().from(reviewState)).toEqual(stateBefore);
	});

	it("同時に届いても1回分だけ記録する", async () => {
		const responses = await Promise.all([
			swipe({ clientReviewId }),
			swipe({ clientReviewId }),
		]);
		// 負けた側はやり直しを求められることがあるが、記録は増えない
		expect(responses.some((response) => response.status === 201)).toBe(true);
		expect(await logCount()).toBe(2);
	});

	it("取り消したあとに遅れて届いた送り直しは、記録を復活させない", async () => {
		const first = (await (await swipe({ clientReviewId })).json()) as Json;
		await requestJson(app, "POST", `/api/v1/cards/${setId}/undo`, cookie, {
			reviewLogIds: first.reviewLogIds,
		});

		const replay = await swipe({ clientReviewId });

		expect(replay.status).toBe(201);
		expect(await logCount()).toBe(0);
	});

	it("別の言葉に使い回すと 409 で、何も記録しない", async () => {
		await swipe({ clientReviewId });

		const reused = await swipe({ clientReviewId, wordId: otherWordId });

		expect(reused.status).toBe(409);
		expect(await logCount()).toBe(2);
	});

	it("他の人が同じ ID を使っていても影響しない", async () => {
		await db.insert(clientReview).values({
			userId: "idem-other-user",
			clientReviewId,
			wordId: "someone-else",
			response: { isRemembered: true, isMastered: true, reviewLogIds: ["x"] },
		});

		const response = await swipe({ clientReviewId });

		expect(response.status).toBe(201);
		expect(await logCount()).toBe(2);
	});

	it("ID を送らなければ、これまでどおり毎回記録する", async () => {
		await swipe({});
		await swipe({});
		expect(await logCount()).toBe(4);
	});

	it("UUID でない ID は 400", async () => {
		expect((await swipe({ clientReviewId: "abc" })).status).toBe(400);
		expect(await logCount()).toBe(0);
	});
});
