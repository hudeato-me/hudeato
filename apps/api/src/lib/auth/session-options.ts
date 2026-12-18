const ONE_DAY_IN_SECONDS = 60 * 60 * 24;

/**
 * better-auth のセッション有効期限。本番設定とテスト設定で共有する。
 *
 * - expiresIn: 最後にセッションが延長されてから、この期間アクセスがなければ失効する。
 *   言葉集めは毎日開くとは限らないため、30日空いてもログインし直さずに済む長さにする。
 * - updateAge: この間隔ごとに、アクセス時にセッションと Cookie の期限を延長する。
 */
export const sessionOptions = {
	expiresIn: ONE_DAY_IN_SECONDS * 30,
	updateAge: ONE_DAY_IN_SECONDS,
} as const;
