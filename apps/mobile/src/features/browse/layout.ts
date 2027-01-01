// 紙の上の言葉の置き方。同じ言葉はいつも同じ場所と大きさになる。
export const WORDS_PER_PAGE = 7

const hashOf = (value: string) => {
  let hash = 0x811c9dc5
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash
}

const ALIGNS = ['flex-start', 'flex-end', 'center'] as const

export type Placement = {
  align: (typeof ALIGNS)[number]
  /** 端からの寄せ（幅に対する %） */
  inset: number
  size: number
}

export function placeWord(id: string, text: string, row: number): Placement {
  const hash = hashOf(id)
  const length = [...text].length
  // 長い言葉は小さく、短い言葉は大きめに。揺らぎは言葉ごと
  const base = length > 16 ? 18 : length > 9 ? 22 : 27
  return {
    // 行ごとに左右を振り分けて、どのページも片寄らないようにする
    align: ALIGNS[(row + (hash & 1)) % ALIGNS.length]!,
    inset: (hash >>> 3) % 12,
    size: base + ((hash >>> 8) % 3) * 3,
  }
}

export const toPages = <T>(items: T[]) =>
  Array.from({ length: Math.ceil(items.length / WORDS_PER_PAGE) }, (_, page) =>
    items.slice(page * WORDS_PER_PAGE, (page + 1) * WORDS_PER_PAGE),
  )
