import { createAuthClient } from "better-auth/react";
import { apiBaseUrl } from "~/lib/api-base-url";

export const authClient = createAuthClient({
	baseURL: apiBaseUrl,
});
