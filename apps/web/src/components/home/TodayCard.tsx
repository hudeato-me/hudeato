import { Link } from '@tanstack/react-router'
import { LuPlus } from 'react-icons/lu'
import { BrushStroke } from '~/components/motion/BrushStroke'
import { Button, buttonClassName } from '~/components/ui/Button'
import { HapticOverlay } from '~/components/ui/haptic'
import { haptic } from '~/lib/haptic'
import { QUIZ_MIN_WORDS } from '~/lib/study/settings'

const dateLabel = new Intl.DateTimeFormat('ja-JP', { month: 'long', day: 'numeric', weekday: 'short' })

/**
 * ホームの最初に目に入る「今日やること」。
 * 復習の日が来た言葉を大きな数で出し、まだ解いていない言葉は分けて書く。
 * どちらかがあれば1タップで始められ、無ければ次にできることを出す
 */
export function TodayCard({
  setName,
  due,
  fresh,
  dueElsewhere,
  wordCount,
  streak,
  collectedToday,
  onCollect,
}: {
  setName: string
  /** 選んでいるセットで、復習の日が来た言葉の数 */
  due: number
  /** 選んでいるセットで、まだ一度も解いていない言葉の数 */
  fresh: number
  /** ほかのセットの復習の日が来た言葉の数 */
  dueElsewhere: number
  /** 選んでいるセットの言葉の数 */
  wordCount: number
  streak: number
  collectedToday: number
  onCollect: () => void
}) {
  return (
    <section
      aria-label="今日やること"
      className="rounded-card border border-line bg-paper-raised p-5 shadow-paper lg:p-6"
    >
      <p className="flex items-baseline justify-between gap-3 text-[13px] text-ink-muted">
        <span>{dateLabel.format(new Date())}</span>
        <span className="truncate">{setName}</span>
      </p>

      {due > 0 ? (
        <>
          <h2 className="mt-3 flex items-baseline gap-2">
            <span className="text-[3.25rem] leading-none tabular-nums">{due}</span>
            <span className="text-sm text-ink-muted">語が復習の日を迎えました</span>
          </h2>
          <BrushStroke variant="underline" drawOnMount className="mt-1 h-2.5 w-24 text-ink" />
          {fresh > 0 && <p className="mt-2 text-[13px] text-ink-muted">はじめて解く {fresh}語</p>}
          <div className="mt-4 flex flex-col gap-2">
            <StudyLink to="/cards" variant="primary">
              単語帳で復習する
            </StudyLink>
            <StudyLink to="/quiz" variant="secondary">
              4択クイズ
            </StudyLink>
          </div>
        </>
      ) : fresh > 0 ? (
        <>
          <h2 className="text-phrase mt-3 text-xl leading-relaxed">
            {/* 文節で折り返す */}
            <span className="inline-block">はじめて解く言葉が、</span>
            <span className="inline-block tabular-nums">{fresh}語あります</span>
          </h2>
          <BrushStroke variant="underline" drawOnMount className="mt-1 h-2.5 w-24 text-ink" />
          <div className="mt-4 flex flex-col gap-2">
            <StudyLink to="/cards" variant="primary">
              単語帳でめくる
            </StudyLink>
            {wordCount >= QUIZ_MIN_WORDS && (
              <StudyLink to="/quiz" variant="secondary">
                4択クイズ
              </StudyLink>
            )}
          </div>
        </>
      ) : wordCount > 0 ? (
        <>
          <h2 className="mt-3 text-lg">今日の復習は終わっています</h2>
          <p className="mt-1 text-[13px] text-ink-muted">
            新しい言葉を集めるか、集めた言葉をめくってみましょう。
          </p>
          <div className="mt-4 flex flex-col gap-2">
            <Button block icon={<LuPlus aria-hidden />} onClick={onCollect}>
              言葉を集める
            </Button>
            <StudyLink to="/cards" variant="secondary">
              単語帳をめくる
            </StudyLink>
          </div>
        </>
      ) : (
        <>
          <h2 className="mt-3 text-lg">最初の言葉を集めましょう</h2>
          <p className="mt-1 text-[13px] text-ink-muted">
            気になった言葉を書くだけで、意味と例文は AI が補います。
          </p>
          <div className="mt-4">
            <Button block icon={<LuPlus aria-hidden />} onClick={onCollect}>
              言葉を集める
            </Button>
          </div>
        </>
      )}

      {(streak > 0 || dueElsewhere > 0) && (
        <p className="mt-4 border-t border-line pt-3 text-[13px] text-ink-muted">
          {streak > 0 &&
            (collectedToday > 0
              ? `${streak}日つづけて集めています。今日は${collectedToday}語`
              : `${streak}日つづいています。今日も1語集めると${streak + 1}日になります`)}
          {dueElsewhere > 0 && (
            <span className="block">ほかのセットにも復習が{dueElsewhere}語あります</span>
          )}
        </p>
      )}
    </section>
  )
}

function StudyLink({
  to,
  variant,
  children,
}: {
  to: '/cards' | '/quiz'
  variant: 'primary' | 'secondary'
  children: string
}) {
  return (
    // 復習の日が来た言葉が、設定した範囲から漏れないようにする
    <Link to={to} search={{ review: true }} onClick={() => haptic('medium')} className={buttonClassName({ variant, block: true })}>
      {children}
      <HapticOverlay />
    </Link>
  )
}
