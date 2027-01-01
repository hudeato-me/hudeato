import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { LuPlus, LuTrash2 } from 'react-icons/lu'
import { Button } from '~/components/ui/Button'
import { ConfirmDialog } from '~/components/ui/Dialog'
import { IconButton } from '~/components/ui/IconButton'
import { useToast } from '~/components/ui/toast'
import { accountKeys, usePasskeys } from '~/hooks/use-account'
import { describeAuthError, NETWORK_MESSAGE } from '~/lib/auth/errors'
import { addPasskey, isPasskeySupported } from '~/lib/auth/passkey'
import { authClient } from '~/lib/auth-client'
import { formatDate } from '~/lib/billing-format'
import { haptic } from '~/lib/haptic'
import { ErrorRow, LoadingRows } from './QueryRows'
import { SettingsGroup, SettingsRow } from './SettingsGroup'

export function PasskeyGroup() {
    const toast = useToast()
    const queryClient = useQueryClient()
    const passkeys = usePasskeys(true)
    const [isAdding, setAdding] = useState(false)
    const [removing, setRemoving] = useState<{ id: string; name: string } | null>(null)
    const [isConfirmOpen, setConfirmOpen] = useState(false)
    const [isRemoving, setIsRemoving] = useState(false)
    const isSupported = isPasskeySupported()

    const reload = () => queryClient.invalidateQueries({ queryKey: accountKeys.passkeys })

    const add = async () => {
        setAdding(true)
        const result = await addPasskey().catch(() => null)
        if (result?.data) {
            await reload()
            haptic('success')
            toast.show({ tone: 'success', message: 'パスキーを追加しました' })
        } else {
            const code = result?.error && 'code' in result.error ? result.error.code : undefined
            // 自分で閉じたときは、何も言わない
            if (code !== 'ERROR_CEREMONY_ABORTED') {
                haptic('error')
                toast.show({
                    tone: 'danger',
                    message:
                        code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED'
                            ? 'この端末のパスキーは、もう登録されています'
                            : code === 'SESSION_NOT_FRESH'
                              ? describeAuthError(result?.error, 'passkey').message
                              : 'パスキーを追加できませんでした。もう一度お試しください',
                })
            }
        }
        setAdding(false)
    }

    const remove = async () => {
        if (!removing) return
        setIsRemoving(true)
        const result = await authClient.passkey.deletePasskey({ id: removing.id }).catch(() => null)
        setIsRemoving(false)
        setConfirmOpen(false)
        if (!result || result.error) {
            haptic('error')
            toast.show({
                tone: 'danger',
                message: result ? '削除できませんでした。もう一度お試しください' : NETWORK_MESSAGE,
            })
            return
        }
        await reload()
        toast.show({ message: 'パスキーを削除しました' })
    }

    return (
        <SettingsGroup
            title="パスキー"
            description="指紋や顔、端末のロックでログインできます。パスワードを覚える必要がありません。"
        >
            {passkeys.isPending ? (
                <LoadingRows count={1} />
            ) : passkeys.isError && !passkeys.data ? (
                <ErrorRow
                    subject="パスキー"
                    onRetry={() => void passkeys.refetch()}
                    isRetrying={passkeys.isFetching}
                />
            ) : (
                passkeys.data?.map((passkey) => {
                    const name = passkey.name || 'パスキー'
                    return (
                        <SettingsRow
                            key={passkey.id}
                            label={name}
                            description={passkey.createdAt ? `${formatDate(passkey.createdAt)}に追加` : undefined}
                        >
                            <IconButton
                                label={`${name} を削除`}
                                icon={<LuTrash2 />}
                                onClick={() => {
                                    setRemoving({ id: passkey.id, name })
                                    setConfirmOpen(true)
                                }}
                            />
                        </SettingsRow>
                    )
                })
            )}
            <div className="px-4 py-3 lg:px-5">
                {isSupported ? (
                    <Button
                        variant="secondary"
                        size="sm"
                        icon={<LuPlus aria-hidden />}
                        loading={isAdding}
                        onClick={() => void add()}
                    >
                        パスキーを追加
                    </Button>
                ) : (
                    <p className="text-[13px] text-ink-muted">このブラウザはパスキーに対応していません。</p>
                )}
            </div>
            <ConfirmDialog
                open={isConfirmOpen}
                onClose={() => setConfirmOpen(false)}
                onConfirm={() => void remove()}
                title={`${removing?.name ?? 'パスキー'} を削除しますか`}
                description="このパスキーではログインできなくなります。端末に残ったパスキーは、端末の設定から消してください。"
                confirmLabel="削除する"
                tone="danger"
                loading={isRemoving}
            />
        </SettingsGroup>
    )
}
