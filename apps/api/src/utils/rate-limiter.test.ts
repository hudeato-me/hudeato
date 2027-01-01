import { describe, expect, it } from "vitest";
import { rateLimitBucketFor } from "./rate-limiter";

describe("rateLimitBucketFor", () => {
    it("単語帳のスワイプ記録は専用の枠で数える", () => {
        const bucket = rateLimitBucketFor("POST", "/api/v1/cards/set-1/swipe");
        expect(bucket.requestsPerMinute).toBe(300);
        expect(bucket.prefix).not.toBe(rateLimitBucketFor("GET", "/api/v1/tts").prefix);
    });

    it("スワイプの取り消しはスワイプと同じ枠で数える", () => {
        expect(rateLimitBucketFor("POST", "/api/v1/cards/set-1/undo")).toBe(
            rateLimitBucketFor("POST", "/api/v1/cards/set-1/swipe"),
        );
    });

    it("発音やカードの取得は共通の枠で数える", () => {
        const defaultBucket = rateLimitBucketFor("GET", "/api/v1/tts");
        expect(defaultBucket.requestsPerMinute).toBe(100);
        expect(rateLimitBucketFor("GET", "/api/v1/cards/set-1")).toBe(defaultBucket);
        expect(rateLimitBucketFor("POST", "/api/v1/cards/set-1/batch")).toBe(defaultBucket);
        // メソッドが違えばスワイプ記録として扱わない
        expect(rateLimitBucketFor("GET", "/api/v1/cards/set-1/swipe")).toBe(defaultBucket);
    });

    it("入力中の言葉の確認は専用の枠で数える", () => {
        const bucket = rateLimitBucketFor("GET", "/api/v1/sets/set-1/words/lookup");
        expect(bucket.requestsPerMinute).toBe(300);
        expect(bucket.prefix).not.toBe(rateLimitBucketFor("GET", "/api/v1/sets/set-1/words").prefix);
        expect(rateLimitBucketFor("GET", "/api/v1/sets/set-1/words/lookup-x").requestsPerMinute).toBe(100);
    });
});
