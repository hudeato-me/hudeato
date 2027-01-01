import { useQuery } from '@tanstack/react-query'
import { authClient } from '~/lib/auth-client'

// ログインの手段と端末の一覧。['account'] で始まるキーは端末に保存しない（lib/query-client）

export const accountKeys = {
    all: ['account'] as const,
    accounts: ['account', 'accounts'] as const,
    passkeys: ['account', 'passkeys'] as const,
    sessions: ['account', 'sessions'] as const,
}

const unwrap = <T>(result: { data: T | null; error: { status: number } | null }): T => {
    if (result.error || result.data === null) {
        throw new Error(`auth: ${result.error?.status ?? 'no data'}`)
    }
    return result.data
}

const OPTIONS = { staleTime: 30_000, retry: 1 }

/** このアカウントに結びついたログインの手段（credential と google） */
export const useLinkedAccounts = () =>
    useQuery({
        queryKey: accountKeys.accounts,
        queryFn: async () => unwrap(await authClient.listAccounts()),
        ...OPTIONS,
    })

export const usePasskeys = (enabled: boolean) =>
    useQuery({
        queryKey: accountKeys.passkeys,
        queryFn: async () => unwrap(await authClient.passkey.listUserPasskeys()),
        enabled,
        ...OPTIONS,
    })

export const useSessions = () =>
    useQuery({
        queryKey: accountKeys.sessions,
        queryFn: async () => unwrap(await authClient.listSessions()),
        ...OPTIONS,
    })
