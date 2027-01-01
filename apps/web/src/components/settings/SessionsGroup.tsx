import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Button } from '~/components/ui/Button'
import { useToast } from '~/components/ui/toast'
import { accountKeys, useSessions } from '~/hooks/use-account'
import { describeDevice } from '~/lib/auth/device-name'
import { NETWORK_MESSAGE } from '~/lib/auth/errors'
import { authClient } from '~/lib/auth-client'
import { formatDate } from '~/lib/billing-format'
import { haptic } from '~/lib/haptic'
import { ErrorRow, LoadingRows } from './QueryRows'
import { SettingsGroup, SettingsRow } from './SettingsGroup'

// 一度に並べる数。残りは「すべて表示」で開く
const VISIBLE_COUNT = 5

/** ログイン中の端末。この端末を先頭に、新しい順 */
export function SessionsGroup({ currentToken }: { currentToken: string }) {
    const toast = useToast()
    const queryClient = useQueryClient()
    const sessions = useSessions()
    const [revoking, setRevoking] = useState<string | null>(null)
    const [showsAll, setShowsAll] = useState(false)

    const sorted = [...(sessions.data ?? [])].sort((a, b) => {
        if (a.token === currentToken) return -1
        if (b.token === currentToken) return 1
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    })
    const visible = showsAll ? sorted : sorted.slice(0, VISIBLE_COUNT)
    const others = sorted.filter((session) => session.token !== currentToken)

    const revoke = async (key: string, request: () => Promise<{ error: unknown }>) => {
        setRevoking(key)
        const result = await request().catch(() => null)
        if (!result || result.error) {
            haptic('error')
            toast.show({
                tone: 'danger',
                message: result ? 'ログアウトできませんでした。もう一度お試しください' : NETWORK_MESSAGE,
            })
        } else {
            await queryClient.invalidateQueries({ queryKey: accountKeys.sessions })
            toast.show({ message: 'ログアウトしました' })
        }
        setRevoking(null)
    }

    return (
        <SettingsGroup title="ログイン中の端末">
            {sessions.isPending ? (
                <LoadingRows />
            ) : sessions.isError && !sessions.data ? (
                <ErrorRow
                    subject="端末の一覧"
                    onRetry={() => void sessions.refetch()}
                    isRetrying={sessions.isFetching}
                />
            ) : (
                visible.map((session) => {
                    const isCurrent = session.token === currentToken
                    const name = describeDevice(session.userAgent)
                    return (
                        <SettingsRow
                            key={session.token}
                            label={name}
                            description={
                                isCurrent ? (
                                    <span className="text-success">この端末</span>
                                ) : (
                                    `最後の利用 ${formatDate(session.updatedAt)}`
                                )
                            }
                        >
                            {!isCurrent && (
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    aria-label={`${name} をログアウト`}
                                    loading={revoking === session.token}
                                    onClick={() =>
                                        void revoke(session.token, () =>
                                            authClient.revokeSession({ token: session.token }),
                                        )
                                    }
                                >
                                    ログアウト
                                </Button>
                            )}
                        </SettingsRow>
                    )
                })
            )}
            {sorted.length > VISIBLE_COUNT && (
                <div className="px-4 py-2 lg:px-5">
                    <Button variant="ghost" size="sm" onClick={() => setShowsAll((current) => !current)}>
                        {showsAll ? '少なく表示' : `すべて表示（${sorted.length}）`}
                    </Button>
                </div>
            )}
            {others.length > 0 && (
                <div className="px-4 py-3 lg:px-5">
                    <Button
                        variant="secondary"
                        size="sm"
                        loading={revoking === 'others'}
                        onClick={() => void revoke('others', () => authClient.revokeOtherSessions())}
                    >
                        ほかのすべての端末からログアウト
                    </Button>
                </div>
            )}
        </SettingsGroup>
    )
}
