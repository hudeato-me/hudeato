import { COMPLETION_PROMPT_MAX_LENGTH } from '@hudeato/schema'
import { useEffect, useState, type ChangeEvent, type Dispatch, type KeyboardEvent, type SetStateAction } from 'react'
import { LuImage, LuMapPin, LuMessageSquare, LuPenLine, LuQuote, LuX } from 'react-icons/lu'
import { InkWaiting } from '~/components/ui/InkWaiting'
import { TextArea, TextField } from '~/components/ui/TextField'
import { deleteImage, getImageUrl } from '~/hooks/use-image-upload'
import type { CaptureDraft } from '~/lib/capture/draft'
import { cn } from '~/lib/cn'
import { haptic } from '~/lib/haptic'
import { IMAGE_ACCEPT, pickImage } from '~/lib/image-pick'
import { summarizeSource } from '~/lib/words/source'

type FieldKey = 'locationLabel' | 'source' | 'prompt' | 'meaning'

const FIELDS: Array<{
  key: FieldKey
  label: string
  icon: typeof LuMapPin
  placeholder: string
  multiline: boolean
}> = [
  { key: 'locationLabel', label: '場所・メモ', icon: LuMapPin, placeholder: 'どこで出会った？', multiline: false },
  { key: 'source', label: '出典', icon: LuQuote, placeholder: '本・記事・会話の一文など', multiline: true },
  { key: 'prompt', label: 'AI に一言', icon: LuMessageSquare, placeholder: '例: 医学の文脈で', multiline: false },
  { key: 'meaning', label: '意味を書く', icon: LuPenLine, placeholder: '自分の言葉で。空けておけば AI が書きます', multiline: true },
]

// 見た目は小さく、押せる範囲は上下に広げて 44px を保つ
const CHIP =
  'relative flex h-9 max-w-full items-center gap-1.5 rounded-full border px-3 text-[13px] transition-[transform,background-color,border-color] before:absolute before:inset-x-0 before:-inset-y-1 active:scale-[0.97] motion-reduce:active:scale-100'
const CHIP_IDLE = 'border-line bg-paper-raised text-ink-muted lg:hover:bg-paper-sunken'
const CHIP_FILLED = 'border-line-strong bg-paper-sunken text-ink'

/** 畳んでおく欄。1回押すと出る */
export function CaptureExtras({
  draft,
  setDraft,
  isUploading,
  setUploading,
}: {
  draft: CaptureDraft
  setDraft: Dispatch<SetStateAction<CaptureDraft>>
  isUploading: boolean
  setUploading: (value: boolean) => void
}) {
  const [openKey, setOpenKey] = useState<FieldKey | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const openField = FIELDS.find((field) => field.key === openKey)

  // 送って空になった欄は閉じる
  useEffect(() => {
    if (!draft.text) setOpenKey(null)
  }, [draft.text])

  const handlePhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setUploadError(null)
    setUploading(true)
    try {
      const imageKey = await pickImage(file)
      setDraft((current) => ({ ...current, imageKey }))
      haptic('success')
    } catch (error) {
      haptic('error')
      setUploadError(error instanceof Error ? error.message : '写真を送れませんでした')
    } finally {
      setUploading(false)
    }
  }

  const removePhoto = () => {
    const key = draft.imageKey
    setDraft((current) => ({ ...current, imageKey: null }))
    if (key) void deleteImage(key).catch(() => {})
  }

  // 1行の欄の Enter は、言葉を集める操作にする（form の送信に任せる）
  const handleAreaKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault()
      event.currentTarget.form?.requestSubmit()
    }
  }

  return (
    <div>
      <div className="flex flex-wrap gap-x-1.5 gap-y-2">
        {draft.imageKey ? (
          <span className={cn(CHIP, CHIP_FILLED, 'pl-1.5 pr-0')}>
            <img src={getImageUrl(draft.imageKey)} alt="添えた写真" className="size-7 rounded-full object-cover" />
            写真
            <button
              type="button"
              aria-label="写真を外す"
              onClick={removePhoto}
              className="relative flex size-9 items-center justify-center rounded-full text-ink-muted before:absolute before:-inset-1 active:bg-wash"
            >
              <LuX aria-hidden />
            </button>
          </span>
        ) : (
          <label className={cn(CHIP, CHIP_IDLE, 'cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-accent')}>
            <LuImage aria-hidden />
            写真
            <input type="file" accept={IMAGE_ACCEPT} onChange={handlePhoto} className="sr-only" aria-label="写真を添える" />
            {isUploading && <InkWaiting className="absolute inset-x-4 bottom-1.5 w-auto" />}
          </label>
        )}
        {FIELDS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            aria-expanded={openKey === key}
            onClick={() => {
              haptic('light')
              setOpenKey((current) => (current === key ? null : key))
            }}
            className={cn(CHIP, draft[key] || openKey === key ? CHIP_FILLED : CHIP_IDLE)}
          >
            <Icon aria-hidden className="shrink-0" />
            <span className="max-w-40 truncate">
              {openKey !== key && draft[key] ? (key === 'source' ? summarizeSource(draft.source) : draft[key]) : label}
            </span>
          </button>
        ))}
      </div>

      {uploadError && (
        <p role="alert" className="mt-2 text-[13px] text-danger">
          {uploadError}
        </p>
      )}

      {openField &&
        (openField.multiline ? (
          <TextArea
            key={openField.key}
            autoFocus
            label={openField.label}
            hideLabel
            rows={2}
            placeholder={openField.placeholder}
            value={draft[openField.key]}
            onChange={(event) => setDraft((current) => ({ ...current, [openField.key]: event.target.value }))}
            onKeyDown={handleAreaKeyDown}
            className="mt-3 animate-ink-appear"
          />
        ) : (
          <TextField
            key={openField.key}
            autoFocus
            label={openField.label}
            hideLabel
            placeholder={openField.placeholder}
            maxLength={openField.key === 'prompt' ? COMPLETION_PROMPT_MAX_LENGTH : undefined}
            enterKeyHint="send"
            value={draft[openField.key]}
            onChange={(event) => setDraft((current) => ({ ...current, [openField.key]: event.target.value }))}
            className="mt-3 animate-ink-appear"
          />
        ))}
    </div>
  )
}
