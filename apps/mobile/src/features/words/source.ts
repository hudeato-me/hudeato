// 出典は「出会った一文」・ページ名・URL の順に改行で入っている（手で書いた文はそのまま）。
export type Source = {
  text: string
  page: string | null
  url: string | null
  domain: string | null
}

const URL_LINE = /^https?:\/\/\S+$/

export function parseSource(value: string): Source {
  const lines = value.split('\n').map((line) => line.trim())
  const url = lines.findLast((line) => URL_LINE.test(line)) ?? null
  const body = lines.filter((line) => line && line !== url).join('\n')
  // かぎ括弧の一文の後ろに続く行は、ページ名
  const quoted = /^(「[\s\S]*」)\n([^\n]+)$/.exec(body)
  const isPageOnly = !!url && !body.includes('\n') && !body.startsWith('「')
  return {
    text: quoted ? quoted[1]! : isPageOnly ? '' : body,
    page: quoted ? quoted[2]! : isPageOnly ? body || null : null,
    url,
    domain: url ? url.replace(/^https?:\/\/(www\.)?/, '').split(/[/?#]/)[0]! : null,
  }
}
