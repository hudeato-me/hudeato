import {
  COMPLETABLE_FIELDS,
  parseFieldSettings,
  type PartialGeneratedMeaning,
  type WordFieldKey,
} from '@hudeato/schema'
import { useEffect, useRef, useState } from 'react'
import { LuCheck, LuMapPin, LuPlus, LuTrash2, LuVolume2, LuX } from 'react-icons/lu'
import { BrushStroke } from '~/components/motion/BrushStroke'
import { InkSequence } from '~/components/motion/InkText'
import { Button } from '~/components/ui/Button'
import { ErrorState } from '~/components/ui/ErrorState'
import { IconButton } from '~/components/ui/IconButton'
import { InkWaiting } from '~/components/ui/InkWaiting'
import { SegmentedControl } from '~/components/ui/SegmentedControl'
import { Skeleton, SkeletonRegion } from '~/components/ui/Skeleton'
import { useToast } from '~/components/ui/toast'
import { isWriting, useCompletion, useCompletionStream } from '~/hooks/use-completion-stream'
import { useMastered } from '~/hooks/use-mastered'
import { useTtsPlayer } from '~/hooks/use-tts'
import { useWordEdits } from '~/hooks/use-word-edits'
import { deleteImage } from '~/hooks/use-image-upload'
import { useDeleteWordWithUndo, useWord, useWordSets } from '~/hooks/use-words'
import { ApiError } from '~/lib/api-error'
import { cn } from '~/lib/cn'
import { haptic } from '~/lib/haptic'
import { createId } from '~/lib/id'
import { editStoreFor } from '~/lib/words/edit-client'
import { MAX_SENSES, removeMeaning, setMeaningField, setWordField } from '~/lib/words/edits'
import { useHiddenWords } from '~/lib/words/hidden'
import { useQueryClient } from '@tanstack/react-query'
import { AskAi } from './AskAi'
import { EditableText } from './EditableText'
import { FitWord } from './FitWord'
import { PhotoBlock } from './PhotoBlock'
import { Reveal } from './Reveal'
import { SenseView, type SenseValues } from './SenseView'

export interface WordPanelProps {
  wordSetId: string
  wordId: string
  /** 2ペインの右側か、シートの中か */
  variant: 'pane' | 'sheet'
  /** 詳細を閉じる */
  onClose: () => void
  /** この言葉を削除した。省略時は onClose */
  onDeleted?: () => void
}

/**
 * AI が書いている途中の意味を、保存済みの意味に重ねる。
 * 空欄の補完は書いてある欄を残し、書き直しは対象の意味だけを差し替える。
 */
function mergeWriting(
  saved: SenseValues[],
  partial: PartialGeneratedMeaning[],
  rewriteIndex: number | null,
): SenseValues[] {
  // まだ届いていない欄は空で上書きしない（行が消えて下がずれないように）
  const filled = (sense: object) => Object.fromEntries(Object.entries(sense).filter(([, value]) => value))
  if (rewriteIndex !== null) {
    return saved.map((sense, index) =>
      index === rewriteIndex ? { ...sense, ...filled(partial[0] ?? {}) } : sense,
    )
  }
  const length = Math.max(saved.length, partial.length)
  return Array.from({ length }, (_, index) => {
    const own = saved[index] ?? {}
    const generated = partial[index] ?? {}
    return { ...generated, ...filled(own) } as SenseValues
  })
}

/**
 * 意味の部品の鍵。書いている途中の意味には id が無く、保存されると付く。そこで部品を
 * 作り直すと、書き終えた字が消えてもう一度書かれるので、同じ場所の意味は同じ鍵を使い続ける
 */
function useSenseKeys() {
  const [memory] = useState(() => ({ byId: new Map<string, string>(), unnamed: new Set<number>() }))
  return (addedId: string | null, id: string | undefined, index: number) => {
    if (addedId) return addedId
    if (!id) {
      memory.unnamed.add(index)
      return `sense-${index}`
    }
    const key = memory.byId.get(id) ?? (memory.unnamed.delete(index) ? `sense-${index}` : id)
    memory.byId.set(id, key)
    return key
  }
}

