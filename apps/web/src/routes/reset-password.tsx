import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { AuthShell } from '~/components/auth/AuthShell'
import { PasswordField } from '~/components/auth/PasswordField'
import { QueryProvider } from '~/components/QueryProvider'
import { Button, buttonClassName } from '~/components/ui/Button'
import { HapticOverlay } from '~/components/ui/haptic'
import { describeAuthError, NETWORK_MESSAGE } from '~/lib/auth/errors'
import { PASSWORD_MIN_LENGTH } from '~/lib/auth/validation'
import { authClient } from '~/lib/auth-client'
import { haptic } from '~/lib/haptic'
import { clearUserCache } from '~/lib/query-client'
import { useQueryClient } from '@tanstack/react-query'

interface ResetSearch {
  token?: string
  error?: string
}

export const Route = createFileRoute('/reset-password')({
  validateSearch: (search: Record<string, unknown>): ResetSearch => ({
    ...(typeof search.token === 'string' ? { token: search.token } : {}),
    ...(typeof search.error === 'string' ? { error: search.error } : {}),
  }),
  head: () => ({
    meta: [
      { title: 'パスワードの再設定 | hudeato' },
      // リンクに含まれる鍵を、ほかのサイトへ渡さない
      { name: 'referrer', content: 'no-referrer' },
    ],
  }),
  component: () => (
    <QueryProvider>
      <ResetPasswordPage />
    </QueryProvider>
  ),
})

function ResetPasswordPage() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const { token, error } = Route.useSearch()
  const [isExpired, setExpired] = useState(!token || !!error)
  const [message, setMessage] = useState('')
  const [isBusy, setBusy] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (window.matchMedia('(pointer: fine)').matches) inputRef.current?.focus()
  }, [])

  const fail = (text: string) => {
    haptic('error')
    setMessage(text)
    setBusy(false)
    inputRef.current?.select()
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (isBusy || !token) return
    const password = inputRef.current?.value ?? ''
    if (password.length < PASSWORD_MIN_LENGTH) {
      fail(`パスワードは${PASSWORD_MIN_LENGTH}文字以上にしてください`)
      return
    }
    setMessage('')
    setBusy(true)
    try {
      const result = await authClient.resetPassword({ newPassword: password, token })
      if (result.error) {
        if (result.error.code === 'INVALID_TOKEN') setExpired(true)
        else fail(describeAuthError(result.error, 'resetPassword').message)
        return
      }
      haptic('success')
      // 全端末のログインが切れるので、この端末の控えも消してからログインへ
      await authClient.signOut().catch(() => {})
      await clearUserCache(queryClient)
      await router.navigate({ to: '/login', search: { notice: 'password-reset' }, replace: true })
    } catch {
      fail(NETWORK_MESSAGE)
    }
  }

  return (
    <AuthShell>
      {isExpired ? (
        <div>
          <h1 className="text-xl font-medium lg:text-2xl">このリンクは使えません</h1>
          <p className="mt-3 text-phrase text-sm leading-relaxed text-ink-soft">
            期限が切れたか、すでに使われたリンクです。もう一度、再設定のメールを送ってください。
          </p>
          <Link to="/login" search={{ mode: 'reset' }} className={buttonClassName({ size: 'lg', block: true, className: 'mt-6' })}>
            もう一度メールを送る
            <HapticOverlay />
          </Link>
          <Link to="/login" className={buttonClassName({ variant: 'ghost', block: true, className: 'mt-2' })}>
            ログインに戻る
            <HapticOverlay />
          </Link>
        </div>
      ) : (
        <div>
          <h1 className="text-xl font-medium lg:text-2xl">新しいパスワード</h1>
          <p className="mt-1.5 text-phrase text-[13px] leading-relaxed text-ink-muted">
            設定すると、ほかの端末のログインは切れます。
          </p>
          <form noValidate onSubmit={handleSubmit} className="mt-5">
            <div className="relative">
              <PasswordField
                ref={inputRef}
                label="新しいパスワード"
                name="password"
                autoComplete="new-password"
                enterKeyHint="go"
                aria-invalid={message ? true : undefined}
                aria-describedby="reset-message"
                onInput={() => setMessage('')}
              />
              <span className="absolute right-1 top-0 text-[13px] text-ink-muted">
                {PASSWORD_MIN_LENGTH}文字以上
              </span>
            </div>
            <p id="reset-message" role="alert" className="my-1.5 flex min-h-11 items-center px-1 text-[13px] leading-snug text-danger">
              {message}
            </p>
            <Button type="submit" size="lg" block loading={isBusy} loadingLabel="設定しています" haptic="medium">
              このパスワードにする
            </Button>
          </form>
        </div>
      )}
    </AuthShell>
  )
}
