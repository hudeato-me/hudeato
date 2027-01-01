import { Polar } from "@polar-sh/sdk";

// Polar が応答しないときに、画面の操作を待たせ続けない
const TIMEOUT_MS = 10_000;

export const createPolarClient = (config: {
	accessToken: string;
	server: "production" | "sandbox";
}) =>
	new Polar({
		accessToken: config.accessToken,
		server: config.server,
		timeoutMs: TIMEOUT_MS,
	});
