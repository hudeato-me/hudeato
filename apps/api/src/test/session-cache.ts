import { vi } from "vitest";
import { SESSION_CACHE_MAX_AGE_SECONDS } from "../lib/auth/better-auth-config";

// 時計だけを進めて、Cookie に写したセッションの期限を切らす。
// 呼んだテストは afterEach で vi.useRealTimers() する。
export const waitForSessionCacheToExpire = () => {
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(Date.now() + (SESSION_CACHE_MAX_AGE_SECONDS + 1) * 1000);
};
