import { Redirect, Stack, useGlobalSearchParams, usePathname, useSegments } from 'expo-router'
import { useEffect } from 'react'
import { useNeedsOnboarding } from '~/features/onboarding/completion'
import { StudyRecordsProvider } from '~/features/study/StudyRecordsProvider'
import { WordSetProvider } from '~/features/word-sets/WordSetProvider'
import { WordsProvider } from '~/features/words/WordsProvider'
import { forgetDestination, rememberDestination } from '~/lib/pending-destination'
import { useSession } from '~/lib/session'
import { UserDataProvider } from '~/lib/user-data-provider'
import { LaunchScreen } from '~/shell/LaunchScreen'
import { colors } from '~/theme'
import { ErrorState } from '~/ui/ErrorState'
import { Screen } from '~/ui/Screen'

// ディープリンクで直接開いた画面の下にもタブを積み、閉じれば戻れるようにする
export const unstable_settings = { initialRouteName: '(tabs)' }

/** ログインが必要な画面の入口。ここより内側は、持ち主の決まったキャッシュを使う。 */
export default function AppLayout() {
  const { state, isSigningOut, retry } = useSession()
  const pathname = usePathname()
  const params = useGlobalSearchParams<Record<string, string>>()
  const segments = useSegments()
  const isSignedIn = state.status === 'signedIn'
  const needsOnboarding = useNeedsOnboarding(
    state.status === 'signedIn' ? state.user : null,
    state.status === 'signedIn' && state.isOffline,
  )

  // 入れたら戻り先は用済み。残すと次のログインでも同じ画面へ飛ぶ
  useEffect(() => {
    if (isSignedIn && !needsOnboarding) forgetDestination()
  }, [isSignedIn, needsOnboarding])

  if (state.status === 'loading') return <LaunchScreen />
  if (state.status === 'unavailable') {
    return (
      <Screen bottomInset>
        <ErrorState title="サーバーにつながりませんでした" onRetry={() => void retry()} />
      </Screen>
    )
  }
  if (state.status === 'signedOut') {
    // 自分でログアウトしたときは、次のログインをホームから始める
    if (!isSigningOut) rememberDestination(pathname, params, segments)
    return <Redirect href="/login" />
  }

  // 案内が先でも、開こうとしていた画面は覚えておき、済んだら進める
  if (needsOnboarding && pathname !== '/onboarding') {
    rememberDestination(pathname, params, segments)
  }

  return (
    <UserDataProvider key={state.user.id} userId={state.user.id}>
      <StudyRecordsProvider userId={state.user.id}>
        <WordSetProvider userId={state.user.id}>
          <WordsProvider userId={state.user.id}>
            <Stack
              screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.paper } }}
            >
              {/* 案内が済むまでは、案内の画面だけを開ける */}
              <Stack.Protected guard={!needsOnboarding}>
                <Stack.Screen name="(tabs)" />
                {/* 出入りは画面の側で描く（閉じるときに紙片を下の画面へ運ぶ） */}
                <Stack.Screen
                  name="capture"
                  options={{
                    presentation: 'transparentModal',
                    animation: 'none',
                    gestureEnabled: false,
                    contentStyle: { backgroundColor: 'transparent' },
                  }}
                />
                <Stack.Screen name="word/[id]" />
                {/* 出題中は誤って戻らないよう、画面端のスワイプで閉じさせない */}
                <Stack.Screen name="quiz" options={{ gestureEnabled: false }} />
                <Stack.Screen name="cards" options={{ gestureEnabled: false }} />
                <Stack.Screen name="browse" />
              </Stack.Protected>
              <Stack.Screen
                name="onboarding"
                options={{ gestureEnabled: false, animation: 'fade' }}
              />
            </Stack>
          </WordsProvider>
        </WordSetProvider>
      </StudyRecordsProvider>
    </UserDataProvider>
  )
}
