import type { Bindings } from "../../types/bindings";

export type OriginEnv = Pick<
	Bindings,
	| "ENVIRONMENT"
	| "BETTER_AUTH_BASE_URL"
	| "WEB_ORIGIN"
	| "DEV_ALLOWED_ORIGINS"
	| "EXTENSION_IDS"
>;

// モバイルアプリの URL スキーム。アプリは Origin の代わりにこれを expo-origin で名乗る。
export const MOBILE_APP_ORIGIN = "hudeato://";

// 開発中に許可するオリジン（localhost と RFC1918 のプライベート IP の任意ポート）
const DEV_ORIGIN_PATTERN =
	/^http:\/\/(localhost|127\.0\.0\.1|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}):\d+$/;

const EXTENSION_SCHEME = "chrome-extension://";

const parseList = (value?: string): string[] =>
	(value ?? "")
		.split(",")
		.map((entry) => entry.trim())
		.filter(Boolean);

const toOrigin = (url?: string): string | undefined => {
	if (!url) return undefined;
	try {
		return new URL(url).origin;
	} catch {
		return undefined;
	}
};

/**
 * 公開している環境かどうか。開発用の許可（localhost など）はここが false のときだけ使う。
 * デプロイ先は必ず https なので、ENVIRONMENT の設定が漏れても開発用の許可を持ち込まない。
 */
export const isDeployed = (env: OriginEnv): boolean =>
	env.ENVIRONMENT === "production" ||
	env.ENVIRONMENT === "preview" ||
	(env.BETTER_AUTH_BASE_URL?.startsWith("https://") ?? false);

/**
 * Web アプリが実際に開かれるオリジン。認証の戻り先やパスキーの rpID に使う。
 * 公開環境は Web と API が同じオリジンなので、WEB_ORIGIN が無ければ API の URL から取れる。
 * ローカル開発はポートが違うため、WEB_ORIGIN が無ければ分からない。
 */
export const primaryWebOrigin = (env: OriginEnv): string | undefined =>
	toOrigin(env.WEB_ORIGIN) ??
	(isDeployed(env) ? toOrigin(env.BETTER_AUTH_BASE_URL) : undefined);

// 設定で明示した Web のオリジン
const configuredWebOrigins = (env: OriginEnv): string[] => [
	...new Set(
		[
			toOrigin(env.WEB_ORIGIN),
			toOrigin(env.BETTER_AUTH_BASE_URL),
			...parseList(env.DEV_ALLOWED_ORIGINS).map((entry) =>
				// 末尾の "/" は落とす（"exp://" のようなスキームの "//" は残す）
				entry.replace(/(?<=[^/:])\/+$/, ""),
			),
		].filter((origin): origin is string => Boolean(origin)),
	),
];

export const isAllowedWebOrigin = (origin: string, env: OriginEnv): boolean =>
	configuredWebOrigins(env).includes(origin) ||
	(!isDeployed(env) && DEV_ORIGIN_PATTERN.test(origin));

// EXTENSION_IDS が空のときは、開発環境に限ってどの拡張機能も通す（読み込むたびに ID が変わるため）
export const isAllowedExtensionOrigin = (
	origin: string,
	env: OriginEnv,
): boolean => {
	if (!origin.startsWith(EXTENSION_SCHEME)) return false;
	const allowedIds = parseList(env.EXTENSION_IDS);
	if (allowedIds.length === 0) return !isDeployed(env);
	return allowedIds.includes(origin.slice(EXTENSION_SCHEME.length));
};

/**
 * better-auth に渡す信頼済みオリジン。戻り先 URL の検査にも使われ、
 * メールのリンクから開くリクエストには Origin が無いので、設定済みの分は常に返す。
 */
export const trustedAuthOrigins = (
	env: OriginEnv,
	request?: Request,
): string[] => {
	const trusted = [...configuredWebOrigins(env), MOBILE_APP_ORIGIN];
	if (isDeployed(env)) return trusted;

	// Expo Go で動かすとき
	trusted.push("exp://");
	// 開発用のオリジンはポートもホストも決まっていないので、リクエストに現れたものを調べる
	if (request) {
		const callbackUrl = new URL(request.url).searchParams.get("callbackURL");
		const candidates = [
			request.headers.get("origin"),
			toOrigin(callbackUrl ?? undefined),
		];
		for (const candidate of candidates) {
			if (candidate && DEV_ORIGIN_PATTERN.test(candidate)) {
				trusted.push(candidate);
			}
		}
	}
	return trusted;
};
