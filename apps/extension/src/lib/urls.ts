// web アプリの行き先。画面の URL はここだけで決める。

export const createWebUrls = (origin: string) => ({
	home: `${origin}/dashboard`,
	login: `${origin}/login`,
	list: (setId: string | null, wordId?: string | null) => {
		const url = new URL("/list", origin);
		if (setId) url.searchParams.set("set", setId);
		if (wordId) url.searchParams.set("word", wordId);
		return url.href;
	},
	plans: `${origin}/settings?section=plan`,
});

// ログインや最初の設定の途中の画面。ここを抜けたら、集める続きを始められる
const SIGNING_IN_PATHS = /^\/($|login|onboarding|reset-password)/u;

/** ログインを終えて web アプリの中に入ったページかどうか。 */
export const isSignedInPage = (origin: string, url: string): boolean => {
	let parsed: URL;
	try {
		parsed = new URL(url);
	} catch {
		return false;
	}
	return parsed.origin === origin && !SIGNING_IN_PATHS.test(parsed.pathname);
};