/**
 * 言葉の詳細。読むのが主で、触った所がその場で直せる。2ペインとシートの両方が使う。
 * 余白は置き場所の側が持ち、この部品は中身だけを描く。
 */
export function WordPanel({ wordSetId, wordId, variant, onClose, onDeleted }: WordPanelProps) {
  const { data, isPlaceholderData, isError, error, refetch, isFetching } = useWord(wordSetId, wordId)
  const completion = useCompletion(wordId)
  const { complete } = useCompletionStream()
  const { word, status: saveStatus, edit, retry } = useWordEdits(wordSetId, wordId, data?.data)
  const { data: wordSets } = useWordSets()
  const deleteWord = useDeleteWordWithUndo(wordSetId)
  const queryClient = useQueryClient()
  const toast = useToast()
  const { tryPlay } = useTtsPlayer()
  const mastered = useMastered(wordSetId)
  const [isMarking, setMarking] = useState(false)
  const [isSpeaking, setSpeaking] = useState(false)
  const [senseIndex, setSenseIndex] = useState(0)
  const [addedId, setAddedId] = useState<string | null>(null)
  const [rewriteIndex, setRewriteIndex] = useState<number | null>(null)
  // AI が一度でも書いた詳細は、項目と操作の場所を取ったままにする（書き終わりに下が跳ねない）
  const [held, setHeld] = useState(false)
  // 意味がまだ無い言葉に書き始めるときの id（書くたびに変わらないように持つ）
  const [firstSenseId] = useState(createId)

  // 削除されたら（この場でも、ほかの場所でも）閉じる
  const isRemoved = useHiddenWords().has(wordId)
  const leaveRef = useRef(onDeleted ?? onClose)
  leaveRef.current = onDeleted ?? onClose
  useEffect(() => {
    if (isRemoved) leaveRef.current()
  }, [isRemoved])

  const writing = isWriting(completion)
  const isPending = word?.completionStatus === 'pending'
  /** これから AI の文章が届く */
  const busy = writing || isPending
  if (busy && !held) setHeld(true)
  useEffect(() => {
    if (!busy) setRewriteIndex(null)
  }, [busy])
  const senseKeys = useSenseKeys()

  const closeButton = <IconButton label="詳細を閉じる" icon={<LuX />} onClick={onClose} className="-mr-3" />

  if (!word) {
    const isMissing = error instanceof ApiError && error.status === 404
    return (
      <div data-word-panel={variant}>
        <div className="flex justify-end pt-1">{closeButton}</div>
        {isError ? (
          <ErrorState
            title={isMissing ? 'この言葉は見つかりませんでした' : '言葉を読み込めませんでした'}
            description={isMissing ? '削除されたか、別のセットに入っています。' : undefined}
            onRetry={isMissing ? undefined : () => void refetch()}
            isRetrying={isFetching}
          />
        ) : (
          <SkeletonRegion className="space-y-3 pt-2">
            <Skeleton className="h-10 w-40" />
            <Skeleton className="h-6 w-full" />
            <Skeleton className="h-6 w-3/4" />
            <Skeleton className="h-24 w-full" />
          </SkeletonRegion>
        )}
      </div>
    )
  }

  const settings = parseFieldSettings(wordSets?.find((set) => set.id === wordSetId)?.settings)
  const fields: WordFieldKey[] = [...settings]
    .sort((a, b) => a.order - b.order)
    .filter((setting) => setting.visible)
    .map((setting) => setting.key)

  // 一覧の行を仮に見せている間と、AI が書いている間は直さない
  const editable = !isPlaceholderData && !writing
  const savedSenses: Array<SenseValues & { id?: string }> = isPlaceholderData ? (word.meanings ?? []) : word.meanings
  // 書いた分は、保存した姿が画面に届くまで重ねて見せ続ける（一度出た字を消さない）
  const isAhead =
    writing ||
    (completion?.phase === 'handedOff' && isPending) ||
    (completion?.phase === 'done' && isPlaceholderData)
  const senses: Array<SenseValues & { id?: string }> =
    isAhead && completion ? mergeWriting(savedSenses, completion.meanings, rewriteIndex) : savedSenses
  const selected = Math.min(senseIndex, Math.max(senses.length - 1, 0))
  const addedSense = addedId && !senses.some((sense) => sense.id === addedId) ? addedId : null
  const sense = addedSense ? {} : (senses[selected] ?? {})
  const senseId = addedSense ?? sense.id ?? firstSenseId
  const senseKey = senseKeys(addedSense, sense.id, selected)
  const canAddSense =
    editable && !isPending && !!senses[0]?.meaning && senses.length < MAX_SENSES && !addedSense
  const phonetic = sense.phonetic ?? ''
  /** 写真や場所を足せる */
  const canEditWord = editable && !isPending

  const speak = async () => {
    setSpeaking(true)
    const played = await tryPlay(word.text)
    setSpeaking(false)
    if (!played) toast.show({ id: 'tts', tone: 'danger', message: '発音を再生できませんでした' })
  }

  const changePhoto = (imageKey: string | null) => {
    const previous = word.imageKey
    edit(setWordField('imageKey', imageKey))
    // 保存できたら、使わなくなった写真を片付ける
    if (previous) {
      const store = editStoreFor(queryClient)
      void store.settled(wordId).then(() => {
        if (store.get(wordId)?.status === 'saved') void deleteImage(previous).catch(() => {})
      })
    }
  }

  const askAi = (prompt: string | null, rewrite: boolean) => {
    const slot = word.meanings[selected]?.slot
    setRewriteIndex(rewrite ? selected : null)
    complete(
      { setId: wordSetId, wordId, text: word.text },
      prompt,
      rewrite && slot ? [{ slot, fields: [...COMPLETABLE_FIELDS] }] : undefined,
    )
  }

  const collectedOn = new Date(word.createdAt).toLocaleDateString('ja-JP', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })

  return (
    <article data-word-panel={variant} data-word-id={wordId} className="pb-2">
      <header>
        <div className="flex items-start gap-1">
          <h2 className="@container min-w-0 flex-1">
            <EditableText
              label="言葉"
              value={word.text}
              required
              disabled={!editable || isPending}
              onSave={(value) => edit(setWordField('text', value))}
              // 長い言葉や一節は、画面を埋めないよう小さく組む
              className={cn('font-word leading-snug', word.text.length > 24 ? 'text-2xl' : 'text-[2rem]')}
            >
              <FitWord text={word.text} />
            </EditableText>
          </h2>
          <IconButton
            label="発音を聞く"
            icon={<LuVolume2 />}
            loading={isSpeaking}
            onClick={() => void speak()}
            className="mt-1"
          />
          <div className="mt-1">{closeButton}</div>
        </div>
        {phonetic || held ? (
          <p className="min-h-[1lh] text-sm text-ink-muted [overflow-wrap:anywhere]">{phonetic}</p>
        ) : null}
        <BrushStroke variant="divider" className="mt-2 text-ink/15" />
        <div className="mt-2 flex min-h-11 items-center gap-3">
          <button
            type="button"
            aria-pressed={word.isMastered}
            disabled={!editable || word.meanings.length === 0 || isMarking}
            onClick={() => {
              haptic(word.isMastered ? 'light' : 'success')
              setMarking(true)
              void mastered
                .toggle({ id: wordId, text: word.text }, !word.isMastered)
                .finally(() => setMarking(false))
            }}
            className={cn(
              'relative flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] transition-[transform,background-color,border-color,color] before:absolute before:inset-x-0 before:-inset-y-1 active:scale-[0.97] motion-reduce:active:scale-100 disabled:opacity-50',
              word.isMastered
                ? 'border-success/40 bg-success-soft text-success'
                : 'border-line-strong text-ink-muted lg:hover:bg-wash',
            )}
          >
            <LuCheck aria-hidden />
            覚えた
          </button>
          <SaveStatus status={saveStatus} writing={writing} onRetry={retry} />
        </div>
      </header>

      {/* 品詞か意味の切り替えを置く段。意味が増えても下が動かないよう、いつも同じ高さで置く */}
      <div className="mt-2 flex min-h-11 items-center gap-2">
        <div className="min-w-0 flex-1">
          {senses.length > 1 || addedSense ? (
            <SegmentedControl
              label="意味の切り替え"
              size="sm"
              value={String(addedSense ? senses.length : selected)}
              onChange={(value) => {
                setAddedId(null)
                setSenseIndex(Number(value))
              }}
              options={[...senses, ...(addedSense ? [{}] : [])].map((item: SenseValues, index) => ({
                value: String(index),
                label: item.partOfSpeech ? `${index + 1} ${item.partOfSpeech}` : `意味 ${index + 1}`,
              }))}
            />
          ) : (
            <div className="max-w-48">
              <EditableText
                key={senseKey}
                label="品詞"
                value={sense.partOfSpeech ?? ''}
                disabled={!editable || !sense.meaning}
                onSave={(value) => edit(setMeaningField(senseId, 'partOfSpeech', value))}
                className="text-[13px] text-ink-muted"
              >
                {sense.partOfSpeech || (editable && sense.meaning ? '品詞' : ' ')}
              </EditableText>
            </div>
          )}
        </div>
        {(canAddSense || (busy && !addedSense && senses.length < MAX_SENSES)) && (
          <Reveal show={canAddSense} className="-mr-3 shrink-0">
            <Button
              variant="ghost"
              size="sm"
              icon={<LuPlus aria-hidden />}
              className="text-ink-muted"
              onClick={() => setAddedId(createId())}
            >
              意味
            </Button>
          </Reveal>
        )}
      </div>

      <div className="mt-1" data-collectable>
        <InkSequence streaming={busy}>
          <SenseView
            // 意味を切り替えたら、書きかけの欄は持ち越さない
            key={senseKey}
            inkKey={senseKey}
            sense={sense}
            saved={savedSenses[selected]}
            // 意味が1つのときの品詞は、上の段で見せる
            showPartOfSpeech={senses.length > 1 || !!addedSense}
            fields={fields}
            writing={writing}
            busy={busy}
            reserve={held}
            editable={editable}
            onChange={(field, value) => {
              if (addedSense && !value) return
              edit(setMeaningField(senseId, field, value))
              if (addedSense) setSenseIndex(senses.length)
            }}
          />
        </InkSequence>
        {/* 一覧の行を仮に見せている間は、残りの欄が来ることを骨組みで伝える */}
        {isPlaceholderData && !held && (
          <SkeletonRegion className="mt-4 space-y-2">
            <Skeleton className="h-5 w-full" />
            <Skeleton className="h-5 w-2/3" />
          </SkeletonRegion>
        )}
        {addedSense && (
          <div className="mt-2">
            <Button variant="ghost" size="sm" onClick={() => setAddedId(null)}>
              足すのをやめる
            </Button>
          </div>
        )}
      </div>

      {word.completionStatus === 'failed' && !writing && (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-card bg-danger-soft px-4 py-2">
          <p className="text-sm text-danger">意味を書けませんでした</p>
          <Button variant="secondary" size="sm" onClick={() => askAi(null, false)}>
            もう一度
          </Button>
        </div>
      )}
      {isPending && !writing && (
        <p className="mt-3 flex items-center gap-2 text-[13px] text-ink-muted">
          <InkWaiting className="text-accent" />
          裏で書いています
        </p>
      )}

      {senses.length > 1 && !addedSense && (busy || (editable && word.meanings[selected])) && (
        <Reveal show={editable && !!word.meanings[selected]} className="mt-2">
          <Button
            variant="ghost"
            size="sm"
            className="-ml-4 text-ink-muted"
            onClick={() => {
              edit(removeMeaning(word.meanings[selected].id))
              setSenseIndex(0)
            }}
          >
            この意味を消す
          </Button>
        </Reveal>
      )}

      <div className="mt-6 space-y-3 border-t border-line pt-4">
        <Reveal show={!!word.imageKey || canEditWord}>
          <PhotoBlock
            imageKey={word.imageKey}
            // 添える前の場所は、使えない間も取っておく
            editable={word.imageKey ? canEditWord : canEditWord || held}
            onChange={changePhoto}
          />
        </Reveal>
        <Reveal show={!!word.locationLabel || canEditWord}>
          <Location
            value={word.locationLabel ?? ''}
            editable={canEditWord || (held && !word.locationLabel)}
            onSave={(value) => edit(setWordField('locationLabel', value || null))}
          />
        </Reveal>
        {(held || !isPlaceholderData) && (
          <Reveal show={!isPlaceholderData && !busy}>
            <AskAi
              busy={busy}
              canRewrite={!!word.meanings[selected]?.meaning && !addedSense}
              onFill={(prompt) => askAi(prompt, false)}
              onRewrite={(prompt) => askAi(prompt, true)}
            />
          </Reveal>
        )}
      </div>

      <footer className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-3">
        <p className="text-xs text-ink-muted">{collectedOn}に集めた</p>
        <Button
          variant="ghost"
          size="sm"
          icon={<LuTrash2 aria-hidden />}
          className="-mr-3 text-danger"
          // 閉じるのは、隠れたことを受ける上の effect（呼び出しを1回にする）
          onClick={() => deleteWord({ id: wordId, text: word.text })}
        >
          削除
        </Button>
      </footer>
    </article>
  )
}

