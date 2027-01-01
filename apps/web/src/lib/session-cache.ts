// ログイン状態を画面の遷移のたびに取り直さないための覚え書き。
// ログイン中の結果だけを覚え、サインイン・サインアウトで必ず捨てる

export interface SessionCacheOptions<T> {
  fetch: () => Promise<T | null>
  /** 同じ人の同じログインかを見分ける値 */
  identify: (session: T) => string
  /** 覚えた結果が、確かめ直しで変わったとき（失効・別の人） */
  onChange: (next: T | null) => void
  /** これより古くなったら、画面は待たせずに裏で確かめ直す */
  staleAfterMs: number
  now?: () => number
}

export function createSessionCache<T>({
  fetch,
  identify,
  onChange,
  staleAfterMs,
  now = Date.now,
}: SessionCacheOptions<T>) {
  let cached: { session: T; checkedAt: number } | null = null
  // 捨てるたびに進める。確認の途中で捨てたら、その結果は覚えない
  let generation = 0
  let pending: { generation: number; promise: Promise<T | null> } | null = null

  // 同時の確認は1回の通信にまとめる
  const check = () => {
    if (pending?.generation === generation) return pending.promise
    const startedAt = generation
    const promise = fetch().finally(() => {
      if (pending?.promise === promise) pending = null
    })
    pending = { generation: startedAt, promise }
    return promise
  }

  const store = (session: T | null, startedAt: number) => {
    if (startedAt !== generation) return
    cached = session ? { session, checkedAt: now() } : null
  }

  const revalidate = async () => {
    const before = cached
    if (!before) return
    const startedAt = generation
    // 確認できないときは、覚えている内容のまま使う
    const next = await check().catch(() => undefined)
    if (next === undefined || startedAt !== generation) return
    store(next, startedAt)
    if (!next || identify(next) !== identify(before.session)) onChange(next)
  }

  return {
    /** 覚えていればすぐ返す。無ければ確かめる（失敗は投げる） */
    async get(): Promise<T | null> {
      if (cached) {
        if (now() - cached.checkedAt >= staleAfterMs) void revalidate()
        return cached.session
      }
      const startedAt = generation
      const session = await check()
      store(session, startedAt)
      return session
    },
    revalidate,
    invalidate() {
      generation++
      cached = null
    },
  }
}
