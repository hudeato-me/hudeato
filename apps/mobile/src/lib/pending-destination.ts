// ログイン前に開こうとしていた画面（ディープリンクなど）を覚えておく。
// URL の文字列にして持ち回ると、値の中の & や ? で壊れるので、分解したまま持つ。

export type Destination = { pathname: string; params: Record<string, string> }

let pending: Destination | null = null

export function rememberDestination(
  pathname: string,
  params: Record<string, string | string[] | undefined>,
  segments: readonly string[],
) {
  // ホームは既定の行き先なので覚えない。ログイン画面自身も戻り先にしない
  if (pathname === '/' || pathname === '/login') return
  // [id] のようにパスに含まれる値は、クエリに重ねない
  const dynamicKeys = new Set(
    segments.flatMap((segment) => segment.match(/^\[(?:\.\.\.)?(.+)\]$/)?.[1] ?? []),
  )
  pending = {
    pathname,
    params: Object.fromEntries(
      Object.entries(params).filter(
        (entry): entry is [string, string] =>
          !dynamicKeys.has(entry[0]) && typeof entry[1] === 'string',
      ),
    ),
  }
}

export const pendingDestination = () => pending

export function forgetDestination() {
  pending = null
}
