// まだ書いていない字を、DOM を分けずに隠す（CSS Custom Highlight API）。
// 書くための要素を足さないので、折り返し・字詰めは書き終えた姿と変わらない。
// 使えないブラウザでは何もせず、届いた文字がそのまま見える。

const UNWRITTEN = 'ink-unwritten'
/** 書いた直後の、まだ乾いていない字 */
const WET = 'ink-wet'

const isSupported = () =>
  typeof CSS !== 'undefined' && 'highlights' in CSS && typeof Highlight !== 'undefined'

const highlightFor = (name: string) => {
  let highlight = CSS.highlights.get(name)
  if (!highlight) {
    highlight = new Highlight()
    CSS.highlights.set(name, highlight)
  }
  return highlight
}

/** root の中の文字を先頭から数え、offset 番目の位置にある文字ノードと、その中の位置 */
export function locate(root: Node, offset: number): [Node, number] {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  let rest = offset
  let node = walker.nextNode()
  while (node) {
    const length = node.textContent?.length ?? 0
    const next = walker.nextNode()
    if (rest <= length || !next) return [node, Math.min(rest, length)]
    rest -= length
    node = next
  }
  return [root, 0]
}

export interface InkRanges {
  /**
   * root の written（UTF-16 の位置）より後を隠す。
   * wetFrom から written までは薄く見せる
   */
  apply: (root: Node, written: number, wetFrom: number) => void
  /** 書いた直後の薄さをやめる */
  dry: () => void
  clear: () => void
}

export function createInkRanges(): InkRanges {
  let unwritten: Range | null = null
  let wet: Range | null = null

  const remove = (name: string, range: Range | null) => {
    if (range) CSS.highlights.get(name)?.delete(range)
  }

  const add = (name: string, root: Node, start: number, end: number) => {
    if (start >= end) return null
    const range = document.createRange()
    range.setStart(...locate(root, start))
    range.setEnd(...locate(root, end))
    highlightFor(name).add(range)
    return range
  }

  const dry = () => {
    if (!isSupported()) return
    remove(WET, wet)
    wet = null
  }

  const clear = () => {
    if (!isSupported()) return
    dry()
    remove(UNWRITTEN, unwritten)
    unwritten = null
  }

  return {
    apply(root, written, wetFrom) {
      if (!isSupported()) return
      clear()
      const length = root.textContent?.length ?? 0
      unwritten = add(UNWRITTEN, root, Math.min(written, length), length)
      wet = add(WET, root, Math.min(wetFrom, length), Math.min(written, length))
    },
    dry,
    clear,
  }
}
