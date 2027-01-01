import { createAuthClient } from "better-auth/react";
import { apiBaseUrl } from "~/lib/api-base-url";
import { notifyAuthChange } from "~/lib/auth-events";

export const authClient = createAuthClient({
	baseURL: apiBaseUrl,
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
