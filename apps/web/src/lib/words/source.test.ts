import { describe, expect, it } from 'vitest'
import { buildSource } from '~/lib/capture/draft'
import { parseSource, summarizeSource } from './source'

describe('parseSource', () => {
  it('集めたときの並びを、引用・ページ名・ドメインに分ける', () => {
    const source = buildSource({
      context: 'Children are often more resilient than we think.',
      title: 'The Science of Bouncing Back',
      url: 'https://www.example.com/articles/resilience?ref=1',
    })
    expect(parseSource(source)).toEqual({
      lines: ['「Children are often more resilient than we think.」'],
      links: [
        {
          href: 'https://www.example.com/articles/resilience?ref=1',
          domain: 'example.com',
          title: 'The Science of Bouncing Back',
        },
      ],
    })
  })

  it('ページ名が無ければドメインだけにする', () => {
    const parts = parseSource('「一文」\nhttps://example.com/a')
    expect(parts.lines).toEqual(['「一文」'])
    expect(parts.links).toMatchObject([{ domain: 'example.com', title: null }])
  })

  it('手で書いた文に混じる URL も、全文は残さない', () => {
    const parts = parseSource('友だちに教わった https://example.com/x')
    expect(parts.lines).toEqual([])
    expect(parts.links).toMatchObject([{ title: '友だちに教わった', domain: 'example.com' }])
  })

  it('URL の無い出典はそのまま', () => {
    expect(parseSource('『雪国』\n冒頭の一文')).toEqual({ lines: ['『雪国』', '冒頭の一文'], links: [] })
  })

  it('1行の名前は、引用・ページ名・ドメインの順に選ぶ', () => {
    expect(summarizeSource('ページ名\nhttps://example.com/a')).toBe('ページ名')
    expect(summarizeSource('https://example.com/a')).toBe('example.com')
  })
})
