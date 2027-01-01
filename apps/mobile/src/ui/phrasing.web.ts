// 日本語を文節の途中で折らずに組む（web）。
// 文節の間に <wbr> を置くだけなので、コピーや読み上げの文字列は変わらない。
import { splitPhrases, textWidth } from '@hudeato/shared/phrases'
import { createElement, type ReactNode } from 'react'
import type { TextStyle } from 'react-native'
import type { Phrasing } from './phrasing'

// 幅は字数からの見積もりなので、ひと行に留めるのは余裕があるまとまりだけにする
const WHOLE_CLAUSE_MARGIN = 0.9

export function phrasing(text: string, maxWidth?: number): Phrasing {
  const clauses = splitPhrases(text)
  const characters = Array.from(text)
  const breaks = new Set<number>()
  // ひと行に留めるまとまりの中には、折る場所を置かない
  let index = 0
  for (const clause of clauses) {
    const isWhole =
      !!maxWidth && !clause.join('').includes('\n') && textWidth(clause.join('')) <= maxWidth * WHOLE_CLAUSE_MARGIN
    clause.forEach((phrase, position) => {
      index += Array.from(phrase).length
      if (!isWhole || position === clause.length - 1) breaks.add(index)
    })
  }
  breaks.delete(characters.length)

  return (from = 0, to = characters.length) => {
    const nodes: ReactNode[] = []
    let start = from
    for (let end = from + 1; end <= to; end += 1) {
      if (end < to && !breaks.has(end)) continue
      nodes.push(characters.slice(start, end).join(''))
      if (breaks.has(end)) nodes.push(createElement('wbr', { key: end }))
      start = end
    }
    return nodes
  }
}

export const phraseStyle = {
  wordBreak: 'keep-all',
  overflowWrap: 'anywhere',
} as unknown as TextStyle

export const spokenLabel: (text: string) => string | undefined = () => undefined
