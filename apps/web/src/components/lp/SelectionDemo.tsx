import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { InkText } from '~/components/motion/InkText'
import { useFlight, useFlightTarget, wordFlightId } from '~/components/motion/flight'
import { PaperCard } from '~/components/motion/PaperCard'
import { HapticOverlay } from '~/components/ui/haptic'
import { cn } from '~/lib/cn'
import { findDemoWord } from './demo-words'
import { Sized } from './Sized'
import { useDemoStream } from './use-demo-stream'

const SLIP_ID = wordFlightId('lp-slip')
const MAX_SELECTION = 30
// 1文を1行にする。最後の行の言葉は、吹き出しが文章に重ならないので最初に選んで見せる
const SENTENCES = [
  ['雨上がりの道に', '木漏れ日', 'が揺れる。'],
  ['土の匂いは ', 'petrichor', ' という。'],
  ['', '黄昏', 'まで、本を読んだ。'],
]
const FIRST_PICK = '黄昏'

interface Picked {
  word: string
  sentence: string
  /** 吹き出しの位置（紙の左上から） */
  x: number
  y: number
}

/** 文章の言葉を選ぶと「集める」が出る、という体験の見本 */
export function SelectionDemo() {
  const paperRef = useRef<HTMLDivElement>(null)
  const passageRef = useRef<HTMLParagraphElement>(null)
  const [picked, setPicked] = useState<Picked | null>(null)
  const bubbleRef = useRef<HTMLButtonElement>(null)
  // キーボードで言葉を選んだときは、次に押せる「集める」へ移る
  const focusBubble = useRef(false)
  const [slip, setSlip] = useState<{ id: number; word: string; sentence: string } | null>(null)
  const { launch } = useFlight()
  const slipRef = useFlightTarget(SLIP_ID)

  const pick = (range: Range, word: string) => {
    const paper = paperRef.current
    if (!paper) return
    const box = paper.getBoundingClientRect()
    const rect = range.getBoundingClientRect()
    const index = SENTENCES.findIndex((parts) => parts.join('').includes(word))
    setPicked({
      word,
      sentence: SENTENCES[index]?.join('').trim() ?? word,
      x: Math.min(Math.max(rect.left + rect.width / 2 - box.left, 52), box.width - 52),
      // 端末の選択メニュー（上に出る）と重ならないように、言葉の下へ出す
      y: rect.bottom - box.top,
    })
  }

  const pickElement = (element: Element) => {
    const range = document.createRange()
    range.selectNodeContents(element)
    pick(range, element.textContent ?? '')
  }

  const pickRef = useRef(pick)
  pickRef.current = pick

  useEffect(() => {
    // 最初から1つ選んだ状態にして、何が起こるかを見せる
    const first = passageRef.current?.querySelector(`[data-word="${FIRST_PICK}"]`)
    const pickFirst = () => {
      if (!first) return
      const range = document.createRange()
      range.selectNodeContents(first)
      pickRef.current(range, first.textContent ?? '')
    }
    // 書体が届いて行の折り返しが決まってから置く
    void document.fonts.ready.then(pickFirst)
    const onSelection = () => {
      const selection = window.getSelection()
      const passage = passageRef.current
      if (!selection || selection.isCollapsed || !passage) return
      const range = selection.getRangeAt(0)
      if (!passage.contains(range.commonAncestorContainer)) return
      const word = selection.toString().trim()
      if (word && word.length <= MAX_SELECTION) pickRef.current(range, word)
    }
    // 幅が変わると位置がずれるので、いったん閉じる
    let width = window.innerWidth
    const onResize = () => {
      if (window.innerWidth === width) return
      width = window.innerWidth
      setPicked(null)
    }
    document.addEventListener('selectionchange', onSelection)
    window.addEventListener('resize', onResize)
    return () => {
      document.removeEventListener('selectionchange', onSelection)
      window.removeEventListener('resize', onResize)
    }
  }, [])

  useEffect(() => {
    if (!picked || !focusBubble.current) return
    focusBubble.current = false
    bubbleRef.current?.focus()
  }, [picked])

  const wordElement = (word: string) =>
    passageRef.current?.querySelector<HTMLElement>(`[data-word="${word}"]`)

  const collect = (event: MouseEvent<HTMLButtonElement>) => {
    if (!picked) return
    // キーボードで押したときは、吹き出しが消えても元の言葉に戻れるようにする
    if (event.detail === 0) wordElement(picked.word)?.focus()
    const paper = paperRef.current!.getBoundingClientRect()
    setSlip((previous) => ({ id: (previous?.id ?? 0) + 1, word: picked.word, sentence: picked.sentence }))
    launch({
      text: picked.word,
      from: new DOMRect(paper.left + picked.x - 40, paper.top + picked.y - 24, 80, 24),
      to: SLIP_ID,
    })
    window.getSelection()?.removeAllRanges()
    setPicked(null)
  }

  const onWordKey = (event: KeyboardEvent<HTMLSpanElement>) => {
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    focusBubble.current = true
    pickElement(event.currentTarget)
  }

  const onEscape = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !picked) return
    wordElement(picked.word)?.focus()
    setPicked(null)
  }

  return (
    <div data-no-ink className="w-full text-left">
      <PaperCard thickness={2} faceClassName="p-5 sm:p-7">
        <div ref={paperRef} className="relative" onKeyDown={onEscape}>
          <p className="text-xs text-slate-500">見本: 言葉を選ぶか、点線の言葉を押してみてください</p>
          <p ref={passageRef} className="mt-3 pb-8 text-[1.05rem] leading-[2.3] text-ink selection:bg-[#ffe08a]">
            {SENTENCES.map(([head, word, tail]) => (
              <span key={word} className="block">
                {head}
                <span
                  data-word={word}
                  role="button"
                  tabIndex={0}
                  aria-label={`${word}を選ぶ`}
                  onClick={(event) => pickElement(event.currentTarget)}
                  onKeyDown={onWordKey}
                  className={cn(
                    // 字より広い範囲を押せるようにする
                    'relative cursor-pointer rounded-sm underline decoration-slate-400 decoration-dotted underline-offset-[6px] after:absolute after:-inset-x-1 after:-inset-y-2.5',
                    picked?.word === word && 'bg-[#ffe08a]/70',
                  )}
                >
                  {word}
                </span>
                {tail}
              </span>
            ))}
          </p>
          {picked && (
            <div
              className="pointer-events-none absolute left-0 top-0 z-10"
              style={{ transform: `translate(${picked.x}px, ${picked.y}px)` }}
            >
              <button
                ref={bubbleRef}
                type="button"
                // 押しても文章の選択が外れないようにする
                onPointerDown={(event) => event.preventDefault()}
                onClick={collect}
                aria-label={`「${picked.word}」を集める`}
                className="animate-ink-appear pointer-events-auto absolute top-0.5 left-0 flex h-11 -translate-x-1/2 items-center rounded-full bg-slate-800 px-4 text-sm font-medium whitespace-nowrap text-white shadow-float hover:bg-slate-700 active:scale-[0.97]"
              >
                集める
                <HapticOverlay />
              </button>
            </div>
          )}
        </div>

        <div className="mt-2 min-h-[8.5rem] border-t border-dashed border-line-strong pt-4" aria-live="polite">
          {slip ? (
            <Slip key={slip.id} slip={slip} titleRef={slipRef} />
          ) : (
            <p className="text-sm text-slate-500">
              <span ref={slipRef}>集めた言葉は、ここにしまわれます。</span>
            </p>
          )}
        </div>
      </PaperCard>
    </div>
  )
}

function Slip({
  slip,
  titleRef,
}: {
  slip: { id: number; word: string; sentence: string }
  titleRef: (element: Element | null) => void
}) {
  const entry = findDemoWord(slip.word)
  const meaning = entry?.meaning ?? 'この見本には意味を用意していません。アプリでは AI が書き足します。'
  const { texts, isStreaming } = useDemoStream(slip.id, [meaning], 380)
  return (
    <div>
      <p className="font-word text-2xl leading-tight break-words text-ink">
        <span ref={titleRef} className="inline-block max-w-full">
          {slip.word}
        </span>
      </p>
      <Sized full={meaning} className="mt-1.5 text-sm leading-relaxed text-ink">
        <InkText text={texts[0]} streaming={isStreaming} reserveLines={1} />
      </Sized>
      <p className="mt-2 text-xs leading-relaxed text-slate-500">出典：{slip.sentence}</p>
    </div>
  )
}
