import { expo } from "@better-auth/expo";
import { passkey } from "@better-auth/passkey";
import { betterAuth, type BetterAuthOptions } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { openAPI } from "better-auth/plugins";
import { prepareAccountDeletion } from "../../modules/account/service";
import type { Bindings } from "../../types/bindings";
import type { Db } from "../../types/words-route-type";
import { logError, logWarn, redactText } from "../log";
import { isDeployed, primaryWebOrigin, trustedAuthOrigins } from "./origins";
import { buildResetPasswordEmail } from "./reset-password-email";
import { withSessionDefaults } from "./session-defaults";

// API はセッションを署名付き Cookie の写しで確かめ、毎回は保管先を見に行かない。
// ログアウトやパスワード変更の後も、ほかの端末ではこの秒数だけ有効なままになる。
export const SESSION_CACHE_MAX_AGE_SECONDS = 60;

const RESET_PASSWORD_TOKEN_MINUTES = 60;

export interface AuthDependencies {
	env: Bindings;
	db: Db;
	secondaryStorage: NonNullable<BetterAuthOptions["secondaryStorage"]>;
	// 応答を返したあとも処理を続けさせる。渡さない場合は終わるまで待つ。
	waitUntil?: (task: Promise<unknown>) => void;
	// 同じ相手から続けて叩くテストのためだけに止める
	rateLimit?: boolean;
}

// どのログイン手段が使えるか。設定が揃っていないものは画面にも出さない。
export const googleCredentials = (env: Bindings) =>
	env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
		? {
				clientId: env.GOOGLE_CLIENT_ID,
				clientSecret: env.GOOGLE_CLIENT_SECRET,
			}
		: null;

export const emailSettings = (env: Bindings) =>
	env.EMAIL && env.EMAIL_FROM
		? { sender: env.EMAIL, from: env.EMAIL_FROM }
		: null;

// パスキーは Web が開かれるドメインに結びつく。ローカル開発で WEB_ORIGIN が無いときは、
// API と同じホスト名を rpID にし、オリジンはブラウザが送ってきた値を使う。
export const passkeySettings = (env: Bindings) => {
	const origin = primaryWebOrigin(env);
	const url = origin ?? env.BETTER_AUTH_BASE_URL;
	return {
		rpName: "hudeato",
		rpID: url ? new URL(url).hostname : undefined,
		origin,
	};
};

export const createAuthOptions = ({
	env,
	db,
	secondaryStorage,
	waitUntil,
	rateLimit = true,
}: AuthDependencies) => {
	const google = googleCredentials(env);
	const email = emailSettings(env);
	const webOrigin = primaryWebOrigin(env);

	return {
		database: drizzleAdapter(db, { provider: "sqlite" }),
		secondaryStorage: withSessionDefaults(secondaryStorage),
		baseURL: env.BETTER_AUTH_BASE_URL,
		secret: env.BETTER_AUTH_SECRET,
		trustedOrigins: (request?: Request) => trustedAuthOrigins(env, request),
		session: {
			cookieCache: {
				enabled: true,
				maxAge: SESSION_CACHE_MAX_AGE_SECONDS,
			},
		},
		user: {
			additionalFields: {
				// 案内を終えた時刻は専用の API だけが書く
				onboardingCompletedAt: {
					type: "date",
					required: false,
					input: false,
				},
			},
			deleteUser: {
				enabled: true,
				beforeDelete: async (user: { id: string }) => {
					await prepareAccountDeletion({ userId: user.id, env, db });
				},
			},
		},
		emailAndPassword: {
			enabled: true,
			revokeSessionsOnPasswordReset: true,
			resetPasswordTokenExpiresIn: RESET_PASSWORD_TOKEN_MINUTES * 60,
			...(email && {
				sendResetPassword: async ({
					user,
					url,
				}: {
					user: { email: string };
					url: string;
				}) => {
					const sending = email.sender
						.send(
							buildResetPasswordEmail({
								from: email.from,
								to: user.email,
								url,
								expiresInMinutes: RESET_PASSWORD_TOKEN_MINUTES,
							}),
						)
						.catch((error: unknown) => logError("email.reset_password_failed", error));
					// 登録のあるメールかどうかが応答時間に表れないよう、送信は待たせない
					if (waitUntil) waitUntil(sending);
					else await sending;
				},
			}),
		},
		socialProviders: google
			? { google: { ...google, prompt: "select_account" as const } }
			: {},
		account: {
			// このアプリはメールの持ち主かを確かめずに登録を受けるので、同じメールの Google を
			// 自動では結びつけない（他人が先に登録しておくと、本人のデータを覗けてしまう）。
			accountLinking: { disableImplicitLinking: true },
		},
		onAPIError: {
			// 想定外の例外は better-auth に任せると値ごとログに出るので、こちらの共通の処理まで投げさせる
			throw: true,
			// Google から戻るときの失敗は、Web のログイン画面に ?error= を付けて見せる
			...(webOrigin && { errorURL: `${webOrigin}/login` }),
		},
		rateLimit: {
			enabled: rateLimit,
			storage: "secondary-storage",
			customRules: {
				// 画面を開くたびに呼ばれるので数えない（数えると保管先への往復が増える）
				"/get-session": false,
				"/sign-in/*": { window: 60, max: 10 },
				"/sign-up/*": { window: 60, max: 5 },
				"/request-password-reset": { window: 60, max: 3 },
				"/reset-password": { window: 60, max: 5 },
				"/passkey/verify-authentication": { window: 60, max: 10 },
				"/delete-user": { window: 60, max: 5 },
			},
		},
		logger: {
			// better-auth は見出しの後ろや付帯情報にメールアドレス・URL・クエリの引数を載せる。
			// 見出しの先頭と例外の種類だけを残す
			log: (level, message: unknown, ...details: unknown[]) => {
				const write = level === "error" ? logError : logWarn;
				write(
					"auth.log",
					[message, ...details].find((detail) => detail instanceof Error),
					{
						summary:
							typeof message === "string"
								? redactText(message.split(/[:\n]/)[0]).slice(0, 120)
								: undefined,
					},
				);
			},
		},
		advanced: {
			// 利用者が書き換えられないヘッダーだけを信じる
			ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
		},
		plugins: [
			passkey(passkeySettings(env)),
			expo(),
			// API の一覧ページは開発中だけ出す
			...(isDeployed(env) ? [] : [openAPI()]),
		],
	} satisfies BetterAuthOptions;
};

export const createAuth = (dependencies: AuthDependencies) =>
	betterAuth(createAuthOptions(dependencies));

export type Auth = ReturnType<typeof createAuth>;
