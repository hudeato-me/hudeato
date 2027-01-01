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

    it("学習で使う API は、登録や AI の枠を減らさない専用の枠で数える", () => {
        const study = rateLimitBucketFor("GET", "/api/v1/quiz/set-1");
        expect(study.requestsPerMinute).toBe(600);
        expect(study.prefix).not.toBe(rateLimitBucketFor("POST", "/api/v1/sets/set-1/words").prefix);
        for (const [method, path] of [
            ["POST", "/api/v1/quiz/set-1/answer"],
            ["GET", "/api/v1/quiz/set-1/word-1/explain"],
            ["POST", "/api/v1/quiz/set-1/sessions"],
            ["GET", "/api/v1/cards/set-1"],
            ["POST", "/api/v1/cards/set-1/batch"],
            ["GET", "/api/v1/study/set-1/summary"],
            // メソッドが違えばスワイプ記録として扱わない
            ["GET", "/api/v1/cards/set-1/swipe"],
        ]) {
            expect(rateLimitBucketFor(method, path)).toBe(study);
        }
    });

    it("読み上げは専用の枠で数える", () => {
        const tts = rateLimitBucketFor("GET", "/api/v1/tts");
        expect(tts.requestsPerMinute).toBe(300);
        expect(tts.prefix).not.toBe(rateLimitBucketFor("GET", "/api/v1/quiz/set-1").prefix);
    });

    it("言葉の登録・アップロード・決済などは共通の枠で数える", () => {
        const defaultBucket = rateLimitBucketFor("GET", "/api/v1/sets");
        expect(defaultBucket.requestsPerMinute).toBe(100);
        for (const [method, path] of [
            ["POST", "/api/v1/sets/set-1/words"],
            ["POST", "/api/v1/sets/set-1/words/word-1/recomplete"],
            ["POST", "/api/v1/upload"],
            ["POST", "/api/v1/billing/checkout"],
        ]) {
            expect(rateLimitBucketFor(method, path)).toBe(defaultBucket);
        }
    });

    it("入力中の言葉の確認は専用の枠で数える", () => {
        const bucket = rateLimitBucketFor("GET", "/api/v1/sets/set-1/words/lookup");
        expect(bucket.requestsPerMinute).toBe(300);
        expect(bucket.prefix).not.toBe(rateLimitBucketFor("GET", "/api/v1/sets/set-1/words").prefix);
        expect(rateLimitBucketFor("GET", "/api/v1/sets/set-1/words/lookup-x").requestsPerMinute).toBe(100);
    });
});
