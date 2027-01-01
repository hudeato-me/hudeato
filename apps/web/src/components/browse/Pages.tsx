import type { WordMeaningDetail } from '@hudeato/schema'
import { LuMapPin, LuMaximize2, LuVolume2 } from 'react-icons/lu'
import { MasteredMark } from '~/components/list/MasteredMark'
import { InkText } from '~/components/motion/InkText'
import { Button } from '~/components/ui/Button'
import { IconButton } from '~/components/ui/IconButton'
import { InkWaiting } from '~/components/ui/InkWaiting'
import { inkPhrases, Phrases } from '~/components/ui/Phrases'
import { Skeleton } from '~/components/ui/Skeleton'
import { getImageUrl } from '~/hooks/use-image-upload'
import { cn } from '~/lib/cn'
import { FitWord } from '~/components/word/FitWord'

export interface BrowseEntry {
  id: string
  text: string
  isMastered: boolean
  meanings: WordMeaningDetail[]
  imageKey: string | null
  locationLabel: string | null
  /** writing は AI が書いている途中、empty は意味がまだ無い */
  state: 'loading' | 'ready' | 'writing' | 'empty' | 'error'
}

export interface PageActions {
  speak: (text: string) => void
  toggleMastered: (entry: BrowseEntry) => void
  openDetail: (entry: BrowseEntry) => void
  retry: () => void
}

const JAPANESE_SHORT = /^[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}ー々〆]{1,6}$/u

/** 言葉を紙いっぱいに書く。短い日本語は縦書き */
function BigWord({ text, className }: { text: string; className?: string }) {
  const vertical = JAPANESE_SHORT.test(text)
  const length = [...text].length
  return (
    <span
      className={cn(
        'block max-h-full max-w-full font-word leading-tight break-words',
        vertical
          ? '[writing-mode:vertical-rl] text-[clamp(2.5rem,9vh,4.5rem)] tracking-widest'
          : length > 24
            ? 'text-2xl text-center'
            : length > 11
              ? 'text-4xl text-center'
              : 'text-[clamp(2.75rem,5vw,4rem)] text-center',
        className,
      )}
    >
      {vertical ? text : <FitWord text={text} />}
    </span>
  )
}

function Place({ label, className }: { label: string; className?: string }) {
  return (
    <p className={cn('flex min-w-0 items-center justify-center gap-1.5 text-[13px] text-ink-muted', className)}>
      <LuMapPin aria-hidden className="shrink-0" />
      <span className="flex min-w-0">
        <span className="truncate">{label}</span>
        <span className="shrink-0">で出会った言葉</span>
      </span>
    </p>
  )
}

function Photo({ entry, className }: { entry: BrowseEntry; className?: string }) {
  return (
    <img
      src={getImageUrl(entry.imageKey!)}
      alt={`「${entry.text}」に添えた写真`}
      draggable={false}
      decoding="async"
      className={cn('w-full bg-paper-sunken object-cover', className)}
    />
  )
}

/** 見開きの左。写真があれば写真が主役、無ければ言葉そのもの */
export function LeftPage({ entry }: { entry: BrowseEntry }) {
  if (entry.imageKey) {
    return (
      <div className="flex h-full flex-col p-5">
        <Photo entry={entry} className="min-h-0 flex-1 rounded-field" />
        {entry.locationLabel && <Place label={entry.locationLabel} className="pt-3" />}
      </div>
    )
  }
  return (
    <div className="paper-grain flex h-full flex-col items-center p-10">
      <div className="flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden">
        <BigWord text={entry.text} />
      </div>
      {entry.locationLabel && <Place label={entry.locationLabel} className="w-full pt-3" />}
    </div>
  )
}

function Reading({ entry, actions }: { entry: BrowseEntry; actions: PageActions }) {
  const phonetic = entry.meanings.find((meaning) => meaning.phonetic)?.phonetic
  return (
    <div className="flex items-center gap-1">
      {phonetic && <p className="min-w-0 truncate text-sm text-ink-muted">{phonetic}</p>}
      <IconButton
        label={`${entry.text}の発音を聞く`}
        icon={<LuVolume2 />}
        onClick={() => actions.speak(entry.text)}
        className={cn(!phonetic && '-ml-3')}
      />
    </div>
  )
}

