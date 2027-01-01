import { WORD_TEXT_MAX_LENGTH } from '@hudeato/schema'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { LuPlus } from 'react-icons/lu'
import { useCapture } from '~/components/shell/capture-context'
import { HapticOverlay } from '~/components/ui/haptic'
import { useOverlayHost } from '~/hooks/use-overlay-host'
import { buildSource, extractSentence } from '~/lib/capture/draft'

/** 言葉として集める長さの上限（これより長い選択は文章とみなす） */
const SELECTION_MAX_LENGTH = Math.min(80, WORD_TEXT_MAX_LENGTH)
const SETTLE_MS = 200
const BAR_HEIGHT = 44
const GAP = 8

// 操作の部品や入力欄の文字は集める対象にしない
const EXCLUDED =
  'input, textarea, select, button, [contenteditable="true"], [role="textbox"], nav, aside, [data-no-collect]'

interface Selected {
  text: string
  context: string
  /** 選択の中にある言葉の詳細の見出し */
  from: string | null
  rect: DOMRect
  cover: Element | null
}

function readSelection(): Selected | null {
  const selection = window.getSelection()
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null
  const raw = selection.toString()
  const text = raw.trim()
  if (!text || text.length > SELECTION_MAX_LENGTH || text.includes('\n')) return null
  const range = selection.getRangeAt(0)
  const node = range.commonAncestorContainer
  const element = node instanceof Element ? node : node.parentElement
  if (!element?.closest('main, dialog') || element.closest(EXCLUDED)) return null

  // 選択を含む段落から、その一文を抜き出す
  const block = element.closest('p, li, dd, h1, h2, h3, [data-collectable] div') ?? element
  const paragraph = block.textContent ?? ''
  const before = document.createRange()
  before.selectNodeContents(block)
  before.setEnd(range.startContainer, range.startOffset)
  const start = before.toString().length
  const sentence = extractSentence(paragraph, start, start + raw.length)

  return {
    text,
    context: sentence === text ? '' : sentence,
    from: element.closest('[data-word-panel]')?.querySelector('h2')?.textContent?.trim() ?? null,
    rect: range.getBoundingClientRect(),
    cover: element.closest('[data-sheet-panel]'),
  }
}

/** アプリ内の文章を選ぶと出る「集める」。指で触る端末では、標準のメニューと重ならない下部に出す */
export function SelectionCollect() {
  const { collectNow } = useCapture()
  const host = useOverlayHost()
  const [selected, setSelected] = useState<Selected | null>(null)

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const update = () => {
      clearTimeout(timer)
      timer = setTimeout(() => setSelected(readSelection()), SETTLE_MS)
    }
    const follow = () => setSelected((current) => (current ? readSelection() : current))
    document.addEventListener('selectionchange', update)
    window.addEventListener('scroll', follow, true)
    window.addEventListener('resize', follow)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('selectionchange', update)
      window.removeEventListener('scroll', follow, true)
      window.removeEventListener('resize', follow)
    }
  }, [])

  if (!selected || !host) return null

  const isTouch = window.matchMedia('(pointer: coarse)').matches
  const { rect } = selected
  const above = rect.top - BAR_HEIGHT - GAP
  const style = isTouch
    ? undefined
    : {
        top: above >= GAP ? above : rect.bottom + GAP,
        left: Math.min(Math.max(rect.left + rect.width / 2, 120), window.innerWidth - 120),
      }

  const collect = () => {
    const { text, context, from, cover } = selected
    const title = from && from !== text ? `hudeato の「${from}」より` : undefined
    collectNow({ text, source: buildSource({ context, title }) }, { from: rect, cover })
    window.getSelection()?.removeAllRanges()
    setSelected(null)
  }

  return createPortal(
    <div
      style={style}
      className={
        isTouch
          ? 'fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)_+_5.75rem)] z-[250] flex justify-center px-4'
          : 'fixed z-[250] -translate-x-1/2'
      }
    >
      <button
        type="button"
        // 押した瞬間に選択が外れないようにする
        onPointerDown={(event) => event.preventDefault()}
        onClick={collect}
        className="relative flex h-11 max-w-[80vw] animate-ink-appear items-center gap-2 rounded-full bg-ink px-4 text-sm text-paper shadow-float active:scale-[0.97] motion-reduce:active:scale-100"
      >
        <LuPlus aria-hidden className="shrink-0" />
        <span className="truncate">
          「<span className="font-word text-base">{selected.text}</span>」を集める
        </span>
        <HapticOverlay />
      </button>
    </div>,
    host,
  )
}