/** 保存の様子。直していなければ何も出さない。場所は先に取り、下が動かないようにする */
function SaveStatus({
  status,
  writing,
  onRetry,
}: {
  status: 'saving' | 'saved' | 'error' | undefined
  writing: boolean
  onRetry: () => void
}) {
  // 保存できた知らせは、少しして引っ込める
  const [showSaved, setShowSaved] = useState(false)
  useEffect(() => {
    if (status !== 'saved') return setShowSaved(false)
    setShowSaved(true)
    const timer = setTimeout(() => setShowSaved(false), 2000)
    return () => clearTimeout(timer)
  }, [status])

  return (
    <div role="status" className="ml-auto flex min-w-0 items-center gap-2 text-xs text-ink-muted">
      {status === 'error' ? (
        <>
          <span className="text-danger">保存できていません</span>
          <Button variant="secondary" size="sm" onClick={onRetry}>
            もう一度
          </Button>
        </>
      ) : writing ? (
        <span>AI が書いています</span>
      ) : status === 'saving' ? (
        <>
          <InkWaiting className="text-accent" />
          保存中
        </>
      ) : showSaved ? (
        <span className="animate-ink-appear">保存しました</span>
      ) : null}
    </div>
  )
}

function Location({
  value,
  editable,
  onSave,
}: {
  value: string
  editable: boolean
  onSave: (value: string) => void
}) {
  const [isAdding, setAdding] = useState(false)
  // キーで書くのをやめたら、押したボタンへ焦点を戻す
  const returnRef = useRef(false)
  if (!value && !isAdding) {
    if (!editable) return null
    return (
      <div>
        <button
          ref={(element) => {
            if (!element || !returnRef.current) return
            returnRef.current = false
            element.focus({ preventScroll: true })
          }}
          type="button"
          onClick={() => setAdding(true)}
          className="relative inline-flex h-9 items-center gap-1.5 rounded-full border border-dashed border-line-strong px-3 text-[13px] text-ink-muted before:absolute before:inset-x-0 before:-inset-y-1 active:bg-wash lg:hover:bg-wash"
        >
          <LuMapPin aria-hidden />
          場所・メモを足す
        </button>
      </div>
    )
  }
  return (
    <div className="flex items-start gap-2">
      <LuMapPin aria-hidden className="mt-2 shrink-0 text-ink-muted" />
      <div className="min-w-0 flex-1 text-sm text-ink-soft">
        <EditableText
          label="場所・メモ"
          value={value}
          onSave={onSave}
          disabled={!editable}
          startEditing={isAdding}
          onDone={(byKey) => {
            returnRef.current = byKey
            setAdding(false)
          }}
        />
      </div>
    </div>
  )
}
