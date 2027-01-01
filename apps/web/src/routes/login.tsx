import { useQueryClient } from '@tanstack/react-query'
import { createFileRoute, redirect, useRouter } from '@tanstack/react-router'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { LuFingerprint } from 'react-icons/lu'
import { AuthPaper } from '~/components/auth/AuthPaper'
import { AuthShell } from '~/components/auth/AuthShell'
import { GoogleMark } from '~/components/auth/GoogleMark'
import { PasswordField } from '~/components/auth/PasswordField'
import { QueryProvider } from '~/components/QueryProvider'
import { Button } from '~/components/ui/Button'
import { TextField } from '~/components/ui/TextField'
import { useOnline } from '~/hooks/use-online'
import { loadAuthConfig } from '~/lib/auth/auth-config'
import { describeAuthError, NETWORK_MESSAGE, type AuthMessage } from '~/lib/auth/errors'
import { canAutofillPasskey, isPasskeySupported, requestPasskeyOffer } from '~/lib/auth/passkey'
import { checkCredentials, checkEmail, PASSWORD_MIN_LENGTH } from '~/lib/auth/validation'
import { authClient } from '~/lib/auth-client'
import { cn } from '~/lib/cn'
import { enterApp } from '~/lib/enter-app'
import { haptic } from '~/lib/haptic'
import { pathAfterLogin, toSafeRedirectPath } from '~/lib/login-redirect'
import { getSession } from '~/lib/session'

type Mode = 'signIn' | 'signUp' | 'reset'
type Method = 'password' | 'passkey' | 'google'

interface LoginSearch {
  redirect?: string
  /** 画面を開いたときの状態。省くとログイン */
  mode?: 'signup' | 'reset'
  /** 直前に済ませたことの知らせ */
  notice?: 'password-reset' | 'account-deleted'
  /** Google などから戻ったときの失敗 */
  error?: string
}

const NOTICES = {
  'password-reset': '新しいパスワードを設定しました。ログインしてください。',
  'account-deleted': 'アカウントと集めた言葉を削除しました。ご利用ありがとうございました。',
}

const COPY: Record<Mode, { title: string; lead: string; submit: string; busy: string }> = {
  signIn: {
    title: 'ログイン',
    lead: '集めた言葉のつづきから。',
    submit: 'ログイン',
    busy: 'ログインしています',
  },
  signUp: {
    title: 'アカウントを作る',
    lead: 'メールアドレスとパスワードだけで始められます。',
    submit: 'アカウントを作る',
    busy: '作っています',
  },
  reset: {
    title: 'パスワードの再設定',
    lead: '登録したメールアドレスに、再設定のリンクを送ります。',
    submit: '再設定のメールを送る',
    busy: '送っています',
  },
}

const socialErrorMessage = (error: string) =>
  error === 'account_not_linked'
    ? 'パスワードでログインしてから、設定で Google を連携してください'
    : 'Google でログインできませんでした。もう一度お試しください'

export const Route = createFileRoute('/login')({
  // ログイン済みならフォームを一瞬も見せないよう、クライアントで確かめてから描く
  ssr: false,
  validateSearch: (search: Record<string, unknown>): LoginSearch => {
    const redirect = toSafeRedirectPath(search.redirect)
    return {
      ...(redirect ? { redirect } : {}),
      ...(search.mode === 'signup' || search.mode === 'reset' ? { mode: search.mode } : {}),
      ...(search.notice === 'password-reset' || search.notice === 'account-deleted'
        ? { notice: search.notice }
        : {}),
      ...(typeof search.error === 'string' ? { error: search.error } : {}),
    }
  },
  beforeLoad: async ({ search }) => {
    const [session, authConfig] = await Promise.all([
      // 確かめられないときは、ログイン画面を出して操作できるようにする
      getSession().catch(() => null),
      loadAuthConfig(),
    ])
    if (session) throw redirect({ href: pathAfterLogin(search.redirect), replace: true })
    return { authConfig }
  },
  head: () => ({ meta: [{ title: 'ログイン | hudeato' }] }),
  pendingComponent: AuthPaper,
  component: () => (
    <QueryProvider>
      <LoginPage />
    </QueryProvider>
  ),
})

