import { WORD_FIELDS, type PartialGeneratedMeaning, type WordFieldKey } from '@hudeato/schema'
import { useRef, useState } from 'react'
import { LuPlus } from 'react-icons/lu'
import { InkText } from '~/components/motion/InkText'
import { inkPhrases } from '~/components/ui/Phrases'
import { useIsDesktop } from '~/hooks/use-media-query'
import { EditableText } from './EditableText'
import { Reveal } from './Reveal'
import { SourceView } from './SourceView'

export type SenseValues = PartialGeneratedMeaning & { source?: string | null }

type SenseField = Exclude<WordFieldKey, 'meaning'>

/** AI が書く欄と、書く前に取っておく行数（広い画面は1行に収まることが多い） */
const WRITTEN_FIELDS: Partial<Record<SenseField, { mobile: number; desktop: number }>> = {
  example: { mobile: 2, desktop: 1 },
  collocation: { mobile: 1, desktop: 1 },
  synonym: { mobile: 1, desktop: 1 },
  etymology: { mobile: 2, desktop: 1 },
}
const MEANING_LINES = { mobile: 2, desktop: 1 }

/** 意味1つ分の読み組み。触った欄がその場で書き直せる */
export function SenseView({
  inkKey,
  sense,
  saved,
  fields,
  writing,
  busy,
  reserve,
  editable,
  showPartOfSpeech,
  onChange,
}: {
  /** 書いた所まで覚えておくための、この意味の名前 */
  inkKey: string
  sense: SenseValues
  /** 保存してある内容。書き足す前から埋まっていた欄は、余分な行を取らない */
  saved?: SenseValues
  /** 見せる欄と順番（セットの設定） */
  fields: WordFieldKey[]
  /** ストリームを受けている */
  writing: boolean
  /** これから AI の文章が届く（受けている・裏で書いている） */
  busy: boolean
  /** AI が書く欄と操作の場所を先に取る。一度書いた詳細は取ったままにする */
  reserve: boolean
  editable: boolean
  showPartOfSpeech: boolean
  onChange: (field: WordFieldKey, value: string) => void
}) {
  const [adding, setAdding] = useState<SenseField | null>(null)
  // 書き始めた時点で埋まっていた欄。あとから変えない（取った場所を保つ）
  const [filledBefore, setFilledBefore] = useState<ReadonlySet<WordFieldKey> | null>(null)
  if (reserve && !filledBefore) {
    setFilledBefore(new Set((Object.keys(WORD_FIELDS) as WordFieldKey[]).filter((field) => saved?.[field])))
  }
  const isToBeWritten = (field: WordFieldKey) => reserve && !filledBefore?.has(field)
  // キーで書くのをやめたら、押したボタンへ焦点を戻す
  const returnToRef = useRef<SenseField | null>(null)
  const backTo = (field: SenseField) => (element: HTMLButtonElement | null) => {
    if (!element || returnToRef.current !== field) return
    returnToRef.current = null
    element.focus({ preventScroll: true })
  }
  const stopAdding = (field: SenseField) => (byKey: boolean) => {
    if (byKey) returnToRef.current = field
    setAdding(null)
  }
  const isDesktop = useIsDesktop()
  const size = isDesktop ? 'desktop' : 'mobile'
  const meaning = sense.meaning ?? ''
  // 設定で隠した欄でも、書いてあれば見せる（消えたように見せない）
  const ordered: SenseField[] = [
    ...fields.filter((field): field is SenseField => field !== 'meaning'),
    ...(Object.keys(WORD_FIELDS) as WordFieldKey[]).filter(
      (field): field is SenseField => field !== 'meaning' && !fields.includes(field),
    ),
  ]
  const reservedLines = (field: SenseField) =>
    isToBeWritten(field) && fields.includes(field) ? (WRITTEN_FIELDS[field]?.[size] ?? 0) : 0
  const filled = ordered.filter(
    (field) =>
      field !== 'partOfSpeech' &&
      field !== 'phonetic' &&
      (sense[field] || adding === field || reservedLines(field) > 0),
  )
  const empty =
    editable || reserve
      ? ordered.filter(
          (field) =>
            fields.includes(field) &&
            !sense[field] &&
            adding !== field &&
            reservedLines(field) === 0 &&
            // 品詞は、上の段で足せる
            (showPartOfSpeech || field !== 'partOfSpeech'),
        )
      : []


  // AI が書く欄1つ。取った高さは、空のまま終わっても保つ
  const written = (field: SenseField, className: string) => {
    const lines = reservedLines(field)
    // 書かれなかった欄は、同じ場所で自分で足せる
    const isBlank = lines > 0 && !sense[field] && !busy && adding !== field
    return (
      <div className={className} style={lines ? { minHeight: `calc(${lines}lh + 0.5rem)` } : undefined}>
        {isBlank ? (
          editable && (
            <button
              ref={backTo(field)}
              type="button"
              aria-label={`${WORD_FIELDS[field].label}を足す`}
              onClick={() => setAdding(field)}
              className="relative flex animate-ink-appear items-center gap-1 py-1 text-[13px] text-ink-muted before:absolute before:-inset-x-2 before:-inset-y-2 lg:hover:text-ink"
            >
              <LuPlus aria-hidden />
              足す
            </button>
          )
        ) : (
          <EditableText
            label={WORD_FIELDS[field].label}
            value={sense[field] ?? ''}
            onSave={(value) => onChange(field, value)}
            lines={field === 'source'}
            disabled={!editable || writing}
            startEditing={adding === field}
            onDone={stopAdding(field)}
          >
            {field === 'source' ? (
              sense.source ? <SourceView value={sense.source} /> : undefined
            ) : (
              <InkText
                inkKey={`${inkKey}:${field}`}
                text={sense[field] ?? ''}
                as="div"
                reserveLines={lines}
                announce={false}
                render={inkPhrases}
              />
            )}
          </EditableText>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <EditableText
        label="意味"
        value={meaning}
        onSave={(value) => onChange('meaning', value)}
        required={!!meaning}
        disabled={!editable || writing}
        className="text-[19px] leading-[1.75] text-ink"
      >
        {!meaning && !busy ? (
          <span className="text-base text-ink-muted">意味はまだありません。触れると書けます。</span>
        ) : (
          <InkText
            inkKey={`${inkKey}:meaning`}
            text={meaning}
            as="div"
            reserveLines={isToBeWritten('meaning') ? MEANING_LINES[size] : 1}
            announce={false}
            render={inkPhrases}
          />
        )}
      </EditableText>

      {filled.includes('example') && (
        <div className="border-l-2 border-line-strong pl-3">
          {written('example', 'text-[15px] leading-relaxed text-ink-soft')}
        </div>
      )}

      <dl className="grid grid-cols-[minmax(4.5rem,auto)_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
        {filled
          .filter((field) => field !== 'example')
          .map((field) => (
            <div key={field} className="contents">
              <dt className="pt-1.5 text-xs text-ink-muted">{WORD_FIELDS[field].label}</dt>
              <dd className="min-w-0 text-ink-soft">{written(field, 'leading-relaxed')}</dd>
            </div>
          ))}
        {/* 意味が複数のときの品詞は、ここで直す（上の段は切り替えに使う） */}
        {showPartOfSpeech && (sense.partOfSpeech || adding === 'partOfSpeech') && (
          <div className="contents">
            <dt className="pt-1.5 text-xs text-ink-muted">{WORD_FIELDS.partOfSpeech.label}</dt>
            <dd className="min-w-0 leading-relaxed text-ink-soft">
              <EditableText
                label={WORD_FIELDS.partOfSpeech.label}
                value={sense.partOfSpeech ?? ''}
                onSave={(value) => onChange('partOfSpeech', value)}
                disabled={!editable || writing}
                startEditing={adding === 'partOfSpeech'}
                onDone={stopAdding('partOfSpeech')}
              />
            </dd>
          </div>
        )}
      </dl>

      {empty.length > 0 && (
        <Reveal show={editable && !busy} className="flex flex-wrap gap-x-1.5 gap-y-2">
          {empty.map((field) => (
            <button
              ref={backTo(field)}
              key={field}
              type="button"
              onClick={() => setAdding(field)}
              className="relative flex h-9 items-center gap-1 rounded-full border border-dashed border-line-strong px-3 text-[13px] text-ink-muted before:absolute before:inset-x-0 before:-inset-y-1 active:bg-wash lg:hover:bg-wash"
            >
              <LuPlus aria-hidden />
              {WORD_FIELDS[field].label}
            </button>
          ))}
        </Reveal>
      )}
    </div>
  )
}
