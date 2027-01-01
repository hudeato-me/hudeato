import { useRef, useState, type FormEvent } from 'react'
import { InkSequence, InkText } from '~/components/motion/InkText'
import { useFlight, useFlightTarget, wordFlightId } from '~/components/motion/flight'
import { PaperCard } from '~/components/motion/PaperCard'
import { BrushStroke } from '~/components/motion/BrushStroke'
import { HapticOverlay } from '~/components/ui/haptic'
import { buttonClassName } from '~/components/ui/Button'
import { cn } from '~/lib/cn'
import { DEMO_WORDS, findDemoWord } from './demo-words'
import { captureHref } from './links'
import { Sized } from './Sized'
import { useDemoStream } from './use-demo-stream'

const TITLE_ID = wordFlightId('lp-demo')
const MAX_LENGTH = 40

interface Run {
  id: number
  word: string
  /** 開いたときに見せる最初の1回は、読み上げない */
  byUser: boolean
}

/** 言葉を打つと意味が書かれていく体験を、API を呼ばずに試せる見本 */
export function TryCapture({ signedIn }: { signedIn: boolean }) {
  const [run, setRun] = useState<Run>({ id: 0, word: DEMO_WORDS[0].word, byUser: false })
  const [value, setValue] = useState('')
  const [isEmptySubmit, setEmptySubmit] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const { launch } = useFlight()
  const titleRef = useFlightTarget(TITLE_ID)

  const collect = (word: string, from: DOMRect) => {
    setRun((previous) => ({ id: previous.id + 1, word, byUser: true }))
    launch({ text: word, from, to: TITLE_ID })
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const input = inputRef.current
    const word = value.trim()
    if (!input) return
    if (!word) {
      setEmptySubmit(true)
      input.focus()
      return
    }
    const box = input.getBoundingClientRect()
    const padding = parseFloat(getComputedStyle(input).paddingLeft)
    collect(word, new DOMRect(box.left + padding, box.top, box.width - padding, box.height))
    setValue('')
    // 指で操作しているときはキーボードを閉じて、書かれるところを見せる
    if (window.matchMedia('(pointer: coarse)').matches) input.blur()
  }

  return (
    <div data-no-ink className="w-full text-left">
      <PaperCard thickness={2} faceClassName="p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 id="try-heading" className="font-lp text-lg text-slate-800">
            ためしに集めてみる
          </h2>
          <span className="rounded-full border border-slate-300 px-2.5 py-0.5 text-xs text-slate-600">
            見本
          </span>
        </div>

        <form onSubmit={submit} noValidate aria-labelledby="try-heading" className="mt-3 flex gap-2">
          <label htmlFor="try-word" className="sr-only">
            言葉
          </label>
          <input
            ref={inputRef}
            id="try-word"
            value={value}
            onChange={(event) => {
              setValue(event.target.value)
              setEmptySubmit(false)
            }}
            maxLength={MAX_LENGTH}
            autoComplete="off"
            enterKeyHint="go"
            placeholder="気になった言葉"
            aria-invalid={isEmptySubmit || undefined}
            aria-describedby={isEmptySubmit ? 'try-error' : undefined}
            className="h-12 min-w-0 flex-1 rounded-control border border-line-strong bg-paper-raised px-3.5 text-base text-ink outline-none transition-[border-color,box-shadow] placeholder:text-ink-muted focus:border-accent focus:ring-2 focus:ring-accent/40 aria-invalid:border-danger"
          />
          <button
            type="submit"
            className={buttonClassName({ size: 'lg', className: 'h-12 bg-slate-800 px-5 hover:bg-slate-700' })}
          >
            集める
            <HapticOverlay />
          </button>
        </form>
        {isEmptySubmit && (
          <p id="try-error" role="alert" className="mt-1.5 px-1 text-[13px] text-danger">
            言葉を入力してください
          </p>
        )}

        {/* 書体が届く前後で段数が変わらないように、3列に固定する */}
        <ul aria-label="試せる言葉" className="mt-2 grid grid-cols-2 justify-items-center min-[375px]:grid-cols-3">
          {DEMO_WORDS.map((entry) => (
            <li key={entry.word}>
              <button
                type="button"
                onClick={(event) => {
                  const chip = event.currentTarget.firstElementChild as HTMLElement
                  collect(entry.word, chip.getBoundingClientRect())
                }}
                aria-label={`「${entry.word}」を集めてみる`}
                className="group relative flex h-11 items-center rounded-full"
              >
                <span
                  className={cn(
                    entry.latin ? 'font-brand' : 'font-lp',
                    'block rounded-full border-2 border-[#2a2f3a] px-3 py-0.5 text-[13px] font-bold whitespace-nowrap text-[#2a2f3a] shadow-[2px_2px_0_rgb(42_47_58_/_0.12)] transition-[translate,box-shadow] group-hover:-translate-y-px group-hover:shadow-[3px_3px_0_rgb(42_47_58_/_0.14)] group-active:translate-y-px group-active:shadow-none',
                  )}
                  style={{ background: entry.color, rotate: `${entry.rotate}deg` }}
                >
                  {entry.word}
                </span>
                <HapticOverlay />
              </button>
            </li>
          ))}
        </ul>

        <BrushStroke variant="divider" className="mt-2 h-1.5 text-ink/15" />

        <div className="mt-3 min-h-[19rem] sm:min-h-[17rem]">
          <DemoResult key={run.id} run={run} signedIn={signedIn} titleRef={titleRef} />
        </div>

        <p className="mt-3 text-xs leading-relaxed text-slate-500">
          これは見本です。AI は呼ばず、用意した文章を書いています。入力した言葉は送られません。
        </p>
      </PaperCard>
    </div>
  )
}

