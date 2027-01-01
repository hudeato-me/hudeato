import type { AuthConfig } from "@hudeato/schema";
import { Hono } from "hono";
import {
	emailSettings,
	googleCredentials,
	passkeySettings,
} from "../lib/auth/better-auth-config";
import type { Bindings } from "../types";

// WebAuthn の rpID には IP アドレスを使えない
const IP_ADDRESS_PATTERN = /^(\d{1,3}(\.\d{1,3}){3}|\[.*\])$/;

const isPasskeyAvailable = (env: Bindings): boolean => {
	const { rpID } = passkeySettings(env);
	return rpID !== undefined && !IP_ADDRESS_PATTERN.test(rpID);
};

// ログイン前の画面が読むので認証は要らない。値そのものは返さず、使えるかどうかだけ。
const authConfig = new Hono<{ Bindings: Bindings }>().get("/", (c) =>
	c.json({
		google: googleCredentials(c.env) !== null,
		passkey: isPasskeyAvailable(c.env),
		passwordReset: emailSettings(c.env) !== null,
	} satisfies AuthConfig),
);

export default authConfig;
