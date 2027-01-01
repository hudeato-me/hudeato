// 日本語を文節の途中で折らずに組む（iOS・Android）。
// 折り方を指定できないので、文節の中には見えない結合子を挟む。
import { composeLines, glueCharacters } from '@hudeato/shared/phrases'
import type { ReactNode } from 'react'
import type { TextStyle } from 'react-native'

/** from 字目から to 字目の手前までを組んで返す */
export type Phrasing = (from?: number, to?: number) => ReactNode

/**
 * maxWidth（字の大きさを 1 とした幅）を渡すと、句読点の切れ目で先に改行する。
 * そのときは字の番号がずれるので、一部だけを取り出さない
 */
export function phrasing(text: string, maxWidth?: number): Phrasing {
  const characters = glueCharacters(maxWidth ? composeLines(text, maxWidth) : text)
  return (from = 0, to) => characters.slice(from, to).join('')
}

export const phraseStyle: TextStyle | null = null

/** 挟んだ結合子や改行を読み上げさせない */
export const spokenLabel = (text: string): string | undefined => text