function DemoResult({
  run,
  signedIn,
  titleRef,
}: {
  run: Run
  signedIn: boolean
  titleRef: (element: Element | null) => void
}) {
  const entry = findDemoWord(run.word)
  const fields = entry
    ? [`${entry.reading}\u3000${entry.partOfSpeech}`, entry.meaning, entry.example, entry.etymology]
    : [
        '',
        `この見本には「${run.word}」の意味を用意していません。アプリでは、どんな言葉でも AI が意味と例文を書き足します。`,
      ]
  const { texts, isStreaming } = useDemoStream(run.id, fields, run.byUser ? 380 : 500)
  const [meta, meaning, example, etymology] = texts

  return (
    <InkSequence streaming={isStreaming} announce={run.byUser}>
      <Sized full={fields[0]} className="min-h-[1lh] text-xs text-slate-500">
        <InkText text={meta} reserveLines={1} />
      </Sized>
      <h3 className="font-word text-[1.75rem] leading-tight break-words text-ink">
        <span ref={titleRef} className="inline-block max-w-full">
          {run.word}
        </span>
      </h3>
      {entry ? (
        <dl className="mt-3 grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-2 gap-y-2.5 text-sm leading-relaxed">
          <dt className="text-xs leading-[1.4rem] text-slate-500">意味</dt>
          <dd>
            <Sized full={fields[1]} className="text-ink">
              <InkText text={meaning} reserveLines={1} />
            </Sized>
          </dd>
          <dt className="text-xs leading-[1.4rem] text-slate-500">例文</dt>
          <dd>
            <Sized full={fields[2]} className="text-slate-700">
              <InkText text={example} reserveLines={2} />
            </Sized>
          </dd>
          <dt className="text-xs leading-[1.4rem] text-slate-500">語源</dt>
          <dd>
            <Sized full={fields[3]} className="text-slate-700">
              <InkText text={etymology} reserveLines={1} />
            </Sized>
          </dd>
        </dl>
      ) : (
        <>
          <Sized full={fields[1]} className="mt-3 text-sm leading-relaxed text-ink">
            <InkText text={meaning ?? ''} reserveLines={3} />
          </Sized>
          <a
            href={captureHref(run.word, signedIn)}
            className={buttonClassName({ variant: 'secondary', className: 'mt-4' })}
          >
            {signedIn ? 'アプリでこの言葉を集める' : '登録して、この言葉を集める'}
          </a>
        </>
      )}
    </InkSequence>
  )
}
