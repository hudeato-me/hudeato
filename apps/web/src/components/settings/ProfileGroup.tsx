import { useRouter } from '@tanstack/react-router'
import { useRef, useState, type FormEvent } from 'react'
import { Button } from '~/components/ui/Button'
import { TextField } from '~/components/ui/TextField'
import { describeAuthError, NETWORK_MESSAGE } from '~/lib/auth/errors'
import { authClient } from '~/lib/auth-client'
import { haptic } from '~/lib/haptic'
import { SettingsGroup, SettingsRow } from './SettingsGroup'

const DONE_MS = 1600

export function ProfileGroup({ name, email }: { name: string; email: string }) {
    const router = useRouter()
    const [draft, setDraft] = useState(name)
    const [state, setState] = useState<'idle' | 'saving' | 'done'>('idle')
    const [error, setError] = useState('')
    const inputRef = useRef<HTMLInputElement>(null)
    const trimmed = draft.trim()
    const isChanged = trimmed !== name

    const save = async (event: FormEvent) => {
        event.preventDefault()
        if (state !== 'idle' || !isChanged) return
        if (!trimmed) {
            setError('名前を入力してください')
            inputRef.current?.focus()
            return
        }
        setState('saving')
        setError('')
        const result = await authClient.updateUser({ name: trimmed }).catch(() => null)
        if (!result || result.error) {
            haptic('error')
            setState('idle')
            setError(result ? describeAuthError(result.error, 'generic').message : NETWORK_MESSAGE)
            return
        }
        // ルートが持つセッションを読み直して、ほかの場所の表示も変える
        await router.invalidate()
        haptic('success')
        setDraft(trimmed)
        setState('done')
        setTimeout(() => setState('idle'), DONE_MS)
    }

    return (
        <SettingsGroup title="プロフィール">
            <form onSubmit={save} noValidate className="px-4 py-4 lg:px-5">
                <div className="flex items-end gap-2">
                    <TextField
                        ref={inputRef}
                        className="flex-1"
                        label="名前"
                        name="name"
                        autoComplete="name"
                        maxLength={50}
                        value={draft}
                        aria-invalid={error ? true : undefined}
                        aria-describedby="name-message"
                        onChange={(event) => {
                            setDraft(event.target.value)
                            setError('')
                        }}
                    />
                    <Button
                        type="submit"
                        variant="secondary"
                        className="h-12"
                        loading={state === 'saving'}
                        done={state === 'done'}
                        doneLabel="名前を保存しました"
                        disabled={state === 'idle' && !isChanged}
                    >
                        保存
                    </Button>
                </div>
                <p id="name-message" role="alert" className="px-1 pt-1 text-[13px] text-danger empty:pt-0">
                    {error}
                </p>
            </form>
            <SettingsRow label="メールアドレス" description={<span className="[overflow-wrap:anywhere]">{email}</span>} />
        </SettingsGroup>
    )
}
