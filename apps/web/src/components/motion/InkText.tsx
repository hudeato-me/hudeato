import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { cn } from '~/lib/cn'
import { createInkController, type InkController, type InkTarget } from '~/lib/ink/controller'
import { commonPrefixLength, graphemes } from '~/lib/ink/graphemes'
import { createInkRanges, locate } from '~/lib/ink/highlight'
import { DURATION, prefersReducedMotion } from '~/lib/motion'
import { BrushStroke } from './BrushStroke'

const InkContext = createContext<InkController | null>(null)

// 書いた直後は薄く見せる字数
const WET_CHARACTERS = 3

export interface InkSequenceProps {
  /** AI から受信している間 true */
  streaming: boolean
  /** 受信が終わっていても、現れたときに書いて見せる */
  writeOnMount?: boolean
  /** 書き終えた全文を1回だけ読み上げる（既定 true） */
  announce?: boolean
  /** 受信が終わり、全部を書き終えたとき */
  onSettled?: () => void
  children: ReactNode
}

/** 複数の欄を、1本のペンで上から順に書く。欄は中の InkText */
export function InkSequence({
  streaming,
  writeOnMount,
  announce = true,
  onSettled,
  children,
}: InkSequenceProps) {
  const [controller] = useState(() =>
    createInkController({
      streaming,
      writeOnMount,
      instant: prefersReducedMotion,
      settleDelayMs: DURATION.ink * 1000,
    }),
  )
  const [announcement, setAnnouncement] = useState('')
  const isInking = useInking(controller)
  const wasInkingRef = useRef(isInking)
  const settledRef = useRef(onSettled)
  settledRef.current = onSettled

  // 欄の内容の反映（子の layout effect）より後に、受信の終わりを伝える
  useLayoutEffect(() => controller.setStreaming(streaming), [controller, streaming])
  useEffect(() => {
    controller.wake()
    return () => controller.stop()
  }, [controller])

  useEffect(() => {
    const wasInking = wasInkingRef.current
    wasInkingRef.current = isInking
    if (!wasInking || isInking) return
    settledRef.current?.()
    if (!announce) return
    setAnnouncement(controller.text())
    const timer = setTimeout(() => setAnnouncement(''), 1000)
    return () => clearTimeout(timer)
  }, [controller, isInking, announce])

  return (
    <InkContext.Provider value={controller}>
      {children}
      {announce && (
        <span role="status" className="sr-only">
          {announcement}
        </span>
      )}
    </InkContext.Provider>
  )
}

const useInking = (controller: InkController) =>
  useSyncExternalStore(controller.subscribe, controller.isInking, controller.isInking)

export interface InkTextProps {
  text: string
  /** InkSequence の中では不要（まとめて指定する） */
  streaming?: boolean
  /** 先に取っておく行数。この行数分の下書き線を見せ、高さの跳ねを防ぐ */
  reserveLines?: number
  as?: 'p' | 'span' | 'div'
  className?: string
  writeOnMount?: boolean
  announce?: boolean
  onSettled?: () => void
  /** InkSequence の中で欄を見分ける名前。部品が作り直されても、書いた所から続ける */
  inkKey?: string
  /**
   * 本文の組み方。字の並びは text のまま返す。
   * everInked は一度でも書いて見せた欄かどうか（書き終わりに行を組み直さないために使う）
   */
  render?: (text: string, everInked: boolean) => ReactNode
}

/**
 * AI が書く文字。受信と表示を分け、左からペンの速さで現れる。
 * 折り返しは普通の文章と同じ（inline のまま）。書き終えたらただの文字に戻る。
 */
export function InkText({
  streaming = false,
  writeOnMount,
  announce,
  onSettled,
  ...props
}: InkTextProps) {
  const sequence = useContext(InkContext)
  if (sequence) return <InkBlock controller={sequence} {...props} />
  return (
    <InkSequence
      streaming={streaming}
      writeOnMount={writeOnMount}
      announce={announce}
      onSettled={onSettled}
    >
      <InkContext.Consumer>
        {(controller) => <InkBlock controller={controller!} {...props} />}
      </InkContext.Consumer>
    </InkSequence>
  )
}

