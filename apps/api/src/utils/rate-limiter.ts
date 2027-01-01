import { createMiddleware } from "hono/factory";
import { Ratelimit } from "@upstash/ratelimit";
import { getRedis, type RedisParams } from "../lib/redis/redis";
import { Bindings, WordsRouteVariables } from "../types";

// レート制限の枠。枠ごとに別々に数える。
export type RateLimitBucket = {
    // Redis のキーの接頭辞（枠どうしが同じカウンタを使わないようにする）
    prefix: string;
    requestsPerMinute: number;
};

const DEFAULT_BUCKET: RateLimitBucket = {
    prefix: "@upstash/ratelimit",
    requestsPerMinute: 100,
};

// 単語帳のスワイプ記録の枠。
// 1枚めくるたびに発音(表・裏)とスワイプ記録が飛ぶため、同じ枠で数えると
// 発音が枠を使い切り、学習の記録が黙って落ちる。記録は軽い書き込みなので別に数える。
// 指でめくる速さは速くても1分120枚ほどなので、余裕を持たせる。
const CARD_SWIPE_BUCKET: RateLimitBucket = {
    prefix: "ratelimit:card-swipe",
    requestsPerMinute: 300,
};

// 取り消しも同じ枠（発音で枠を使い切った直後でも、押し間違いを戻せるように）
const CARD_SWIPE_PATH_PATTERN = /\/v1\/cards\/[^/]+\/(swipe|undo)$/;

// 言葉の入力中の確認（重複と候補）の枠。
// 打つ手が止まるたびに呼ばれるので、共通の枠を使い切らないように分ける。
const WORD_LOOKUP_BUCKET: RateLimitBucket = {
    prefix: "ratelimit:word-lookup",
    requestsPerMinute: 300,
};

const WORD_LOOKUP_PATH_PATTERN = /\/v1\/sets\/[^/]+\/words\/lookup$/;

// 学習（出題・回答・解説・単語帳）の枠。
// 速く解き続けると1問で2〜3回呼ぶので、読み取りと軽い記録だけのこれらは別に数える。
// 学習で使った分が、言葉の登録や AI 生成の枠を減らすこともない。
const STUDY_BUCKET: RateLimitBucket = {
    prefix: "ratelimit:study",
    requestsPerMinute: 600,
};

const STUDY_PATH_PATTERN = /\/v1\/(quiz|cards|study)\//;

// 読み上げの枠。単語帳は1枚で表と裏の2回呼ぶ。
const TTS_BUCKET: RateLimitBucket = {
    prefix: "ratelimit:tts",
    requestsPerMinute: 300,
};

const TTS_PATH_PATTERN = /\/v1\/tts$/;

// 読み上げのうち、キャッシュに無くて Google の有料 API を呼ぶ分の枠。
export const TTS_SYNTHESIS_BUCKET: RateLimitBucket = {
    prefix: "ratelimit:tts-synthesis",
    requestsPerMinute: 120,
};

// ログインなしで読める料金の枠（IP ごと）。紹介ページを開くたびに1回呼ばれる。
export const PUBLIC_PLANS_BUCKET: RateLimitBucket = {
    prefix: "ratelimit:public-plans",
    requestsPerMinute: 60,
};

// リクエストがどの枠で数えられるかを決める。
export const rateLimitBucketFor = (method: string, path: string): RateLimitBucket => {
    if (method === "POST" && CARD_SWIPE_PATH_PATTERN.test(path)) return CARD_SWIPE_BUCKET;
    if (method === "GET" && WORD_LOOKUP_PATH_PATTERN.test(path)) return WORD_LOOKUP_BUCKET;
    if (method === "GET" && TTS_PATH_PATTERN.test(path)) return TTS_BUCKET;
    if (STUDY_PATH_PATTERN.test(path)) return STUDY_BUCKET;
    return DEFAULT_BUCKET;
};

// 枠を1回分使う。success が false なら上限を超えている。
export const consumeRateLimit = (
    redisParams: RedisParams,
    bucket: RateLimitBucket,
    identifier: string,
) =>
    new Ratelimit({
        redis: getRedis(redisParams),
        prefix: bucket.prefix,
        limiter: Ratelimit.slidingWindow(bucket.requestsPerMinute, "1 m"),
        ephemeralCache: new Map(),
    }).limit(identifier);

// Retry-After に入れる秒数（枠が空くまで）
export const retryAfterSeconds = (reset: number) =>
    Math.max(1, Math.ceil((reset - Date.now()) / 1000)).toString();

export const rateLimiter = createMiddleware<{
    Bindings: Bindings;
    Variables: WordsRouteVariables;
}>(async (c, next) => {
    const redisParams = c.var.redisParams;
    if (!redisParams) {
        return next();
    }

    const bucket = rateLimitBucketFor(c.req.method, c.req.path);
    // ユーザーIDを取得
    const identifier = c.get("userId");
    if (!identifier) {
        return c.json({ error: "Unauthorized" }, 401);
    }
    // 取得したユーザーIDに対してレイトリミットを適用
    const { success, limit, remaining, reset } = await consumeRateLimit(
        redisParams,
        bucket,
        identifier,
    );
    // レイトリミットのヘッダーを設定
    c.header("X-RateLimit-Limit", limit.toString());
    c.header("X-RateLimit-Remaining", remaining.toString());
    c.header("X-RateLimit-Reset", reset.toString());
    // レイトリミットを超えていたらエラーを返す
    if (!success) {
        c.header("Retry-After", retryAfterSeconds(reset));
        return c.json({ error: "Too Many Requests" }, 429);
    }

    await next();
});
