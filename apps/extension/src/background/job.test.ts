import type { CompletionStreamEvent, WordLookupResponse } from "@hudeato/schema";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SlipState } from "../lib/state";
import { ApiError, type ApiClient, type WordDetail } from "./api";
import { CaptureJob, createJobRecord, type JobRecord } from "./job";

const SETS = [
	{ id: "s1", name: "英単語" },
	{ id: "s2", name: "日本語" },
];

const meaning = {
	id: "m1",
	slot: 1,
	meaning: "はかない",
	partOfSpeech: "形容詞",
	phonetic: null,
	example: null,
	collocation: null,
	synonym: null,
	etymology: null,
	source: null,
	isRemembered: false,
};

const created = (wordId: string): CompletionStreamEvent => ({
	type: "created",
	wordId,
	completionStatus: "pending",
});
// 1件も返さずに失敗するストリーム
const failing = (error: Error) => (): AsyncGenerator<CompletionStreamEvent> => ({
	...events(),
	next: () => Promise.reject(error),
	[Symbol.asyncIterator]() {
		return this;
	},
});

const done: CompletionStreamEvent = {
	type: "done",
	meanings: [meaning],
	completionStatus: "done",
};

async function* events(...list: CompletionStreamEvent[]) {
	yield* list;
}

// 途中で止めておいて、あとから続きを流せるストリーム
const heldStream = () => {
	let release!: () => void;
	const held = new Promise<void>((resolve) => (release = resolve));
	return {
		release,
		async *stream(before: CompletionStreamEvent[], after: CompletionStreamEvent[]) {
			yield* before;
			await held;
			yield* after;
		},
	};
};

const createApi = () => ({
	listSets: vi.fn(async () => SETS),
	lookup: vi.fn(
		async (): Promise<WordLookupResponse> => ({
			existing: null,
			suggestion: null,
		}),
	),
	getWord: vi.fn(
		async (): Promise<WordDetail> => ({
			completionStatus: "done",
			meanings: [meaning],
		}),
	),
	recentWords: vi.fn(async () => []),
	createWord: vi.fn<ApiClient["createWord"]>(() => events(created("w1"), done)),
	completeWord: vi.fn(() => events(done)),
	deleteWord: vi.fn<ApiClient["deleteWord"]>(async () => {}),
});

let api: ReturnType<typeof createApi>;
let states: SlipState[];
let selectedSet: string | null;

const createJob = (record?: JobRecord) =>
	new CaptureJob(
		record ??
			createJobRecord(
				"job",
				{ text: "ephemeral", sentence: null },
				"https://example.com/",
				"庭",
			),
		{
			api: api as unknown as ApiClient,
			getSelectedSetId: async () => selectedSet,
			selectSet: async (setId) => {
				selectedSet = setId;
			},
			save: () => {},
			emit: (state) => states.push(state),
			delay: async () => {},
		},
	);

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
	api = createApi();
	states = [];
	selectedSet = null;
});

