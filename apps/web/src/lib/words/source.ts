// 出典の欄は自由な文章。集めたときの「一文」・ページ名・URL の並びを読み取り、
// URL の全文を出さずに見せられる形にする

export interface SourceLink {
  href: string
  domain: string
  /** ページ名。URL の直前の行 */
  title: string | null
}

export interface SourceParts {
  /** 引用とメモ。書いた順 */
  lines: string[]
  links: SourceLink[]
}

const URL_PATTERN = /https?:\/\/[^\s「」（）<>"]+/g

const domainOf = (href: string) => {
  try {
    return new URL(href).hostname.replace(/^www\./, '')
  } catch {
    return null
  }
}

const isQuote = (line: string) => line.startsWith('「') && line.endsWith('」')

export function parseSource(source: string): SourceParts {
  const lines: string[] = []
  const links: SourceLink[] = []
  for (const raw of source.split('\n')) {
    const found = (raw.match(URL_PATTERN) ?? []).flatMap((href) => {
      const domain = domainOf(href)
      return domain ? [{ href, domain }] : []
    })
    const rest = found.reduce((text, { href }) => text.replace(href, ''), raw).trim()
    if (found.length === 0) {
      if (rest) lines.push(rest)
      continue
    }
    // 同じ行に書いた文はページ名。URL だけの行なら、直前の行（引用でなければ）がページ名
    const previous = lines[lines.length - 1]
    const title = rest || (previous && !isQuote(previous) ? lines.pop()! : null)
    found.forEach((link, index) => links.push({ ...link, title: index === 0 ? title : null }))
  }
  return { lines, links }
}

/** 1行で示すときの名前 */
export function summarizeSource(source: string): string {
  const { lines, links } = parseSource(source)
  return lines[0] ?? links[0]?.title ?? links[0]?.domain ?? ''
}
