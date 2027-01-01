import { createMiddleware } from "hono/factory";
import { Ratelimit } from "@upstash/ratelimit";
import { getRedis } from "../lib/redis/redis";
import { Bindings, WordsRouteVariables } from "../types";

// レート制限の枠。枠ごとに別々に数える。
type RateLimitBucket = {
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

// リクエストがどの枠で数えられるかを決める。
export const rateLimitBucketFor = (method: string, path: string): RateLimitBucket => {
    if (method === "POST" && CARD_SWIPE_PATH_PATTERN.test(path)) return CARD_SWIPE_BUCKET;
    if (method === "GET" && WORD_LOOKUP_PATH_PATTERN.test(path)) return WORD_LOOKUP_BUCKET;
    return DEFAULT_BUCKET;
};

export const rateLimiter = createMiddleware<{
    Bindings: Bindings;
    Variables: WordsRouteVariables;
}>(async (c, next) => {
    const redisParams = c.var.redisParams;
    if (!redisParams) {
        return next();
    }

    const redis = getRedis(redisParams);
    const bucket = rateLimitBucketFor(c.req.method, c.req.path);
    // レイトリミットを設ける関数を定義
    const ratelimit = new Ratelimit({
        redis: redis,
        prefix: bucket.prefix,
        limiter: Ratelimit.slidingWindow(bucket.requestsPerMinute, "1 m"),
        ephemeralCache: new Map(),
    });
    // ユーザーIDを取得
    const identifier = c.get("userId");
    if (!identifier) {
        return c.json({ error: "Unauthorized" }, 401);
    }
    // 取得したユーザーIDに対してレイトリミットを適用
    const { success, limit, remaining, reset } = await ratelimit.limit(identifier);
    // レイトリミットのヘッダーを設定
    c.header("X-RateLimit-Limit", limit.toString());
    c.header("X-RateLimit-Remaining", remaining.toString());
    c.header("X-RateLimit-Reset", reset.toString());
    // レイトリミットを超えていたらエラーを返す
    if (!success) {
        return c.json({ error: "Too Many Requests" }, 429);
    }

    await next();
});
