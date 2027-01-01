import { and, eq, isNull } from "drizzle-orm";
import {
	createDb,
	reviewLog,
	reviewState,
	user,
	word,
	wordMeaning,
	wordSet,
} from "../db";
import { buildEmbeddingInput } from "../modules/ai/completion";
import { WORKERS_AI_EMBEDDING_MODEL } from "../modules/ai/workers-ai";
import { upsertWordEmbedding } from "../modules/study/repository";
import { fakeEmbedding } from "./fake-ai";
import { readLocalConfig } from "./local-config";
import { SEED_SETS, type SeedWord } from "./seed-data";

// ===========================================================================
// ローカル開発用のデータを入れる（pnpm --filter api seed:local）。
// dev:local を起動した状態で実行する。登録は HTTP API を通し、
// 作成日時や学習状況のように API で作れないものだけ sqlite に直接書く。
// 何度実行しても、足りないものだけを足す。
// ===========================================================================

const TEST_USER = {
	email: "test@example.com",
	password: "password1234",
	name: "テストユーザー",
};

const DAY_MS = 24 * 60 * 60 * 1000;
// 作成日を散らす期間
const HISTORY_DAYS = 60;
const MASTERED_INTERVAL_DAYS = 14;

const config = readLocalConfig();
const apiUrl = process.env.API_URL || `http://localhost:${config.port}`;

const post = (path: string, body: unknown, cookie?: string) =>
	fetch(`${apiUrl}${path}`, {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			Origin: config.webOrigin,
			...(cookie ? { Cookie: cookie } : {}),
		},
		body: JSON.stringify(body),
	});

const postJson = async <T>(path: string, body: unknown, cookie: string) => {
	const response = await post(path, body, cookie);
	if (!response.ok) {
		throw new Error(
			`POST ${path} が失敗しました: ${response.status} ${await response.text()}`,
		);
	}
	return (await response.json()) as T;
};

// 登録し、すでにあればログインして、セッションの Cookie を返す。
const signIn = async (): Promise<string> => {
	let response = await post("/api/auth/sign-up/email", TEST_USER);
	if (!response.ok) {
		response = await post("/api/auth/sign-in/email", {
			email: TEST_USER.email,
			password: TEST_USER.password,
		});
	}
	if (!response.ok) {
		throw new Error(
			`ログインできません: ${response.status} ${await response.text()}`,
		);
	}
	return response.headers
		.getSetCookie()
		.map((cookie) => cookie.split(";")[0])
		.join("; ");
};

type Db = ReturnType<typeof createDb>;

// 言葉の作成日と学習状況を作る。index はセット内の順（小さいほど新しい）。
const applyHistory = async (
	db: Db,
	wordId: string,
	seed: SeedWord,
	index: number,
	total: number,
) => {
	const now = Date.now();
	// 新しいほど密に並べて、直近の数日は毎日集めた状態にする
	const daysAgo = Math.round(
		(index / Math.max(total - 1, 1)) ** 1.7 * (HISTORY_DAYS - 1),
	);
	const createdAt = new Date(now - daysAgo * DAY_MS - (index + 1) * 60_000);
	// 3語のうち 1語は習得済み、1語は復習の期限切れ、1語はまだ解いていない
	const status =
		daysAgo < 2 ? "new" : (["mastered", "due", "new"] as const)[index % 3];
	const reviewedAt = new Date(now - 1.2 * DAY_MS);

	await db
		.update(word)
		.set({
			createdAt,
			updatedAt: createdAt,
			isMastered: status === "mastered",
			lastReviewedAt: status === "new" ? null : reviewedAt,
		})
		.where(eq(word.id, wordId));
	await db
		.update(wordMeaning)
		.set({
			createdAt,
			updatedAt: createdAt,
			isRemembered: status === "mastered",
		})
		.where(eq(wordMeaning.wordId, wordId));

	await upsertWordEmbedding(
		db,
		wordId,
		fakeEmbedding(buildEmbeddingInput(seed.text, seed.meanings)),
		WORKERS_AI_EMBEDDING_MODEL,
	);
	if (status === "new") return;

	const mastered = status === "mastered";
	const intervalDays = mastered ? MASTERED_INTERVAL_DAYS : 1;
	const mode = index % 2 === 0 ? "quiz" : "flashcard";
	const result =
		mode === "quiz"
			? mastered
				? "correct"
				: "wrong"
			: mastered
				? "known"
				: "unknown";
	const meanings = await db
		.select({ id: wordMeaning.id })
		.from(wordMeaning)
		.where(eq(wordMeaning.wordId, wordId));
	for (const meaning of meanings) {
		await db.insert(reviewState).values({
			meaningId: meaning.id,
			nextReviewAt: new Date(reviewedAt.getTime() + intervalDays * DAY_MS),
			intervalDays,
			easeFactor: mastered ? 2.5 : 2.3,
			rememberedAt: mastered ? reviewedAt : null,
		});
		await db.insert(reviewLog).values({
			id: crypto.randomUUID(),
			wordId,
			meaningId: meaning.id,
			mode,
			result,
			reviewedAt,
		});
	}
};

