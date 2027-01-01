import { Redirect, Stack, type Href } from 'expo-router'
import { pendingDestination } from '~/lib/pending-destination'
import { useSession } from '~/lib/session'
import { colors } from '~/theme'

export default function AuthLayout() {
  const { state } = useSession()

  // ログインできたら、開こうとしていた画面へ進む
  if (state.status === 'signedIn') {
    return <Redirect href={(pendingDestination() ?? '/') as Href} />
  }
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.paper } }} />
  )
}
