import type { BetterAuthOptions } from "better-auth";

type SecondaryStorage = NonNullable<BetterAuthOptions["secondaryStorage"]>;

type StoredSession = {
	session: object;
	user: { createdAt?: unknown; onboardingCompletedAt?: unknown };
};

const isStoredSession = (value: unknown): value is StoredSession =>
	typeof value === "object" &&
	value !== null &&
	"session" in value &&
	"user" in value &&
	typeof value.user === "object" &&
	value.user !== null;

const withOnboardingDefault = (value: unknown): unknown => {
	// Upstash は JSON を解釈して返すので、文字列とオブジェクトの両方が来る
	let parsed: unknown = value;
	if (typeof value === "string") {
		try {
			parsed = JSON.parse(value);
		} catch {
			return value;
		}
	}
	if (!isStoredSession(parsed) || "onboardingCompletedAt" in parsed.user) {
		return value;
	}
	const completed = {
		...parsed,
		user: { ...parsed.user, onboardingCompletedAt: parsed.user.createdAt },
	};
	return typeof value === "string" ? JSON.stringify(completed) : completed;
};

/**
 * セッションはユーザー情報の写しを持つ。onboardingCompletedAt の項目そのものが無い写しは
 * この項目ができる前から使っている人のものなので、案内を済みとして読む
 * （新しく登録した人の写しには null が入る）。
 */
export const withSessionDefaults = (
	storage: SecondaryStorage,
): SecondaryStorage => ({
	...storage,
	get: async (key) => withOnboardingDefault(await storage.get(key)),
});
