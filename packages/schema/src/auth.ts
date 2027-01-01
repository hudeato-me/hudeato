import { z } from "zod";

// GET /auth-config のレスポンス。使える手段だけを画面に出すために使う。
export const AuthConfigSchema = z.object({
	google: z.boolean(),
	passkey: z.boolean(),
	passwordReset: z.boolean(),
});
export type AuthConfig = z.infer<typeof AuthConfigSchema>;

// POST /onboarding/complete のレスポンス。時刻は ISO 8601。
export const OnboardingCompleteResponseSchema = z.object({
	onboardingCompletedAt: z.string(),
});
export type OnboardingCompleteResponse = z.infer<
	typeof OnboardingCompleteResponseSchema
>;