describe("CaptureJob", () => {
	it("先頭のセットに出典つきで集め、意味を受け取る", async () => {
		const job = createJob();
		await job.start();

		expect(api.createWord).toHaveBeenCalledWith(
			"s1",
			{
				text: "ephemeral",
				autoComplete: true,
				meanings: [{ slot: 1, meaning: "", source: "https://example.com/" }],
			},
			expect.any(AbortSignal),
		);
		expect(job.state).toMatchObject({
			phase: "collected",
			setId: "s1",
			wordId: "w1",
			meanings: [meaning],
		});
		expect(states.map((state) => state.phase)).toContain("writing");
	});

	it("選んであるセットに集める", async () => {
		selectedSet = "s2";
		const job = createJob();
		await job.start();
		expect(job.state.setId).toBe("s2");
	});

	it("集めた言葉は登録せず、取り消しても消さない", async () => {
		api.lookup.mockResolvedValue({
			existing: { id: "old", text: "ephemeral" },
			suggestion: null,
		});
		const job = createJob();
		await job.start();
		expect(job.state).toMatchObject({ phase: "already", wordId: "old" });

		await job.undo();
		expect(api.createWord).not.toHaveBeenCalled();
		expect(api.deleteWord).not.toHaveBeenCalled();
		expect(job.state.phase).toBe("already");
	});

	it("取り消すと言葉を消し、もう一度集められる", async () => {
		const job = createJob();
		await job.start();
		await job.undo();
		expect(api.deleteWord).toHaveBeenCalledWith("s1", "w1");
		expect(job.state.phase).toBe("removed");

		await job.recollect();
		expect(job.state.phase).toBe("collected");
		expect(api.createWord).toHaveBeenCalledTimes(2);
	});

	it("保存の返事より先に取り消しても、返事が来た言葉を消す", async () => {
		const held = heldStream();
		api.createWord.mockImplementation(() =>
			held.stream([], [created("w1"), done]),
		);
		const job = createJob();
		const started = job.start();
		await flush();
		await job.undo();
		expect(job.state.phase).toBe("removed");
		held.release();
		await started;

		expect(api.deleteWord).toHaveBeenCalledWith("s1", "w1");
		expect(job.state.phase).toBe("removed");
	});

	it("書いている途中で取り消すと、遅れて届く意味で戻らない", async () => {
		const held = heldStream();
		api.createWord.mockImplementation(() =>
			held.stream([created("w1")], [done]),
		);
		const job = createJob();
		const started = job.start();
		await flush();
		await job.undo();
		held.release();
		await started;
		expect(job.state.phase).toBe("removed");
	});

	it("未ログインは login、ログインしたあと retry で続きから集める", async () => {
		api.listSets.mockRejectedValueOnce(new ApiError("unauthorized"));
		const job = createJob();
		await job.start();
		expect(job.state.phase).toBe("login");
		await job.retry();
		expect(job.state.phase).toBe("collected");
	});

	it("セットが無ければ noSet", async () => {
		api.listSets.mockResolvedValueOnce([]);
		const job = createJob();
		await job.start();
		expect(job.state.phase).toBe("noSet");
	});

	it("通信できなければ failed", async () => {
		api.lookup.mockRejectedValueOnce(new ApiError("offline"));
		const job = createJob();
		await job.start();
		expect(job.state).toMatchObject({ phase: "failed", failure: "offline" });
	});

	it("言葉の上限は件数を伝える", async () => {
		api.createWord.mockImplementation(
			failing(new ApiError("limit", { kind: "words", max: 500 })),
		);
		const job = createJob();
		await job.start();
		expect(job.state).toMatchObject({
			phase: "failed",
			failure: "wordLimit",
			limitMax: 500,
		});
	});

	it("AI の上限は、言葉だけ集めて知らせる", async () => {
		api.createWord.mockImplementation(() =>
			events(created("w1"), {
				type: "error",
				message: "上限",
				retrying: false,
				limit: "aiCompletions",
			}),
		);
		const job = createJob();
		await job.start();
		expect(job.state).toMatchObject({ phase: "collected", notice: "aiLimit" });
	});

	it("裏で書き直すときは、詳細を読み直して待つ", async () => {
		api.createWord.mockImplementation(() =>
			events(created("w1"), { type: "error", message: "", retrying: true }),
		);
		api.getWord
			.mockResolvedValueOnce({ completionStatus: "pending", meanings: [] })
			.mockResolvedValueOnce({ completionStatus: "done", meanings: [meaning] });
		const job = createJob();
		await job.start();
		expect(states.some((state) => state.notice === "retrying")).toBe(true);
		expect(job.state).toMatchObject({
			phase: "collected",
			notice: null,
			meanings: [meaning],
		});
	});

	it("途中で通信が切れても、保存できていれば書き終わりを待つ", async () => {
		api.createWord.mockImplementation(async function* () {
			yield created("w1");
			throw new TypeError("network error");
		});
		const job = createJob();
		await job.start();
		expect(job.state).toMatchObject({ phase: "collected", meanings: [meaning] });
	});

	it("返事を受け取れなかった保存が通っていたら、二重に登録せず自分の言葉として扱う", async () => {
		api.createWord.mockImplementationOnce(failing(new ApiError("offline")));
		const job = createJob();
		await job.start();
		expect(job.state.phase).toBe("failed");

		api.lookup.mockResolvedValue({
			existing: { id: "w1", text: "ephemeral" },
			suggestion: null,
		});
		await job.retry();
		expect(api.createWord).toHaveBeenCalledTimes(1);
		expect(job.state).toMatchObject({ phase: "collected", wordId: "w1" });
	});

	it("セットを替えると、移した先に作ってから元を消す", async () => {
		const job = createJob();
		await job.start();
		api.createWord.mockImplementation(() => events(created("w2"), done));
		await job.switchSet("s2");

		expect(api.deleteWord).toHaveBeenCalledWith("s1", "w1");
		expect(job.state).toMatchObject({
			phase: "collected",
			setId: "s2",
			wordId: "w2",
		});
		expect(selectedSet).toBe("s2");
	});

	it("移した先に作れなければ、元の言葉を残す", async () => {
		const job = createJob();
		await job.start();
		api.createWord.mockImplementation(
			failing(new ApiError("limit", { kind: "words", max: 500 })),
		);
		await job.switchSet("s2");

		expect(api.deleteWord).not.toHaveBeenCalled();
		expect(job.state).toMatchObject({
			phase: "collected",
			setId: "s1",
			wordId: "w1",
			notice: "moveFailed",
		});
	});

	it("書いている途中のセット替えは、書き終えてから移す", async () => {
		const held = heldStream();
		api.createWord
			.mockImplementationOnce(() => held.stream([created("w1")], [done]))
			.mockImplementation(() => events(created("w2"), done));
		const job = createJob();
		const started = job.start();
		await flush();
		await job.switchSet("s2");
		expect(job.state).toMatchObject({ setId: "s2", notice: "movePending" });
		expect(api.createWord).toHaveBeenCalledTimes(1);
		held.release();
		await started;

		expect(api.deleteWord).toHaveBeenCalledWith("s1", "w1");
		expect(job.state).toMatchObject({ phase: "collected", wordId: "w2" });
	});

	it("止まったあとは、保存できた言葉の書き終わりを読み直す", async () => {
		const record = createJobRecord(
			"job",
			{ text: "ephemeral", sentence: null },
			null,
			null,
		);
		record.state = {
			...record.state,
			phase: "writing",
			wordId: "w1",
			setId: "s1",
			sets: SETS,
		};
		record.wordSetId = "s1";
		record.requestedSetId = "s1";

		const job = createJob(record);
		await job.recover();
		expect(api.createWord).not.toHaveBeenCalled();
		expect(job.state).toMatchObject({ phase: "collected", meanings: [meaning] });
	});

	it("保存の返事の前に止まっていたら、確かめてから登録し直す", async () => {
		const record = createJobRecord(
			"job",
			{ text: "ephemeral", sentence: null },
			null,
			null,
		);
		record.requestedSetId = "s1";
		record.state.setId = "s1";

		const job = createJob(record);
		await job.recover();
		expect(api.lookup).toHaveBeenCalled();
		expect(api.createWord).toHaveBeenCalledTimes(1);
		expect(job.state.phase).toBe("collected");
	});

	it("意味を書けなかった言葉は、もう一度書ける", async () => {
		api.createWord.mockImplementation(() =>
			events(created("w1"), { type: "error", message: "", retrying: false }),
		);
		const job = createJob();
		await job.start();
		expect(job.state.notice).toBe("completionFailed");
		await job.rewrite();
		expect(job.state).toMatchObject({ phase: "collected", notice: null });
		expect(api.completeWord).toHaveBeenCalledWith("s1", "w1", expect.anything());
	});
});
