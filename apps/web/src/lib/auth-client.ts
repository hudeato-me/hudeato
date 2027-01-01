import { passkeyClient } from "@better-auth/passkey/client";
import { inferAdditionalFields } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import { apiBaseUrl } from "~/lib/api-base-url";
import { notifyAuthChange } from "~/lib/auth-events";

export const authClient = createAuthClient({
	baseURL: apiBaseUrl,
	plugins: [
		passkeyClient(),
		// API の user.additionalFields と同じ形。セッションに含まれて届く
		inferAdditionalFields({
			user: {
				onboardingCompletedAt: { type: "date", required: false, input: false },
			},
		}),
	],
	fetchOptions: {
		// ログイン状態を変える呼び出し（サインイン・サインアウトなど）の前後で、覚えた状態を捨てる
		onRequest: (context) => {
			if (context.method !== "GET") notifyAuthChange();
		},
		onResponse: (context) => {
			if (context.request.method !== "GET") notifyAuthChange();
		},
	},
});
