import { useQueryClient } from '@tanstack/react-query'
import { useRouteContext, useRouter } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { PasswordField } from '~/components/auth/PasswordField'
import { Button } from '~/components/ui/Button'
import { Dialog } from '~/components/ui/Dialog'
import { useBillingMe } from '~/hooks/use-billing'
import { describeAuthError, NETWORK_MESSAGE } from '~/lib/auth/errors'
import { authClient } from '~/lib/auth-client'
import { haptic } from '~/lib/haptic'
import { clearUserCache } from '~/lib/query-client'
import { discardStudyOutbox } from '~/lib/study/client-outbox'
import { SettingsGroup, SettingsRow } from './SettingsGroup'

export function DeleteAccountGroup({ hasPassword }: { hasPassword: boolean }) {
    const [isOpen, setOpen] = useState(false)
    // 開くたびに中身を作り直して、打ったパスワードを残さない
    const [openedCount, setOpenedCount] = useState(0)

    return (
        <SettingsGroup title="アカウントの削除">
            <SettingsRow label="アカウントを削除" description="集めた言葉もすべて消えます。">
                <Button
                    variant="ghost"
                    size="sm"
                    className="text-danger"
                    onClick={() => {
                        setOpenedCount((count) => count + 1)
                        setOpen(true)
                    }}
                >
                    削除へ
                </Button>
            </SettingsRow>
            <DeleteDialog
                key={openedCount}
                open={isOpen}
                hasPassword={hasPassword}
                onClose={() => setOpen(false)}
            />
        </SettingsGroup>
    )
}

function DeleteDialog({
    open,
    hasPassword,
    onClose,
}: {
    open: boolean
    hasPassword: boolean
    onClose: () => void
}) {
    const router = useRouter()
    const queryClient = useQueryClient()
    const userId = useRouteContext({ from: '/_content', select: ({ session }) => session.user.id })
    const billing = useBillingMe().data
    const [password, setPassword] = useState('')
    const [isConfirmed, setConfirmed] = useState(false)
    const [isBusy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const isReady = hasPassword ? password.length > 0 : isConfirmed
    const isPaid = billing?.billingEnabled && billing.plan === 'pro'

    const remove = async (event: FormEvent) => {
        event.preventDefault()
        if (isBusy || !isReady) return
        setBusy(true)
        setError('')
        const result = await authClient.deleteUser(hasPassword ? { password } : {}).catch(() => null)
        if (!result || result.error) {
            haptic('error')
            setBusy(false)
            setError(result ? describeAuthError(result.error, 'deleteAccount').message : NETWORK_MESSAGE)
            return
        }
        discardStudyOutbox(userId)
        // 先に画面を離れる。表示中にキャッシュを消すと、取り直しが 401 になる
        await router.navigate({ to: '/login', search: { notice: 'account-deleted' }, replace: true })
        await clearUserCache(queryClient)
    }

    return (
        <Dialog
            open={open}
            onClose={onClose}
            title="アカウントを削除しますか"
            dismissible={!isBusy}
            footer={
                <>
                    <Button variant="secondary" onClick={onClose} disabled={isBusy} data-autofocus>
                        やめる
                    </Button>
                    <Button
                        type="submit"
                        form="delete-account"
                        variant="danger"
                        haptic="heavy"
                        loading={isBusy}
                        loadingLabel="削除しています"
                        disabled={!isReady}
                    >
                        完全に削除する
                    </Button>
                </>
            }
        >
            <form id="delete-account" onSubmit={remove} className="text-sm leading-relaxed">
                <p>次のものがすべて消えます。元に戻せません。</p>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-ink-soft">
                    <li>
                        {billing
                            ? `集めた言葉 ${billing.usage.words} 件と、セット ${billing.usage.sets} 個`
                            : '集めた言葉とセット'}
                    </li>
                    <li>言葉に添えた写真と場所</li>
                    <li>クイズや単語帳の学習の記録</li>
                    <li>パスキーと、ほかの端末のログイン</li>
                </ul>
                {isPaid && (
                    <p className="mt-3 rounded-control bg-danger-soft px-3 py-2 text-danger">
                        Pro の契約も、すぐに解約されます。
                    </p>
                )}
                {hasPassword ? (
                    <PasswordField
                        className="mt-4"
                        label="確認のため、パスワードを入力してください"
                        name="password"
                        autoComplete="current-password"
                        value={password}
                        aria-invalid={error ? true : undefined}
                        aria-describedby="delete-message"
                        onChange={(event) => {
                            setPassword(event.target.value)
                            setError('')
                        }}
                    />
                ) : (
                    <label className="mt-3 flex min-h-11 items-center gap-3">
                        <input
                            type="checkbox"
                            checked={isConfirmed}
                            onChange={(event) => setConfirmed(event.target.checked)}
                            className="size-5 accent-danger"
                        />
                        元に戻せないことを確認しました
                    </label>
                )}
                <p id="delete-message" role="alert" className="mt-1 min-h-5 px-1 text-[13px] text-danger">
                    {error}
                </p>
            </form>
        </Dialog>
    )
}
