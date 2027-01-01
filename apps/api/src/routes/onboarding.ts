import type { OnboardingCompleteResponse } from "@hudeato/schema";
import { Hono } from "hono";
import { deleteCookie } from "hono/cookie";
import getAuth from "../lib/auth/auth";
import { completeOnboarding } from "../modules/account/onboarding";
import type { Bindings, WordsRouteVariables } from "../types";

const onboarding = new Hono<{
	Bindings: Bindings;
	Variables: WordsRouteVariables;
}>().post("/complete", async (c) => {
	const context = await getAuth(c).$context;
	const completedAt = await completeOnboarding(
		context.internalAdapter,
		c.get("userId"),
	);

	// Cookie に写したセッションは古いままなので捨て、次の確認で読み直させる
	const { name, attributes } = context.authCookies.sessionData;
	deleteCookie(c, name, { path: attributes.path, secure: attributes.secure });

	return c.json({
		onboardingCompletedAt: completedAt.toISOString(),
	} satisfies OnboardingCompleteResponse);
});

export default onboarding;
