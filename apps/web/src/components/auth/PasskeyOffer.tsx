import { useEffect } from 'react'
import { useToast } from '~/components/ui/toast'
import { loadAuthConfig } from '~/lib/auth/auth-config'
import { addPasskey, takePasskeyOffer } from '~/lib/auth/passkey'
import { haptic } from '~/lib/haptic'

// 画面が落ち着いてから、静かに出す
const DELAY_MS = 1500
const LIFETIME_MS = 12_000

/** パスワードでログインした直後に一度だけ、パスキーの登録をすすめる */
export function PasskeyOffer({ userId, enabled }: { userId: string; enabled: boolean }) {
    const toast = useToast()

    useEffect(() => {
        if (!enabled) return
        let isActive = true

        const register = async () => {
            const result = await addPasskey().catch(() => null)
            if (result?.data) {
                haptic('success')
                toast.show({ id: 'passkey-offer', tone: 'success', message: 'パスキーを登録しました' })
            } else if (!result?.error || !('code' in result.error) || result.error.code !== 'ERROR_CEREMONY_ABORTED') {
                toast.show({
                    id: 'passkey-offer',
                    tone: 'danger',
                    message: 'パスキーを登録できませんでした。設定からもう一度試せます',
                })
            }
        }

        const timer = setTimeout(async () => {
            const config = await loadAuthConfig()
            if (!isActive || !config.passkey || !(await takePasskeyOffer(userId))) return
            toast.show({
                id: 'passkey-offer',
                message: '指紋や顔でログインできます',
                duration: LIFETIME_MS,
                action: { label: 'パスキーを登録', onAction: () => void register() },
            })
        }, DELAY_MS)

        return () => {
            isActive = false
            clearTimeout(timer)
        }
    }, [enabled, userId, toast])

    return null
}
