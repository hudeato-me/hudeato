import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { quizSession, reviewLog } from "../db";
import { createWorkerContext, type WorkerContext } from "./worker";

// 応答が届かずに送り直された回答と結果を、二重に記録しないことを確かめる。

type Device = Awaited<ReturnType<WorkerContext["signUp"]>>["device"];

let ctx: WorkerContext;

beforeAll(async () => {
	ctx = await createWorkerContext();
});

afterAll(async () => {
	await ctx.cleanup();
});

const json = async <T>(response: Response) => (await response.json()) as T;

const createSet = async (device: Device, name = "英単語") =>
	(
		await json<{ data: { id: string } }>(await device.post("/api/v1/sets", { name }))
	).data.id;

const setUp = async (email: string) => {
	const { device, userId } = await ctx.signUp(email);
	const setId = await createSet(device);
	const word = await json<{ data: { id: string } }>(
		await device.post(`/api/v1/sets/${setId}/words`, {
			text: "resilient",
			meanings: [{ slot: 1, meaning: "立ち直りが早い" }],
		}),
	);
	const wordId = word.data.id;
	const detail = await json<{ data: { meanings: { id: string }[] } }>(
		await device.send(`/api/v1/sets/${setId}/words/${wordId}`),
	);
	return { device, userId, setId, wordId, meaningId: detail.data.meanings[0].id };
};

const logsOf = (wordId: string) =>
	ctx.db.select().from(reviewLog).where(eq(reviewLog.wordId, wordId));

describe("POST /quiz/:setId/answer の送り直し", () => {
	it("同じ clientReviewId は記録を増やさず、最初の応答を返す", async () => {
		const { device, setId, wordId, meaningId } = await setUp("answer-resend@example.com");
		const body = { wordId, meaningId, correct: true, clientReviewId: crypto.randomUUID() };

		const first = await device.post(`/api/v1/quiz/${setId}/answer`, body);
		const second = await device.post(`/api/v1/quiz/${setId}/answer`, body);

		expect([first.status, second.status]).toEqual([201, 201]);
		expect(await second.json()).toEqual(await first.json());
		expect(await logsOf(wordId)).toHaveLength(1);
	});

	it("同時に届いても記録は1件", async () => {
		const { device, setId, wordId, meaningId } = await setUp("answer-parallel@example.com");
		const body = { wordId, meaningId, correct: true, clientReviewId: crypto.randomUUID() };

		const responses = await Promise.all(
			[1, 2, 3].map(() => device.post(`/api/v1/quiz/${setId}/answer`, body)),
		);

		expect(responses.map((response) => response.status)).toEqual([201, 201, 201]);
		expect(await logsOf(wordId)).toHaveLength(1);
	});

	it("記録したあとに言葉が消えても、送り直しは記録済みとして返す", async () => {
		const { device, setId, wordId, meaningId } = await setUp("answer-deleted@example.com");
		const body = { wordId, meaningId, correct: false, clientReviewId: crypto.randomUUID() };
		await device.post(`/api/v1/quiz/${setId}/answer`, body);
		await device.send(`/api/v1/sets/${setId}/words/${wordId}`, { method: "DELETE" });

		const resent = await device.post(`/api/v1/quiz/${setId}/answer`, body);

		expect(resent.status).toBe(201);
	});

	it("別の回答や単語帳の記録に使った ID は 409 にして、何も変えない", async () => {
		const { device, setId, wordId, meaningId } = await setUp("answer-conflict@example.com");
		const answerId = crypto.randomUUID();
		const swipeId = crypto.randomUUID();
		await device.post(`/api/v1/quiz/${setId}/answer`, {
			wordId,
			meaningId,
			correct: true,
			clientReviewId: answerId,
		});
		await device.post(`/api/v1/cards/${setId}/swipe`, {
			wordId,
			remembered: true,
			clientReviewId: swipeId,
		});

		const otherMeaning = await device.post(`/api/v1/quiz/${setId}/answer`, {
			wordId,
			meaningId: "another-meaning",
			correct: true,
			clientReviewId: answerId,
		});
		const fromSwipe = await device.post(`/api/v1/quiz/${setId}/answer`, {
			wordId,
			meaningId,
			correct: true,
			clientReviewId: swipeId,
		});
		const fromAnswer = await device.post(`/api/v1/cards/${setId}/swipe`, {
			wordId,
			remembered: true,
			clientReviewId: answerId,
		});

		expect([otherMeaning.status, fromSwipe.status, fromAnswer.status]).toEqual([409, 409, 409]);
		expect(await logsOf(wordId)).toHaveLength(2);
	});

	it("ID を付けないクライアントは、これまでどおり毎回記録する", async () => {
		const { device, setId, wordId, meaningId } = await setUp("answer-nokey@example.com");
		const body = { wordId, meaningId, correct: true };

		await device.post(`/api/v1/quiz/${setId}/answer`, body);
		await device.post(`/api/v1/quiz/${setId}/answer`, body);

		expect(await logsOf(wordId)).toHaveLength(2);
	});
});

