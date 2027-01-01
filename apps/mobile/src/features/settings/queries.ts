import { useQuery } from '@tanstack/react-query'
import { client, parseResponse } from '~/lib/api-client'
import { authClient } from '~/lib/auth-client'
import { FAIL_FAST } from '~/lib/fail-fast'
import { useCurrentUser } from '~/lib/session'

export function useBillingMe() {
  return useQuery({
    ...FAIL_FAST,
    queryKey: ['billing', 'me'],
    queryFn: () => parseResponse(client.api.v1.billing.me.$get()),
  })
}

/** パスワードで登録した人か（Google だけの人には、パスワードの欄を出さない）。 */
export function useHasPassword() {
  const userId = useCurrentUser().id
  return useQuery({
    ...FAIL_FAST,
    queryKey: ['auth', 'accounts', userId],
    queryFn: async () => {
      const result = await authClient.listAccounts()
      if (result.error) throw new Error('accounts')
      return result.data.some((account) => account.providerId === 'credential')
    },
  })
}
