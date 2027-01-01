import { useNavigate } from '@tanstack/react-router'
import { LayoutGroup, motion } from 'motion/react'
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { LuCheck, LuLayers, LuPlus, LuSearch, LuSettings, LuX } from 'react-icons/lu'
import { WORD_TEXT_MAX_LENGTH } from '@hudeato/schema'
import { HapticOverlay } from '~/components/ui/haptic'
import { IconButton } from '~/components/ui/IconButton'
import { Kbd } from '~/components/ui/Kbd'
import { ModalLayer, useModalInstant } from '~/components/ui/ModalLayer'
import { InkWaiting } from '~/components/ui/InkWaiting'
import { useDebouncedValue } from '~/hooks/use-debounced-value'
import { useIsDesktop } from '~/hooks/use-media-query'
import { useSearchWords } from '~/hooks/use-words'
import { normalizeWordText } from '~/lib/capture/draft'
import { cn } from '~/lib/cn'
import { useContentContext } from '~/lib/content-context'
import { haptic } from '~/lib/haptic'
import { chromeTransition, DURATION, EASE_OUT, OFFSET, SPRING_SNAP, TRANSITION } from '~/lib/motion'
import { surfaceStack } from '~/lib/surface-history'
import { useCapture } from './capture-context'
import { NAV_ITEMS } from './nav-items'

const SEARCH_DEBOUNCE_MS = 150

// 大きさは変えず、出てくる向きから少しだけ動かす。キーボードで開けば動かさない
const panelVariants = {
  closed: (motionStyle: PanelMotion) => ({ opacity: 0, y: motionStyle.from }),
  open: ({ instant }: PanelMotion) => ({
    opacity: 1,
    y: 0,
    transition: instant ? TRANSITION.instant : { duration: DURATION.paletteEnter, ease: EASE_OUT },
  }),
  exit: ({ instant, from }: PanelMotion) => ({
    opacity: 0,
    y: from / 2,
    transition: instant ? TRANSITION.instant : TRANSITION.exit,
  }),
}

interface PanelMotion {
  instant: boolean
  from: number
}

interface Command {
  id: string
  group: string
  content: ReactNode
  /** from は、選んだ行の言葉の場所（紙片の出発点） */
  run: (from: DOMRect | null) => void
}

/** 言葉を探す・操作する・セットを切り替える。無い言葉はそのまま集められる */
export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <ModalLayer
      open={open}
      onClose={onClose}
      aria-label="検索と操作"
      className="items-stretch justify-center lg:items-start lg:px-6 lg:pt-[12vh]"
    >
      <PalettePanel onClose={onClose} />
    </ModalLayer>
  )
}

const matchesQuery = (label: string, query: string) =>
  normalizeWordText(label).includes(normalizeWordText(query))

