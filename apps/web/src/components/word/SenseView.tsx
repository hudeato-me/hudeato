import { WORD_FIELDS, type PartialGeneratedMeaning, type WordFieldKey } from '@hudeato/schema'
import { useState } from 'react'
import { LuPlus } from 'react-icons/lu'
import { InkText } from '~/components/motion/InkText'
import { EditableText } from './EditableText'

export type SenseValues = PartialGeneratedMeaning & { source?: string | null }

type SenseField = Exclude<WordFieldKey, 'meaning'>

/** 意味1つ分の読み組み。触った欄がその場で書き直せる */
export function SenseView({
  sense,
  fields,
  writing,
  editable,
  showPartOfSpeech,
  onChange,
}: {
  sense: SenseValues
  /** 見せる欄と順番（セットの設定） */
  fields: WordFieldKey[]
  writing: boolean
  editable: boolean
  showPartOfSpeech: boolean
  onChange: (field: WordFieldKey, value: string) => void
}) {
  const [adding, setAdding] = useState<SenseField | null>(null)
  const meaning = sense.meaning ?? ''
  // 設定で隠した欄でも、書いてあれば見せる（消えたように見せない）
  const ordered: SenseField[] = [
    ...fields.filter((field): field is SenseField => field !== 'meaning'),
    ...(Object.keys(WORD_FIELDS) as WordFieldKey[]).filter(
      (field): field is SenseField => field !== 'meaning' && !fields.includes(field),
    ),
  ]
  const filled = ordered.filter((field) => field !== 'partOfSpeech' && field !== 'phonetic' && (sense[field] || adding === field))
  const empty =
    editable && !writing
      ? ordered.filter(
          (field) =>
            fields.includes(field) &&
            !sense[field] &&
            adding !== field &&
            // 品詞は、上の段で足せる
            (showPartOfSpeech || field !== 'partOfSpeech'),
        )
      : []

  const editor = (field: WordFieldKey, props: { className?: string; lines?: boolean }) => (
    <EditableText
      label={WORD_FIELDS[field].label}
      value={sense[field] ?? ''}
      onSave={(value) => onChange(field, value)}
      disabled={!editable || writing}
      startEditing={adding === field}
      onDone={() => setAdding(null)}
      {...props}
    />
  )

  return (
    <div className="space-y-3">
      {showPartOfSpeech && (sense.partOfSpeech || adding === 'partOfSpeech') && (
        <div className="max-w-48">{editor('partOfSpeech', { className: 'text-[13px] text-ink-muted' })}</div>
      )}

      <EditableText
        label="意味"
        value={meaning}
        onSave={(value) => onChange('meaning', value)}
        required={!!meaning}
        disabled={!editable || writing}
        className="text-[19px] leading-[1.75] text-ink"
      >
        {!meaning && !writing ? (
          <span className="text-base text-ink-muted">意味はまだありません。触れると書けます。</span>
        ) : (
          <InkText text={meaning} as="div" reserveLines={writing ? 2 : 1} announce={false} />
        )}
      </EditableText>

      {filled.includes('example') && (
        <div className="border-l-2 border-line-strong pl-3">
          <EditableText
            label="例文"
            value={sense.example ?? ''}
            onSave={(value) => onChange('example', value)}
            disabled={!editable || writing}
            startEditing={adding === 'example'}
            onDone={() => setAdding(null)}
            className="text-[15px] leading-relaxed text-ink-soft"
          >
            <InkText text={sense.example ?? ''} as="div" announce={false} />
          </EditableText>
        </div>
      )}

      <dl className="grid grid-cols-[minmax(4.5rem,auto)_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
        {filled
          .filter((field) => field !== 'example')
          .map((field) => (
            <div key={field} className="contents">
              <dt className="pt-1.5 text-xs text-ink-muted">{WORD_FIELDS[field].label}</dt>
              <dd className="min-w-0 leading-relaxed text-ink-soft">
                <EditableText
                  label={WORD_FIELDS[field].label}
                  value={sense[field] ?? ''}
                  onSave={(value) => onChange(field, value)}
                  lines={field === 'source'}
                  disabled={!editable || writing}
                  startEditing={adding === field}
                  onDone={() => setAdding(null)}
                  className={field === 'source' ? 'break-all' : undefined}
                >
                  {field === 'source' ? undefined : (
                    <InkText text={sense[field] ?? ''} as="div" announce={false} />
                  )}
                </EditableText>
              </dd>
            </div>
          ))}
      </dl>

      {empty.length > 0 && (
        <div className="flex flex-wrap gap-x-1.5 gap-y-2">
          {empty.map((field) => (
            <button
              key={field}
              type="button"
              onClick={() => setAdding(field)}
              className="relative flex h-9 items-center gap-1 rounded-full border border-dashed border-line-strong px-3 text-[13px] text-ink-muted before:absolute before:inset-x-0 before:-inset-y-1 active:bg-wash lg:hover:bg-wash"
            >
              <LuPlus aria-hidden />
              {WORD_FIELDS[field].label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