function LoginPage() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const search = Route.useSearch()
  const { authConfig } = Route.useRouteContext()
  const isOnline = useOnline()

  const [mode, setMode] = useState<Mode>(
    search.mode === 'signup' ? 'signUp' : search.mode === 'reset' && authConfig.passwordReset ? 'reset' : 'signIn',
  )
  const [problem, setProblem] = useState<AuthMessage | null>(
    search.error ? { message: socialErrorMessage(search.error), fields: [] } : null,
  )
  const [busy, setBusy] = useState<Method | null>(null)
  const [isSent, setSent] = useState(false)
  const emailRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)
  const asideRef = useRef<HTMLElement>(null)
  const sheetRef = useRef<HTMLDivElement>(null)
  const isEnteringRef = useRef(false)
  const sentHeadingRef = useRef<HTMLHeadingElement>(null)

  const enter = async (isNewAccount = false) => {
    if (isEnteringRef.current) return
    isEnteringRef.current = true
    haptic('success')
    const isDesktop = window.matchMedia('(min-width: 1024px)').matches
    // ログイン前に開いていたページへ戻す。登録したばかりなら案内へ（言葉を持ち込む入口は除く）
    const destination = pathAfterLogin(search.redirect)
    const path = isNewAccount && !destination.startsWith('/capture') ? '/onboarding' : destination
    await enterApp(
      () => router.history.push(path),
      isDesktop ? asideRef.current : sheetRef.current,
      queryClient,
    )
  }
  const enterRef = useRef(enter)
  enterRef.current = enter

  // 打っている間に、行き先の画面のコードを読んで実行しておく。送ったあとに重い処理が重ならない
  useEffect(() => {
    const { pathname } = new URL(pathAfterLogin(search.redirect), window.location.origin)
    const load = () => {
      for (const route of router.getMatchedRoutes(pathname).matchedRoutes) {
        // 先読みに失敗しても、移るときにもう一度読む
        void router.loadRouteChunk(route)?.catch(() => {})
      }
    }
    if (!('requestIdleCallback' in window)) {
      const timer = setTimeout(load, 200)
      return () => clearTimeout(timer)
    }
    const idle = requestIdleCallback(load)
    return () => cancelIdleCallback(idle)
  }, [router, search.redirect])

  // 打ち始めの手間を省く。指の端末ではキーボードが画面を覆うので当てない
  useEffect(() => {
    if (window.matchMedia('(pointer: fine)').matches) emailRef.current?.focus()
  }, [])

  // 外部の画面から「戻る」で帰ってきたとき、押せないままにしない
  useEffect(() => {
    const restore = () => setBusy(null)
    window.addEventListener('pageshow', restore)
    return () => window.removeEventListener('pageshow', restore)
  }, [])

  // メールアドレス欄の自動入力の候補に、パスキーも並べる
  const isMountedRef = useRef(false)
  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
    }
  }, [])
  const offersPasskeyAutofill = authConfig.passkey && mode === 'signIn'
  useEffect(() => {
    if (!offersPasskeyAutofill) return
    void canAutofillPasskey().then(async (isAvailable) => {
      if (!isAvailable || !isMountedRef.current) return
      // 別の操作で打ち切られた場合は data が無い。何も知らせない
      const result = await authClient.signIn.passkey({ autoFill: true }).catch(() => null)
      if (result?.data && isMountedRef.current) void enterRef.current()
    })
  }, [offersPasskeyAutofill])

  useEffect(() => {
    if (isSent) sentHeadingRef.current?.focus()
  }, [isSent])

  const switchMode = (next: Mode) => {
    haptic('light')
    setMode(next)
    setProblem(null)
    setSent(false)
  }

  const showProblem = (next: AuthMessage) => {
    haptic('error')
    setProblem(next)
    setBusy(null)
    // 直す欄へ移る。パスワードは選んだ状態にして、そのまま打ち直せるようにする
    if (next.fields[0] === 'email' && next.fields.length === 1) emailRef.current?.focus()
    else if (next.fields.includes('password')) passwordRef.current?.select()
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    // 自動入力は onChange を経ずに値が入ることがあるため、送るときに欄から読む
    const email = emailRef.current?.value.trim() ?? ''
    const password = passwordRef.current?.value ?? ''
    const invalid = mode === 'reset' ? checkEmail(email) : checkCredentials(email, password, mode)
    if (invalid) {
      showProblem(invalid)
      return
    }
    setProblem(null)
    setBusy('password')

    try {
      if (mode === 'reset') {
        const result = await authClient.requestPasswordReset({
          email,
          redirectTo: `${window.location.origin}/reset-password`,
        })
        if (result.error) {
          showProblem(describeAuthError(result.error, 'requestReset'))
          return
        }
        setBusy(null)
        setSent(true)
        return
      }
      const result =
        mode === 'signUp'
          ? await authClient.signUp.email({ email, password, name: email.split('@')[0] })
          : await authClient.signIn.email({ email, password })
      if (result.error) {
        showProblem(describeAuthError(result.error, mode))
        return
      }
      requestPasskeyOffer()
      await enter(mode === 'signUp')
    } catch {
      showProblem({ message: NETWORK_MESSAGE, fields: [] })
    }
  }

  const signInWithPasskey = async () => {
    if (busy) return
    setProblem(null)
    setBusy('passkey')
    const result = await authClient.signIn.passkey().catch(() => null)
    if (result?.data) await enter()
    else showProblem(describeAuthError(result?.error, 'passkey'))
  }

  const signInWithGoogle = async () => {
    if (busy) return
    setProblem(null)
    setBusy('google')
    const origin = window.location.origin
    const result = await authClient.signIn
      .social({
        provider: 'google',
        callbackURL: `${origin}${pathAfterLogin(search.redirect)}`,
        errorCallbackURL: `${origin}/login`,
      })
      .catch(() => null)
    if (!result || result.error) showProblem(describeAuthError(result?.error, 'signIn'))
  }

  const copy = COPY[mode]
  const showsPasskey = authConfig.passkey && isPasskeySupported()
  const hasOtherMethods = showsPasskey || authConfig.google
  const message = isOnline ? problem?.message : 'オフラインです。つながってからお試しください'
  const invalid = (field: 'email' | 'password') => problem?.fields.includes(field) || undefined

  return (
    <AuthShell asideRef={asideRef} sheetRef={sheetRef}>
      {search.notice && !problem && mode === 'signIn' && (
        <p role="status" className="mb-5 rounded-control bg-success-soft px-4 py-3 text-phrase text-[13px] leading-relaxed text-success">
          {NOTICES[search.notice]}
        </p>
      )}

      {isSent && (
        <div>
          <h1 ref={sentHeadingRef} tabIndex={-1} className="text-xl font-medium outline-none lg:text-2xl">
            メールを確かめてください
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-ink-soft">
            <span className="[overflow-wrap:anywhere]">{emailRef.current?.value}</span>
            の登録があれば、再設定のリンクを送りました。リンクは1時間使えます。
          </p>
          <p className="mt-2 text-[13px] leading-relaxed text-ink-muted">
            届かないときは、迷惑メールのフォルダもご確認ください。
          </p>
          <Button size="lg" block className="mt-6" onClick={() => switchMode('signIn')}>
            ログインに戻る
          </Button>
          <Button variant="ghost" block className="mt-2" onClick={() => setSent(false)}>
            アドレスを直して送り直す
          </Button>
        </div>
      )}

      {/* 送ったあとも欄を残し、打った内容を失わない */}
      <div className={cn(isSent && 'hidden')}>
        <h1 className="text-xl font-medium lg:text-2xl">{copy.title}</h1>
        <p className="mt-1.5 min-h-5 text-phrase text-[13px] text-ink-muted">{copy.lead}</p>

        <form noValidate onSubmit={handleSubmit} className="mt-5">
          <TextField
            ref={emailRef}
            label="メールアドレス"
            name="email"
            type="email"
            inputMode="email"
            // webauthn は最後に置くと、候補にパスキーが並ぶ
            autoComplete={offersPasskeyAutofill ? 'username webauthn' : 'username'}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder="you@example.com"
            enterKeyHint={mode === 'reset' ? 'send' : 'next'}
            aria-invalid={invalid('email')}
            aria-describedby="auth-message"
            onInput={() => setProblem(null)}
          />

          <div className={cn('relative mt-4', mode === 'reset' && 'hidden')}>
            <PasswordField
              ref={passwordRef}
              label="パスワード"
              name="password"
              autoComplete={mode === 'signUp' ? 'new-password' : 'current-password'}
              enterKeyHint="go"
              aria-invalid={invalid('password')}
              aria-describedby="auth-message"
              onInput={() => setProblem(null)}
            />
            {mode === 'signIn' && authConfig.passwordReset && (
              <button
                type="button"
                onClick={() => switchMode('reset')}
                className="absolute -top-2 right-0 h-9 rounded-md px-1 text-[13px] text-ink-muted underline-offset-4 before:absolute before:inset-x-0 before:-inset-y-1 hover:text-ink hover:underline"
              >
                パスワードを忘れた
              </button>
            )}
            {mode === 'signUp' && (
              <span className="absolute right-1 top-0 text-[13px] text-ink-muted">
                {PASSWORD_MIN_LENGTH}文字以上
              </span>
            )}
          </div>

          {/* 場所を先に取り、失敗の知らせでボタンが動かないようにする */}
          <p
            id="auth-message"
            role="alert"
            className="my-1.5 flex min-h-11 items-center px-1 text-[13px] leading-snug text-danger"
          >
            {message}
          </p>

          <Button
            type="submit"
            size="lg"
            block
            loading={busy === 'password'}
            loadingLabel={copy.busy}
            haptic="medium"
          >
            {copy.submit}
          </Button>
        </form>

        {mode !== 'reset' && hasOtherMethods && (
          // 登録ではパスキーを使えないが、高さは変えずに入力欄を動かさない
          <div className="relative">
            <div className={cn(mode === 'signUp' && !authConfig.google && 'invisible')}>
              <div className="my-4 flex items-center gap-3 text-xs text-ink-muted">
                <span className="h-px flex-1 bg-line" />
                または
                <span className="h-px flex-1 bg-line" />
              </div>
              <div className="flex min-h-11 gap-2">
                {showsPasskey && (
                  <Button
                    variant="secondary"
                    block
                    className={cn('px-3', mode === 'signUp' && 'hidden')}
                    icon={<LuFingerprint aria-hidden className="text-lg" />}
                    loading={busy === 'passkey'}
                    onClick={() => void signInWithPasskey()}
                  >
                    パスキー
                  </Button>
                )}
                {authConfig.google && (
                  <Button
                    variant="secondary"
                    block
                    className="px-3"
                    icon={<GoogleMark />}
                    loading={busy === 'google'}
                    onClick={() => void signInWithGoogle()}
                  >
                    Google で続ける
                  </Button>
                )}
                {!authConfig.google && mode === 'signUp' && <span className="h-11" />}
              </div>
            </div>
            {mode === 'signUp' && !authConfig.google && (
              <p className="absolute inset-0 flex items-center justify-center px-4 text-center text-phrase text-[13px] leading-relaxed text-ink-muted">
                登録したあとは、指紋や顔でログインできるパスキーも使えます。
              </p>
            )}
          </div>
        )}

        <p className="mt-4 flex flex-wrap items-center justify-center gap-x-1 text-[13px] text-ink-muted">
          {mode === 'signIn' && <span>はじめての方は</span>}
          {mode === 'signUp' && <span>お持ちの方は</span>}
          <button
            type="button"
            onClick={() => switchMode(mode === 'signIn' ? 'signUp' : 'signIn')}
            className="h-11 rounded-md px-1.5 text-ink underline underline-offset-4 hover:text-accent"
          >
            {mode === 'signIn' ? 'アカウントを作る' : mode === 'signUp' ? 'ログインする' : 'ログインに戻る'}
          </button>
        </p>
      </div>
    </AuthShell>
  )
}