function InkBlock({
  controller,
  text,
  reserveLines = 0,
  as: Element = 'p',
  className,
  inkKey,
  render,
}: Pick<InkTextProps, 'text' | 'reserveLines' | 'as' | 'className' | 'inkKey' | 'render'> & {
  controller: InkController
}) {
  const elementRef = useRef<HTMLElement | null>(null)
  const textRef = useRef<HTMLSpanElement | null>(null)
  const isInking = useInking(controller)
  const characters = useMemo(() => graphemes(text), [text])
  // 各字の終わりの位置（UTF-16）。Range はこの位置で指定する
  const offsets = useMemo(() => {
    let end = 0
    return [0, ...characters.map((character) => (end += character.length))]
  }, [characters])
  const previousRef = useRef<string[]>(characters)
  // 一度取った行数は減らさない（書き終わりに下の内容が跳ねないように）
  const reservedRef = useRef(0)
  if (isInking) reservedRef.current = Math.max(reservedRef.current, reserveLines)
  const everInkedRef = useRef(false)
  if (isInking) everInkedRef.current = true
  const [ranges] = useState(createInkRanges)
  const dryTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined)

  const drawRef = useRef<() => void>(() => {})
  const targetRef = useRef<InkTarget | null>(null)
  targetRef.current ??= {
    node: () => elementRef.current,
    id: inkKey,
    characters,
    length: characters.length,
    shown: 0,
    dark: 0,
    text,
    draw: () => drawRef.current(),
  }
  const target = targetRef.current

  drawRef.current = () => {
    const element = elementRef.current
    const node = textRef.current
    if (!element) return
    clearTimeout(dryTimerRef.current)
    const shown = Math.min(target.shown, characters.length)
    if (!controller.isInking() || !node) {
      ranges.clear()
      target.dark = characters.length
    } else {
      // 薄く見せるのは、まだ一度も濃くしていない字だけ
      target.dark = Math.max(target.dark, shown - WET_CHARACTERS)
      ranges.apply(node, offsets[shown], offsets[Math.min(target.dark, shown)])
      // 受信を待つ間に、書いた字が薄いまま残らないようにする
      dryTimerRef.current = setTimeout(() => {
        ranges.dry()
        target.dark = shown
      }, DURATION.ink * 1000)
    }

    // 書き進んだ行の下書き線を消す
    const drafts = element.querySelectorAll<HTMLElement>('[data-draft]')
    if (drafts.length === 0) return
    let line = -1
    if (node && shown > 0) {
      const last = document.createRange()
      last.setStart(...locate(node, offsets[shown - 1]!))
      last.setEnd(...locate(node, offsets[shown]!))
      // 前の文字ノードの末尾も含むことがあるので、最後の矩形を使う
      const rects = last.getClientRects()
      const rect = rects[rects.length - 1] ?? last.getBoundingClientRect()
      const lineHeight = parseFloat(getComputedStyle(element).lineHeight)
      line = Math.floor((rect.top + rect.height / 2 - element.getBoundingClientRect().top) / lineHeight)
    }
    drafts.forEach((draft, index) => draft.toggleAttribute('data-written', index <= line))
  }

  useLayoutEffect(() => {
    const remove = controller.add(target)
    return () => {
      remove()
      clearTimeout(dryTimerRef.current)
      ranges.clear()
    }
  }, [controller, target, ranges])

  useLayoutEffect(() => {
    const previous = previousRef.current
    previousRef.current = characters
    target.text = text
    target.characters = characters
    target.length = characters.length
    // 書き直された所からは、もう一度書く
    if (previous !== characters && controller.isInking()) {
      const same = commonPrefixLength(previous, characters)
      target.shown = Math.min(target.shown, same)
      target.dark = Math.min(target.dark, same)
    }
    controller.update(target)
    target.draw()
  }, [controller, target, text, characters, isInking])

  return (
    <Element
      ref={(element: HTMLElement | null) => {
        elementRef.current = element
      }}
      data-inking={isInking || undefined}
      style={
        // 一度書いた欄は、取っておいた高さを保つ
        reservedRef.current > 0 ? { minHeight: `calc(${reservedRef.current} * 1lh)` } : undefined
      }
      className={cn(reserveLines > 0 && 'relative', className)}
    >
      {/* 読み上げは書き終えてから全文を1回。書いている途中は読ませない */}
      <span ref={textRef} data-ink="" aria-hidden={isInking || undefined}>
        {render ? render(text, everInkedRef.current) : text}
      </span>
      {isInking &&
        Array.from({ length: reserveLines }, (_, line) => (
          <span
            key={line}
            data-draft
            aria-hidden="true"
            className="ink-draft pointer-events-none absolute inset-x-0 block"
            style={{
              top: `calc(${line} * 1lh + 0.5lh - 3px)`,
              right: line === reserveLines - 1 && reserveLines > 1 ? '38%' : 0,
            }}
          >
            <BrushStroke variant="divider" className="h-1.5 text-ink/10" />
          </span>
        ))}
    </Element>
  )
}