const main = async () => {
	const health = await fetch(`${apiUrl}/health`).catch(() => null);
	if (!health?.ok) {
		throw new Error(
			`${apiUrl} に接続できません。先に pnpm --filter api dev:local を起動してください。`,
		);
	}
	const cookie = await signIn();

	const db = createDb(config.databaseUrl);
	await db.$client.execute("PRAGMA busy_timeout = 5000");
	const account = await db.query.user.findFirst({
		where: eq(user.email, TEST_USER.email),
		columns: { id: true },
	});
	if (!account) {
		throw new Error(
			`${config.dataDir} にテストユーザーがいません。dev:local と同じ LOCAL_DATA_DIR を指定してください。`,
		);
	}
	const userId = account.id;
	// 初回の案内を挟まず、すぐダッシュボードを開けるようにする
	await db
		.update(user)
		.set({ onboardingCompletedAt: new Date() })
		.where(and(eq(user.id, userId), isNull(user.onboardingCompletedAt)));

	let added = 0;
	// セットは新しい順に並ぶので、先頭に出したいセットを最後に作る
	for (const seedSet of [...SEED_SETS].reverse()) {
		const existingSet = await db.query.wordSet.findFirst({
			where: and(eq(wordSet.userId, userId), eq(wordSet.name, seedSet.name)),
			columns: { id: true },
		});
		const setId =
			existingSet?.id ??
			(
				await postJson<{ data: { id: string } }>(
					"/api/v1/sets",
					{ name: seedSet.name, presetId: seedSet.presetId },
					cookie,
				)
			).data.id;

		const existingWords = await db
			.select({ text: word.text })
			.from(word)
			.where(and(eq(word.userId, userId), eq(word.wordSetId, setId)));
		const existingTexts = new Set(existingWords.map((w) => w.text));

		for (const [index, seed] of seedSet.words.entries()) {
			if (existingTexts.has(seed.text)) continue;
			const { data } = await postJson<{ data: { id: string } }>(
				`/api/v1/sets/${setId}/words`,
				{
					text: seed.text,
					locationLabel: seed.where?.locationLabel ?? null,
					meanings: seed.meanings.map((meaning, i) => ({
						...meaning,
						source: i === 0 ? (seed.where?.source ?? null) : null,
						slot: i + 1,
					})),
					autoComplete: false,
				},
				cookie,
			);
			await applyHistory(db, data.id, seed, index, seedSet.words.length);
			added += 1;
		}
	}

	console.log(`言葉を ${added} 件追加しました。`);
	console.log(`ログイン: ${TEST_USER.email} / ${TEST_USER.password}`);
};

main().catch((error) => {
	console.error(error instanceof Error ? error.message : error);
	process.exit(1);
});