function PalettePanel({ onClose }: { onClose: () => void }) {
  const listId = useId()
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const { openCapture, collectNow, openWord } = useCapture()
  const { selectedWordSetId, wordSets, selectWordSet, openCreateSet } = useContentContext()
  const navigate = useNavigate()
  const isDesktop = useIsDesktop()
  const instant = useModalInstant()
  const panelMotion = { instant, from: isDesktop ? -OFFSET.palette : OFFSET.palette }
  const trimmed = query.trim()
  const debounced = useDebouncedValue(trimmed, SEARCH_DEBOUNCE_MS)

  const { data, isError } = useSearchWords(
    selectedWordSetId ?? '',
    debounced,
    !!selectedWordSetId && debounced.length > 0,
  )
  const isSearching =
    !!trimmed && !!selectedWordSetId && !isError && (!data || debounced !== trimmed)
  // 次の結果が届くまでは、前の結果のうち当てはまるものを見せて、行が出たり消えたりしないようにする
  const lastResultsRef = useRef<NonNullable<typeof data>>([])
  if (data) lastResultsRef.current = data
  const words = !trimmed
    ? []
    : data && debounced === trimmed
      ? data
      : lastResultsRef.current.filter((item) => matchesQuery(item.text, trimmed))

  // 閉じてから移る（開いている面の「戻る」用の項目と混ざらないように）
  const go = (to: string) => () => surfaceStack().afterAllClosed(() => void navigate({ to }))

  const wordCommands: Command[] = words.map((item) => ({
    id: `word:${item.id}`,
    group: '言葉',
    run: () => openWord(item.id),
    content: (
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className="truncate font-word text-lg">{item.text}</span>
          {item.meanings[0]?.partOfSpeech && (
            <span className="shrink-0 text-xs text-ink-muted">{item.meanings[0].partOfSpeech}</span>
          )}
          {item.isMastered && <span className="shrink-0 text-xs text-success">覚えた</span>}
        </span>
        <span className="block truncate text-[13px] text-ink-muted">
          {item.meanings[0]?.meaning ?? '意味はまだありません'}
        </span>
      </span>
    ),
  }))

  const action = (id: string, label: string, icon: ReactNode, run: () => void, trailing?: ReactNode) => ({
    label,
    command: {
      id,
      group: '操作',
      run,
      content: (
        <>
          <span aria-hidden className="shrink-0 text-lg text-ink-muted">
            {icon}
          </span>
          <span className="min-w-0 flex-1 truncate text-sm">{label}</span>
          {trailing}
        </>
      ),
    } satisfies Command,
  })

  const actions = [
    action('capture', '言葉を集める', <LuPlus />, () => openCapture(), <Kbd combo="n" />),
    ...Object.values(NAV_ITEMS).map((item) => action(item.to, `${item.label}を開く`, <item.icon />, go(item.to))),
    action('settings', '設定を開く', <LuSettings />, go('/settings')),
    action('new-set', '新しいセットを作る', <LuLayers />, openCreateSet),
  ]
  const sets = wordSets.map((set) => ({
    label: set.name,
    command: {
      id: `set:${set.id}`,
      group: 'セット',
      run: () => selectWordSet(set.id),
      content: (
        <>
          <span aria-hidden className="shrink-0 text-lg text-ink-muted">
            <LuLayers />
          </span>
          <span className="min-w-0 flex-1 truncate text-sm">{set.name}</span>
          {set.id === selectedWordSetId && <LuCheck aria-label="選択中" className="shrink-0 text-accent" />}
        </>
      ),
    } satisfies Command,
  }))

  // 同じ言葉を集めていれば、集め直す選択肢は出さない
  const hasExactMatch = words.some((item) => normalizeWordText(item.text) === normalizeWordText(trimmed))
  const canCollect = !!trimmed && !hasExactMatch
  const collectCommand: Command[] = canCollect
    ? [
        {
          id: 'collect',
          group: '集める',
          // そのまま集める。長すぎる文章は、入力欄で言葉を選び直してもらう
          run: (from) => {
            if (from && trimmed.length <= WORD_TEXT_MAX_LENGTH) {
              collectNow({ text: trimmed }, { from }, { undoable: true })
            } else openCapture({ text: trimmed })
          },
          content: (
            <>
              <LuPlus aria-hidden className="shrink-0 text-lg text-accent" />
              <span className="min-w-0 flex-1 truncate text-sm">
                「<span data-collect-word="" className="font-word text-base">{trimmed}</span>」を集める
              </span>
              <span className="hidden shrink-0 items-center gap-1 text-xs text-ink-muted lg:flex">
                <Kbd>Shift</Kbd>
                <Kbd>Enter</Kbd>
                で書き足す
              </span>
            </>
          ),
        },
      ]
    : []

  // 操作やセットの名前を打っていれば、そのまま Enter で実行できるよう「集める」より上に置く
  const commands: Command[] = trimmed
    ? [
        ...wordCommands,
        ...[...actions, ...sets].filter((item) => matchesQuery(item.label, trimmed)).map((item) => item.command),
        ...collectCommand,
      ]
    : [...actions, ...sets].map((item) => item.command)
  const currentIndex = Math.min(activeIndex, Math.max(commands.length - 1, 0))
  const optionId = (index: number) => `${listId}-${index}`

  useEffect(() => {
    document.getElementById(`${listId}-${currentIndex}`)?.scrollIntoView({ block: 'nearest' })
  }, [listId, currentIndex])

  const choose = (index: number) => {
    const command = commands[index]
    if (!command) return
    // 閉じる前に、紙片の出発点を測る
    const from = document.getElementById(optionId(index))?.querySelector('[data-collect-word]')?.getBoundingClientRect()
    // 集めるときの触覚は、集める側が鳴らす
    if (command.id !== 'collect') haptic('medium')
    onClose()
    command.run(from ?? null)
  }

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (commands.length === 0) return
      const step = event.key === 'ArrowDown' ? 1 : -1
      setActiveIndex((currentIndex + step + commands.length) % commands.length)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      if (event.shiftKey && canCollect) {
        onClose()
        openCapture({ text: trimmed })
      } else choose(currentIndex)
    } else if (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault()
      onClose()
    }
  }

  return (
    <motion.div
      variants={panelVariants}
      custom={panelMotion}
      // スマホは入力欄を親指の届く下に置く
      className="relative flex min-h-0 w-full flex-col-reverse bg-paper lg:max-h-[70vh] lg:max-w-[560px] lg:flex-col lg:self-start lg:overflow-hidden lg:rounded-card lg:shadow-overlay"
    >
      <div className="flex shrink-0 items-center gap-1 border-t border-line px-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] pt-3 lg:border-b lg:border-t-0 lg:pb-3">
        <div className="relative flex min-w-0 flex-1 items-center">
          <LuSearch aria-hidden className="pointer-events-none absolute left-4 text-ink-muted" />
          <input
            data-autofocus
            type="search"
            role="combobox"
            aria-label="言葉と操作を検索"
            aria-expanded={commands.length > 0}
            aria-controls={listId}
            aria-activedescendant={commands.length > 0 ? optionId(currentIndex) : undefined}
            aria-autocomplete="list"
            enterKeyHint="search"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="言葉・操作・セットを検索"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setActiveIndex(0)
            }}
            onKeyDown={handleKeyDown}
            className="h-12 w-full rounded-full bg-wash pl-11 pr-14 text-base outline-none focus-visible:ring-2 focus-visible:ring-accent/60 [&::-webkit-search-cancel-button]:hidden"
          />
          {isSearching && (
            <span role="status" className="pointer-events-none absolute right-4 flex text-accent">
              <InkWaiting />
              <span className="sr-only">検索しています</span>
            </span>
          )}
        </div>
        <IconButton label="検索を閉じる" icon={<LuX />} onClick={onClose} />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-3 pt-[max(env(safe-area-inset-top),0.75rem)] lg:pt-2">
        {/* スマホは結果を入力欄の側（下）に寄せる。件数が多ければ上へ伸びてスクロールする */}
        <div className="flex min-h-full flex-col justify-end">
          {isError && (
            <p role="alert" className="px-4 py-3 text-sm text-danger">
              言葉を検索できませんでした。通信環境を確認して、もう一度お試しください。
            </p>
          )}
          <LayoutGroup id={`palette-${debounced}`}>
            <ul id={listId} role="listbox" aria-label="結果">
              {commands.map((command, index) => (
                <li key={command.id} role="presentation">
                  {command.group !== commands[index - 1]?.group && command.group !== '集める' && (
                    <p aria-hidden="true" className="px-4 pb-1 pt-3 text-xs text-ink-muted">
                      {command.group}
                    </p>
                  )}
                  <button
                    type="button"
                    id={optionId(index)}
                    role="option"
                    aria-selected={index === currentIndex}
                    tabIndex={-1}
                    onPointerMove={(event) => {
                      if (event.pointerType === 'mouse') setActiveIndex(index)
                    }}
                    onClick={() => choose(index)}
                    className={cn(
                      'relative isolate flex w-full items-center gap-3 rounded-control px-4 py-2.5 text-left active:bg-wash',
                      command.group === '言葉' ? 'min-h-14' : 'min-h-11',
                    )}
                  >
                    {/* 選んでいる行の下を滑る面（広い画面だけ）。検索語が変わったら滑らせずに置き直す */}
                    {index === currentIndex && (
                      <motion.span
                        layoutId="palette-active"
                        aria-hidden="true"
                        transition={chromeTransition(SPRING_SNAP)}
                        className="absolute inset-0 -z-10 hidden rounded-control bg-wash lg:block"
                      />
                    )}
                    {command.content}
                    <HapticOverlay />
                  </button>
                </li>
              ))}
            </ul>
          </LayoutGroup>
          {trimmed && !isSearching && commands.length === 0 && (
            <p className="px-4 py-8 text-center text-sm text-ink-muted">見つかりませんでした</p>
          )}
        </div>
      </div>
    </motion.div>
  )
}
