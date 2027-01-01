// 初回の案内を出すかどうか。済ませた直後はセッションの写しが古いことがあるので、端末の側でも覚える。
import { authClient, type SessionUser } from '~/lib/auth-client'
import { client, parseResponse } from '~/lib/api-client'
import { createStore, useStore } from '~/lib/store'

const completedUsers = createStore<ReadonlySet<string>>(new Set())

/**
 * null だけが「まだ」。項目が無い写しは、案内ができる前からの利用者。
 * 通信できないときは、案内を出しても先へ進めないので出さない。
 */
export function useNeedsOnboarding(user: SessionUser | null, isOffline: boolean) {
  const isCompletedHere = useStore(completedUsers, (users) => !!user && users.has(user.id))
  return !!user && user.onboardingCompletedAt === null && !isOffline && !isCompletedHere
}

export async function completeOnboarding(userId: string) {
  await parseResponse(client.api.v1.onboarding.complete.$post())
  completedUsers.set((users) => new Set(users).add(userId))
  // 次の起動で古い写しを読まないように、セッションを取り直す（失敗しても先へ進める）
  void authClient
    .getSession({ query: { disableCookieCache: true } })
    .then(() => authClient.$store.notify('$sessionSignal'))
    .catch(() => {})
}
