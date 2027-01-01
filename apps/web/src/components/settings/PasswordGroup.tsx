import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { PasswordField } from '~/components/auth/PasswordField'
import { Button } from '~/components/ui/Button'
import { useToast } from '~/components/ui/toast'
import { accountKeys } from '~/hooks/use-account'
import { authConfigKey, fetchAuthConfig } from '~/lib/auth/auth-config'
import { describeAuthError, NETWORK_MESSAGE } from '~/lib/auth/errors'
import { PASSWORD_MIN_LENGTH } from '~/lib/auth/validation'
import { authClient } from '~/lib/auth-client'
import { haptic } from '~/lib/haptic'
import { SettingsGroup, SettingsRow } from './SettingsGroup'

/** パスワードの変更。持っていなければ（Google だけの人）、メールで設定する */
export function PasswordGroup({ email, hasPassword }: { email: string; hasPassword: boolean }) {
    return (
        <SettingsGroup title="パスワード">
            {hasPassword ? <ChangePassword email={email} /> : <SetByEmail email={email} />}
        </SettingsGroup>
    )
}

function ChangePassword({ email }: { email: string }) {
    const toast = useToast()
    const queryClient = useQueryClient()
    const [isOpen, setOpen] = useState(false)
    const [isBusy, setBusy] = useState(false)
    const [problem, setProblem] = useState<{ message: string; field: 'current' | 'next' } | null>(null)
    const currentRef = useRef<HTMLInputElement>(null)
    const nextRef = useRef<HTMLInputElement>(null)
    const openButtonRef = useRef<HTMLButtonElement>(null)
    const wasOpenRef = useRef(false)

    useEffect(() => {
        if (isOpen) currentRef.current?.focus()
        else if (wasOpenRef.current) openButtonRef.current?.focus()
        wasOpenRef.current = isOpen
    }, [isOpen])

    const close = () => {
        setOpen(false)
        setProblem(null)
    }

    const fail = (message: string, field: 'current' | 'next') => {
        haptic('error')
        setBusy(false)
        setProblem({ message, field })
        ;(field === 'current' ? currentRef : nextRef).current?.select()
    }

    const submit = async (event: FormEvent) => {
        event.preventDefault()
        if (isBusy) return
        const currentPassword = currentRef.current?.value ?? ''
        const newPassword = nextRef.current?.value ?? ''
        if (!currentPassword) return fail('今のパスワードを入力してください', 'current')
        if (newPassword.length < PASSWORD_MIN_LENGTH) {
            return fail(`新しいパスワードは${PASSWORD_MIN_LENGTH}文字以上にしてください`, 'next')
        }
        setBusy(true)
        setProblem(null)
        const result = await authClient
            .changePassword({ currentPassword, newPassword, revokeOtherSessions: true })
            .catch(() => null)
        if (!result) return fail(NETWORK_MESSAGE, 'current')
        if (result.error) {
            const { message, fields } = describeAuthError(result.error, 'changePassword')
            return fail(message, result.error.code === 'INVALID_PASSWORD' || !fields.length ? 'current' : 'next')
        }
        haptic('success')
        setBusy(false)
        setOpen(false)
        toast.show({ tone: 'success', message: 'パスワードを変えました' })
        void queryClient.invalidateQueries({ queryKey: accountKeys.sessions })
    }

    if (!isOpen) {
        return (
            <SettingsRow label="パスワード" description="設定ずみ">
                <Button ref={openButtonRef} variant="secondary" size="sm" onClick={() => setOpen(true)}>
                    変える
                </Button>
            </SettingsRow>
        )
    }

    return (
        <form
            onSubmit={submit}
            noValidate
            onKeyDown={(event) => event.key === 'Escape' && !isBusy && close()}
            className="space-y-3 px-4 py-4 lg:px-5"
        >
            {/* パスワードマネージャーが、どのアカウントの更新かを分かるようにする */}
            <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />
            <PasswordField
                ref={currentRef}
                label="今のパスワード"
                name="current-password"
                autoComplete="current-password"
                aria-invalid={problem?.field === 'current' || undefined}
                aria-describedby="password-message"
                onInput={() => setProblem(null)}
            />
            <PasswordField
                ref={nextRef}
                label={`新しいパスワード（${PASSWORD_MIN_LENGTH}文字以上）`}
                name="new-password"
                autoComplete="new-password"
                aria-invalid={problem?.field === 'next' || undefined}
                aria-describedby="password-message"
                onInput={() => setProblem(null)}
            />
            <p id="password-message" role="alert" className="min-h-5 px-1 text-[13px] text-danger">
                {problem?.message}
            </p>
            <p className="px-1 text-[13px] text-ink-muted">ほかの端末のログインは切れます。</p>
            <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={close} disabled={isBusy}>
                    やめる
                </Button>
                <Button type="submit" loading={isBusy} loadingLabel="変えています">
                    パスワードを変える
                </Button>
            </div>
        </form>
    )
}

function SetByEmail({ email }: { email: string }) {
    const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle')
    const [error, setError] = useState('')
    const config = useQuery({ queryKey: authConfigKey, queryFn: () => fetchAuthConfig() }).data

    const send = async () => {
        setState('sending')
        setError('')
        const result = await authClient
            .requestPasswordReset({ email, redirectTo: `${window.location.origin}/reset-password` })
            .catch(() => null)
        if (!result || result.error) {
            haptic('error')
            setState('idle')
            setError(result ? describeAuthError(result.error, 'requestReset').message : NETWORK_MESSAGE)
            return
        }
        haptic('success')
        setState('sent')
    }

    return (
        <>
            <SettingsRow
                label="パスワードは未設定です"
                description={
                    state === 'sent'
                        ? '設定用のメールを送りました。メールのリンクから設定してください。'
                        : config?.passwordReset
                          ? '設定すると、メールアドレスでもログインできます。'
                          : 'Google でログインしています。'
                }
            >
                {config?.passwordReset && state !== 'sent' && (
                    <Button variant="secondary" size="sm" loading={state === 'sending'} onClick={() => void send()}>
                        メールで設定
                    </Button>
                )}
            </SettingsRow>
            {error && (
                <p role="alert" className="px-4 py-3 text-[13px] text-danger lg:px-5">
                    {error}
                </p>
            )}
        </>
    )
}