function Meanings({ entry, actions }: { entry: BrowseEntry; actions: PageActions }) {
  if (entry.state === 'loading') {
    return (
      <div aria-hidden="true" className="space-y-3">
        <Skeleton className="h-3.5 w-14" />
        <Skeleton className="h-5 w-4/5" />
        <Skeleton className="h-4 w-3/5" />
      </div>
    )
  }
  if (entry.state === 'error') {
    return (
      <div className="space-y-2">
        <p className="text-sm text-ink-muted">意味を読み込めませんでした。通信を確認してください。</p>
        <Button variant="secondary" size="sm" onClick={actions.retry}>
          再読み込み
        </Button>
      </div>
    )
  }
  if (entry.meanings.length === 0) {
    return entry.state === 'writing' ? (
      <p className="flex items-center gap-3 text-sm text-ink-muted">
        <InkWaiting className="w-8" />
        意味を書いています
      </p>
    ) : (
      <p className="text-sm text-ink-muted">意味はまだありません。「詳しく見る」から書き足せます。</p>
    )
  }
  return (
    <ol className="space-y-5">
      {entry.meanings.map((meaning) => (
        <li key={meaning.slot}>
          {meaning.partOfSpeech && <p className="mb-0.5 text-xs text-ink-muted">{meaning.partOfSpeech}</p>}
          <InkText
            text={meaning.meaning}
            streaming={entry.state === 'writing'}
            render={inkPhrases}
            className="block text-[17px] leading-relaxed"
          />
          {meaning.example && (
            <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
              <Phrases text={meaning.example} />
            </p>
          )}
        </li>
      ))}
    </ol>
  )
}

function Actions({ entry, actions }: { entry: BrowseEntry; actions: PageActions }) {
  return (
    <div className="flex items-center justify-between gap-2 border-t border-line pt-3">
      <Button
        variant="secondary"
        aria-pressed={entry.isMastered}
        haptic="medium"
        disabled={entry.state === 'loading' || entry.meanings.length === 0}
        onClick={() => actions.toggleMastered(entry)}
        icon={entry.isMastered ? <MasteredMark className="-mx-0.5" /> : undefined}
      >
        {entry.isMastered ? <span aria-hidden="true">覚えた</span> : '覚えた！'}
      </Button>
      <Button variant="ghost" icon={<LuMaximize2 aria-hidden />} onClick={() => actions.openDetail(entry)}>
        詳しく見る
      </Button>
    </div>
  )
}

/** 見開きの右。読みと意味 */
export function RightPage({ entry, actions }: { entry: BrowseEntry; actions: PageActions }) {
  return (
    <div className="flex h-full flex-col gap-3 px-10 pb-5 pt-8">
      <header>
        <h2 className="@container font-word text-[2rem] leading-snug break-words">
          <FitWord text={entry.text} />
        </h2>
        <Reading entry={entry} actions={actions} />
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <Meanings entry={entry} actions={actions} />
      </div>
      <Actions entry={entry} actions={actions} />
    </div>
  )
}

/** 1ページ表示。写真があれば上に大きく */
export function SinglePage({ entry, actions }: { entry: BrowseEntry; actions: PageActions }) {
  return (
    <div className={cn('flex h-full flex-col', !entry.imageKey && 'paper-grain')}>
      {entry.imageKey && <Photo entry={entry} className="h-[46%] shrink-0" />}
      <div className="flex min-h-0 flex-1 flex-col gap-3 px-5 pb-4 pt-4">
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {entry.imageKey ? (
            <h2 className="@container font-word text-[1.75rem] leading-snug break-words">
              <FitWord text={entry.text} />
            </h2>
          ) : (
            <div className="@container flex min-h-[46%] items-center justify-center py-6">
              <h2 className="min-w-0 max-w-full">
                <BigWord text={entry.text} />
              </h2>
            </div>
          )}
          {entry.locationLabel && <Place label={entry.locationLabel} className="mt-1 justify-start" />}
          <Reading entry={entry} actions={actions} />
          <div className="mt-2">
            <Meanings entry={entry} actions={actions} />
          </div>
        </div>
        <Actions entry={entry} actions={actions} />
      </div>
    </div>
  )
}
