/** 言葉を持ったまま集める画面へ。ログインしていなければ、ログインのあとで移る */
export function captureHref(word: string, signedIn: boolean) {
  const capture = `/capture?text=${encodeURIComponent(word)}`
  return signedIn ? capture : `/login?redirect=${encodeURIComponent(capture)}`
}
