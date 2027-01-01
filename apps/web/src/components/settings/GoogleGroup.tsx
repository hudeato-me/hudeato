import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { GoogleMark } from '~/components/auth/GoogleMark'
import { Button } from '~/components/ui/Button'
import { ConfirmDialog } from '~/components/ui/Dialog'
import { useToast } from '~/components/ui/toast'
import { accountKeys } from '~/hooks/use-account'
import { describeAuthError, NETWORK_MESSAGE } from '~/lib/auth/errors'
import { authClient } from '~/lib/auth-client'
import { haptic } from '~/lib/haptic'
import { SettingsGroup, SettingsRow } from './SettingsGroup'

export function GoogleGroup({
    isLinked,
    canUnlink,
    isAvailable,
}: {
    isLinked: boolean
    /** Google だけでログインしている人は解除できない */
    canUnlink: boolean
    isAvailable: boolean
}) {
    const toast = useToast()
    const queryClient = useQueryClient()
    const [isLinking, setLinking] = useState(false)
    const [isConfirmOpen, setConfirmOpen] = useState(false)
    const [isUnlinking, setUnlinking] = useState(false)

    const link = async () => {
        setLinking(true)
        const url = `${window.location.origin}/settings`
        const result = await authClient
            .linkSocial({ provider: 'google', callbackURL: url, errorCallbackURL: url })
            .catch(() => null)
        if (!result || result.error) {
            haptic('error')
            setLinking(false)
            toast.show({
                tone: 'danger',
                message: result ? describeAuthError(result.error, 'generic').message : NETWORK_MESSAGE,
            })
        }
    }

    const unlink = async () => {
        setUnlinking(true)
        const result = await authClient.unlinkAccount({ providerId: 'google' }).catch(() => null)
        setUnlinking(false)
        setConfirmOpen(false)
        if (!result || result.error) {
            haptic('error')
            toast.show({
                tone: 'danger',
                duration: 8000,
                message: result ? describeAuthError(result.error, 'generic').message : NETWORK_MESSAGE,
            })
            return
        }
        await queryClient.invalidateQueries({ queryKey: accountKeys.accounts })
        toast.show({ message: 'Google との連携を解除しました' })
    }

    return (
        <SettingsGroup title="ほかのサービス">
            <SettingsRow
                label={
                    <span className="flex items-center gap-2">
                        <GoogleMark />
                        Google
                    </span>
                }
                description={
                    !isLinked
                        ? '連携すると、Google でログインできます。'
                        : canUnlink
                          ? '連携しています。'
                          : '連携しています。解除するには、先にパスワードを設定してください。'
                }
            >
                {isLinked
                    ? canUnlink && (
                          <Button variant="secondary" size="sm" onClick={() => setConfirmOpen(true)}>
                              解除
                          </Button>
                      )
                    : isAvailable && (
                          <Button variant="secondary" size="sm" loading={isLinking} onClick={() => void link()}>
                              連携する
                          </Button>
                      )}
            </SettingsRow>
            <ConfirmDialog
                open={isConfirmOpen}
                onClose={() => setConfirmOpen(false)}
                onConfirm={() => void unlink()}
                title="Google との連携を解除しますか"
                description="Google ではログインできなくなります。メールアドレスとパスワードでログインしてください。"
                confirmLabel="解除する"
                tone="danger"
                loading={isUnlinking}
            />
        </SettingsGroup>
    )
}
