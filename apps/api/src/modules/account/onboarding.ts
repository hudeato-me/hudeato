import type { Auth } from "../../lib/auth/better-auth-config";

type InternalAdapter = Awaited<Auth["$context"]>["internalAdapter"];

/**
 * 案内を済みにして、その時刻を返す。何度呼んでも最初の時刻を保つ。
 * better-auth を通して書くことで、保管中の全端末のセッションも新しくなる。
 */
export const completeOnboarding = async (
	internalAdapter: InternalAdapter,
	userId: string,
): Promise<Date> => {
	const user = (await internalAdapter.findUserById(userId)) as {
		onboardingCompletedAt?: Date | null;
	} | null;
	const completedAt = user?.onboardingCompletedAt ?? new Date();
	// 済んでいても書き直して、古い写しを持つセッションを直す
	await internalAdapter.updateUser(userId, {
		onboardingCompletedAt: completedAt,
	});
	return completedAt;
};
