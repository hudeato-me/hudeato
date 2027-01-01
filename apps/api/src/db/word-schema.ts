import { relations, sql } from "drizzle-orm";
import {
  check,
  customType,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import type { WordFieldKey } from "@hudeato/schema";
import { user } from "./auth-schema";

// 単語埋め込みの次元数（Gemini text-embedding 系の標準次元）。
// P0 ではダミーベクトルで近傍検索の疎通のみ確認する。
export const EMBEDDING_DIM = 768;

// Turso(libSQL) の Vector 型カラム。Drizzle にネイティブ型が無いため
// customType で `F32_BLOB(次元数)` をそのまま列定義として出力する。
// 値の挿入・検索は vector32() / vector_distance_cos() を使い repository 側で行う。
// 値の読み書きは vector32()/vector_distance_cos() を使うため、ここでは
// node の Buffer 型に依存しない汎用的な型(number[] / string)にしておく。
const float32Blob = customType<{ data: number[]; driverData: string }>({
  dataType() {
    return `F32_BLOB(${EMBEDDING_DIM})`;
  },
});

// 以前は、意味が無いことを「意味なし」という文字列で保存していた。
// 新しく保存せず、残っている行も読むときに空として扱う。
export const LEGACY_EMPTY_MEANING = "意味なし";
const withoutPlaceholder = (value: string) =>
  value.trim() === LEGACY_EMPTY_MEANING ? "" : value;

const meaningText = customType<{ data: string; driverData: string }>({
  dataType() {
    return "text";
  },
  toDriver: withoutPlaceholder,
  fromDriver: withoutPlaceholder,
});

// 言葉のセットのひな形（プリセット）。全ユーザー共通で、運営が SQL で編集する。
// セットを作るときに項目の設定をコピーするため、あとで直しても既存のセットは変わらない。
export const wordSetPreset = sqliteTable(
  "word_set_preset",
  {
    // SQL で指定しやすいよう、読める文字列にする（例: english）
    id: text("id").primaryKey(),
    // カードの上に小さく出す記号（例: Aa）
    symbol: text("symbol").notNull(),
    name: text("name").notNull(),
    description: text("description").default("").notNull(),
    // 表示する項目のキーを、並び順どおりに入れた JSON 配列。先頭は必ず meaning
    visibleFields: text("visible_fields", { mode: "json" })
      .$type<WordFieldKey[]>()
      .notNull(),
    // false の間は一覧に出さず、新しいセットにも使えない
    isPublished: integer("is_published", { mode: "boolean" })
      .default(false)
      .notNull(),
    // 小さい順に並べる
    sortOrder: integer("sort_order").default(0).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [
    check(
      "word_set_preset_visible_fields_json_check",
      sql`json_valid(${table.visibleFields})`,
    ),
  ],
);

// プリセットの例の言葉（1つのプリセットに3つ）と、その中身。
export const wordSetPresetExample = sqliteTable(
  "word_set_preset_example",
  {
    presetId: text("preset_id")
      .notNull()
      .references(() => wordSetPreset.id, {
        onDelete: "cascade",
        onUpdate: "cascade",
      }),
    // 並び順（1〜3）
    position: integer("position").notNull(),
    text: text("text").notNull(),
    meaning: text("meaning").notNull(),
    partOfSpeech: text("part_of_speech"),
    phonetic: text("phonetic"),
    example: text("example"),
    collocation: text("collocation"),
    synonym: text("synonym"),
    etymology: text("etymology"),
    source: text("source"),
  },
  (table) => [
    primaryKey({ columns: [table.presetId, table.position] }),
    check(
      "word_set_preset_example_position_check",
      sql`${table.position} BETWEEN 1 AND 3`,
    ),
  ],
);

export const wordSet = sqliteTable(
  "word_set",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    // フィールド設定をJSON文字列で保存 (表示/非表示、並び順)
    settings: text("settings"),
    // どのプリセットから作ったか。プリセットを消してもセットは残す
    presetId: text("preset_id").references(() => wordSetPreset.id, {
      onDelete: "set null",
      onUpdate: "cascade",
    }),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [index("word_set_user_id_idx").on(table.userId)],
);

export const word = sqliteTable(
  "word",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    wordSetId: text("word_set_id")
      .notNull()
      .references(() => wordSet.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    locationLabel: text("location_label"),
    imageKey: text("image_key"),
    // AI補完の進行状況。'pending'=補完中 / 'done'=完了 / 'failed'=失敗。
    // 空欄なしで登録された場合は補完不要のため 'done' を既定とする。
    completionStatus: text("completion_status", {
      enum: ["pending", "done", "failed"],
    })
      .default("done")
      .notNull(),
    isMastered: integer("is_mastered", { mode: "boolean" })
      .default(false)
      .notNull(),
    lastReviewedAt: integer("last_reviewed_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [
    index("word_user_id_idx").on(table.userId),
    index("word_word_set_id_idx").on(table.wordSetId),
    // 一覧のカーソル（セット内を新しい順に辿る）
    index("word_word_set_id_created_at_id_idx").on(
      table.wordSetId,
      table.createdAt,
      table.id,
    ),
  ],
);

export const wordMeaning = sqliteTable(
  "word_meaning",
  {
    id: text("id").primaryKey(),
    wordId: text("word_id")
      .notNull()
      .references(() => word.id, { onDelete: "cascade" }),
    // 意味
    meaning: meaningText("meaning").notNull(),
    // 品詞
    partOfSpeech: text("part_of_speech"),
    // 発音記号
    phonetic: text("phonetic"),
    // 例文
    example: text("example"),
    // コロケーション
    collocation: text("collocation"),
    // 類義語
    synonym: text("synonym"),
    // 語源
    etymology: text("etymology"),
    // 出典
    source: text("source"),
    // 意味の番号
    slot: integer("slot").notNull(),
    // 4択クイズで必要→全ての意味がisRemembered: trueになったら、isMastered: true
    isRemembered: integer("is_remembered", { mode: "boolean" })
      .default(false)
      .notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [
    index("word_meaning_word_id_idx").on(table.wordId),
    uniqueIndex("word_meaning_word_id_slot_unique").on(table.wordId, table.slot),
    check("word_meaning_slot_range_check", sql`${table.slot} >= 1 AND ${table.slot} <= 5`),
  ],
);

// 意味ごとのレビュー状態（間隔反復のスケジューリング器）。
// isRemembered が meaning 単位のため、間隔反復も word_meaning に対して 1:1 とする。
// 値の計算は modules/study/spaced-repetition.ts、保存は study/repository.ts が行う。
export const reviewState = sqliteTable("review_state", {
  meaningId: text("meaning_id")
    .primaryKey()
    .references(() => wordMeaning.id, { onDelete: "cascade" }),
  // 次回出題日（未スケジュールは null）
  nextReviewAt: integer("next_review_at", { mode: "timestamp_ms" }),
  // 現在の間隔（日数）
  intervalDays: integer("interval_days").default(0).notNull(),
  // 難易度係数（SM-2系）
  easeFactor: real("ease_factor").default(2.5).notNull(),
  // 最後に「覚えていた」と答えた時刻。その後に忘れたら null に戻す。
  // 出題順で「さっき正解したばかりの意味」を後ろへ回す判定に使う。
  rememberedAt: integer("remembered_at", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
    .notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
    .$onUpdate(() => /* @__PURE__ */ new Date())
    .notNull(),
});

// レビュー履歴（正誤・モード別の記録、分析と忘却曲線の入力）。
// クライアントが送った clientReviewId と、そのとき返した応答。
// 通信が切れて同じスワイプが送り直されても二重に記録しない。
// 取り消しで review_log が消えても残すので、遅れて届いた送り直しが復活させることもない。
export const clientReview = sqliteTable(
  "client_review",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    clientReviewId: text("client_review_id").notNull(),
    wordId: text("word_id").notNull(),
    response: text("response", { mode: "json" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.clientReviewId] })],
);

export const reviewLog = sqliteTable(
  "review_log",
  {
    id: text("id").primaryKey(),
    wordId: text("word_id")
      .notNull()
      .references(() => word.id, { onDelete: "cascade" }),
    // レビューは意味(meaning)単位で記録するため必須
    meaningId: text("meaning_id")
      .notNull()
      .references(() => wordMeaning.id, {
        onDelete: "cascade",
      }),
    // 'quiz' | 'flashcard'
    mode: text("mode").notNull(),
    // 'correct' | 'wrong' | 'known' | 'unknown'
    result: text("result").notNull(),
    reviewedAt: integer("reviewed_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
    // このレビューで変わる前の学習状態。取り消しで戻すために残す（null は戻せない記録）。
    previousState: text("previous_state", { mode: "json" }),
  },
  (table) => [
    index("review_log_word_id_idx").on(table.wordId),
    check("review_log_mode_check", sql`${table.mode} IN ('quiz', 'flashcard')`),
    check(
      "review_log_result_check",
      sql`${table.result} IN ('correct', 'wrong', 'known', 'unknown')`,
    ),
    // mode と result の整合性（quiz→correct/wrong, flashcard→known/unknown）を
    // API 以外の書き込みでも崩さないよう DB レベルでも保証する。
    check(
      "review_log_mode_result_check",
      sql`(${table.mode} = 'quiz' AND ${table.result} IN ('correct', 'wrong')) OR (${table.mode} = 'flashcard' AND ${table.result} IN ('known', 'unknown'))`,
    ),
  ],
);

// クイズセッション履歴（結果画面の再表示・開始画面の履歴一覧用）。
// review_log/review_state とは役割が別: あちらは学習記録、こちらは表示用スナップショット。
// 単語が後で編集・削除されても結果画面の表示が崩れないよう、各問の表示用テキストを
// デノーマライズして itemsJson(QuizSessionItem[]) にJSON文字列で保存する。
export const quizSession = sqliteTable(
  "quiz_session",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    wordSetId: text("word_set_id")
      .notNull()
      .references(() => wordSet.id, { onDelete: "cascade" }),
    // 'all' | 'unanswered'
    scope: text("scope", { enum: ["all", "unanswered"] }).notNull(),
    // 'wordToMeaning' | 'meaningToWord'
    direction: text("direction", {
      enum: ["wordToMeaning", "meaningToWord"],
    }).notNull(),
    // 制限時間（秒）。Web開始画面で 10/20/30 から選ぶ。
    timeLimitSeconds: integer("time_limit_seconds").notNull(),
    correctCount: integer("correct_count").notNull(),
    totalCount: integer("total_count").notNull(),
    // QuizSessionItem[] のJSON文字列（表示用スナップショット）
    itemsJson: text("items_json").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
    // 送り直しを見分ける ID（クライアントが作る。付けないクライアントは null）
    clientSessionId: text("client_session_id"),
  },
  (table) => [
    index("quiz_session_word_set_id_idx").on(table.wordSetId),
    index("quiz_session_user_id_idx").on(table.userId),
    uniqueIndex("quiz_session_user_client_id_idx").on(table.userId, table.clientSessionId),
  ],
);

// 単語のベクトル埋め込み（クイズのディストラクタ近傍検索用）。word に対して 1:1。
export const wordEmbedding = sqliteTable("word_embedding", {
  wordId: text("word_id")
    .primaryKey()
    .references(() => word.id, { onDelete: "cascade" }),
  // F32_BLOB(EMBEDDING_DIM) の Turso Vector 列
  embedding: float32Blob("embedding").notNull(),
  // 生成モデル名
  model: text("model").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
    .$onUpdate(() => /* @__PURE__ */ new Date())
    .notNull(),
});

// リレーション設定
export const userWordSetRelations = relations(user, ({ many }) => ({
  wordSets: many(wordSet),
  words: many(word),
  quizSessions: many(quizSession),
}));

export const wordSetPresetRelations = relations(wordSetPreset, ({ many }) => ({
  examples: many(wordSetPresetExample),
}));

export const wordSetPresetExampleRelations = relations(
  wordSetPresetExample,
  ({ one }) => ({
    preset: one(wordSetPreset, {
      fields: [wordSetPresetExample.presetId],
      references: [wordSetPreset.id],
    }),
  }),
);

export const wordSetRelations = relations(wordSet, ({ one, many }) => ({
  user: one(user, {
    fields: [wordSet.userId],
    references: [user.id],
  }),
  words: many(word),
  quizSessions: many(quizSession),
}));

export const wordRelations = relations(word, ({ one, many }) => ({
  user: one(user, {
    fields: [word.userId],
    references: [user.id],
  }),
  wordSet: one(wordSet, {
    fields: [word.wordSetId],
    references: [wordSet.id],
  }),
  meanings: many(wordMeaning),
  reviewLogs: many(reviewLog),
  embedding: one(wordEmbedding, {
    fields: [word.id],
    references: [wordEmbedding.wordId],
  }),
}));

export const wordMeaningRelations = relations(wordMeaning, ({ one, many }) => ({
  word: one(word, {
    fields: [wordMeaning.wordId],
    references: [word.id],
  }),
  reviewState: one(reviewState, {
    fields: [wordMeaning.id],
    references: [reviewState.meaningId],
  }),
  reviewLogs: many(reviewLog),
}));

export const reviewStateRelations = relations(reviewState, ({ one }) => ({
  meaning: one(wordMeaning, {
    fields: [reviewState.meaningId],
    references: [wordMeaning.id],
  }),
}));

export const reviewLogRelations = relations(reviewLog, ({ one }) => ({
  word: one(word, {
    fields: [reviewLog.wordId],
    references: [word.id],
  }),
  meaning: one(wordMeaning, {
    fields: [reviewLog.meaningId],
    references: [wordMeaning.id],
  }),
}));

export const wordEmbeddingRelations = relations(wordEmbedding, ({ one }) => ({
  word: one(word, {
    fields: [wordEmbedding.wordId],
    references: [word.id],
  }),
}));

export const quizSessionRelations = relations(quizSession, ({ one }) => ({
  user: one(user, {
    fields: [quizSession.userId],
    references: [user.id],
  }),
  wordSet: one(wordSet, {
    fields: [quizSession.wordSetId],
    references: [wordSet.id],
  }),
}));
