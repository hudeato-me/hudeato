import { LuMapPin } from 'react-icons/lu'
import { cn } from '~/lib/cn'

// 集めた言葉が紙の上に置かれている様子。場所と一緒に残るという使い方を、見て分かるようにする。
// 飾りなので読み上げない

const SLIPS = [
  {
    word: 'serendipity',
    meaning: '思いがけず良いものに出会うこと',
    place: '旅先の古書店で',
    position: 'right-0 top-6 w-64 rotate-[3deg]',
  },
  {
    word: '花筏',
    meaning: '水面に散った桜の花びらが、連なって流れる様子',
    place: '四月の川沿いで',
    position: 'bottom-4 left-0 w-64 rotate-[-4deg]',
  },
]

const STRAY_WORDS = [
  { word: '邂逅', position: 'left-6 top-2 text-3xl' },
  { word: 'petrichor', position: 'left-2 top-40 text-xl' },
  { word: '面映ゆい', position: 'right-4 bottom-36 text-2xl' },
  { word: 'resilient', position: 'right-16 bottom-2 text-lg' },
  { word: '薫風', position: 'left-1/2 top-0 text-xl' },
]

function Slip({ word, meaning, place, className }: {
  word: string
  meaning: string
  place: string
  className?: string
}) {
  return (
    <div className={cn('paper-grain rounded-card border border-line bg-paper-raised p-5 shadow-paper', className)}>
      <p className="font-word text-2xl leading-snug">{word}</p>
      <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">{meaning}</p>
      <p className="mt-3 flex items-center gap-1.5 text-xs text-ink-muted">
        <LuMapPin />
        {place}
      </p>
    </div>
  )
}

/** 中心に置く1枚。スマホではこれだけを見せる */
export function FeaturedSlip({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'paper-grain rounded-card border border-line bg-paper-raised px-7 py-6 shadow-[0_1px_0_#fff,0_2px_0_#e3dfd5,0_4px_0_#fbfaf6,0_5px_0_#e3dfd5,0_10px_24px_rgb(29_28_26_/_0.08)]',
        className,
      )}
    >
      <p className="text-xs tracking-[0.3em] text-ink-muted">こもれび</p>
      <p className="mt-1 font-brush text-[2.75rem] leading-tight">木漏れ日</p>
      <p className="mt-2 text-sm leading-relaxed text-ink-soft">木の葉の間からもれてくる日の光</p>
      <p className="mt-4 flex items-center gap-1.5 border-t border-line pt-3 text-xs text-ink-muted">
        <LuMapPin />
        いつもの遊歩道で
      </p>
    </div>
  )
}

export function WordCollage({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn('relative h-[30rem] w-full max-w-[34rem] select-none', className)}>
      {STRAY_WORDS.map((stray) => (
        <span key={stray.word} className={cn('absolute font-word text-ink-muted', stray.position)}>
          {stray.word}
        </span>
      ))}
      {SLIPS.map((slip) => (
        <Slip key={slip.word} {...slip} className={cn('absolute', slip.position)} />
      ))}
      <FeaturedSlip className="absolute left-1/2 top-1/2 w-72 -translate-x-1/2 -translate-y-1/2 rotate-[-1deg]" />
    </div>
  )
}
