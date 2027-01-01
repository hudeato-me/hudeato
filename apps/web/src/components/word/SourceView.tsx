import { parseSource } from '~/lib/words/source'

/** 出典。引用の一文・ページ名（開ける）・ドメインだけを見せ、URL の全文は出さない */
export function SourceView({ value }: { value: string }) {
  const { lines, links } = parseSource(value)
  return (
    <span className="block space-y-0.5 break-words">
      {lines.map((line, index) => (
        <span key={index} className="block">
          {line}
        </span>
      ))}
      {links.map(({ href, domain, title }, index) => (
        <span key={`${index}:${href}`} className="block">
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="relative text-accent underline decoration-accent/40 underline-offset-2 before:absolute before:inset-x-0 before:-inset-y-2 hover:decoration-accent"
          >
            {title ?? domain}
          </a>
          {title && <span className="block text-xs text-ink-muted">{domain}</span>}
        </span>
      ))}
    </span>
  )
}