describe("POST /quiz/:setId/sessions の送り直し", () => {
	const sessionBody = (
		{ wordId, meaningId }: { wordId: string; meaningId: string },
		clientSessionId?: string,
	) => ({
		scope: "all",
		direction: "wordToMeaning",
		timeLimitSeconds: 10,
		items: [
			{
				wordId,
				meaningId,
				prompt: "resilient",
				correctText: "立ち直りが早い",
				selectedText: "立ち直りが早い",
				correct: true,
			},
		],
		clientSessionId,
	});
	const sessionsOf = (setId: string) =>
		ctx.db.select().from(quizSession).where(eq(quizSession.wordSetId, setId));

	it("同じ clientSessionId は1件だけ残し、最初の内容を返す", async () => {
		const target = await setUp("session-resend@example.com");
		const { device, setId } = target;
		const body = sessionBody(target, crypto.randomUUID());

		const responses = await Promise.all(
			[1, 2, 3].map(() => device.post(`/api/v1/quiz/${setId}/sessions`, body)),
		);
		const bodies = await Promise.all(responses.map((response) => response.json()));

		expect(responses.map((response) => response.status)).toEqual([201, 201, 201]);
		expect(bodies[1]).toEqual(bodies[0]);
		expect(bodies[2]).toEqual(bodies[0]);
		expect(await sessionsOf(setId)).toHaveLength(1);
		expect((await sessionsOf(setId))[0].itemsJson).not.toContain("clientSessionId");
	});

	it("別のセットに使った ID は 409、ほかの利用者の同じ ID は別の記録になる", async () => {
		const mine = await setUp("session-conflict@example.com");
		const theirs = await setUp("session-other-user@example.com");
		const otherSetId = await createSet(mine.device, "別のセット");
		const id = crypto.randomUUID();
		await mine.device.post(`/api/v1/quiz/${mine.setId}/sessions`, sessionBody(mine, id));

		const otherSet = await mine.device.post(
			`/api/v1/quiz/${otherSetId}/sessions`,
			sessionBody(mine, id),
		);
		const otherUser = await theirs.device.post(
			`/api/v1/quiz/${theirs.setId}/sessions`,
			sessionBody(theirs, id),
		);

		expect(otherSet.status).toBe(409);
		expect(await sessionsOf(otherSetId)).toHaveLength(0);
		expect(otherUser.status).toBe(201);
		expect(await sessionsOf(theirs.setId)).toHaveLength(1);
	});

	it("ID を付けないクライアントは、これまでどおり毎回記録する", async () => {
		const target = await setUp("session-nokey@example.com");
		const { device, setId } = target;

		await device.post(`/api/v1/quiz/${setId}/sessions`, sessionBody(target));
		await device.post(`/api/v1/quiz/${setId}/sessions`, sessionBody(target));

		expect(await sessionsOf(setId)).toHaveLength(2);
	});
});
