// まだ書いていない字を、DOM を分けずに隠す（CSS Custom Highlight API）。
// 文章は1つの文字ノードのままなので、折り返し・字詰めは書き終えた姿と変わらない。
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

export interface InkRanges {
  /**
   * node の written（UTF-16 の位置）より後を隠す。
   * wetFrom から written までは薄く見せる
   */
  apply: (node: Node, written: number, wetFrom: number) => void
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

  const add = (name: string, node: Node, start: number, end: number) => {
    if (start >= end) return null
    const range = document.createRange()
    range.setStart(node, start)
    range.setEnd(node, end)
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
    apply(node, written, wetFrom) {
      if (!isSupported()) return
      clear()
      const length = node.textContent?.length ?? 0
      unwritten = add(UNWRITTEN, node, Math.min(written, length), length)
      wet = add(WET, node, Math.min(wetFrom, length), Math.min(written, length))
    },
    dry,
    clear,
  }
}
