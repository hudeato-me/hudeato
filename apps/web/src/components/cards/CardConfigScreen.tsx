import { motion } from 'motion/react'
import { SPRING_SNAP } from '~/lib/motion'
import { Button } from '~/components/ui/Button'
import { SegmentedControl } from '~/components/ui/SegmentedControl'
import { useCardAudioEnabled } from '~/hooks/cards/use-card-audio'
import { haptic } from '~/lib/haptic'
import type { CardScope } from '~/types'

interface CardConfigScreenProps {
    scope: CardScope
    onScopeChange: (scope: CardScope) => void
    onStart: () => void
    isLoading: boolean
    // デッキが0件だったときの丁寧な空状態（scopeごとに文言を出し分ける）
    emptyState: CardScope | null
    onSwitchToAll: () => void
    hasError: boolean
}

// 単語帳の開始画面。範囲を選んで大きなボタンで始める（設定は最小限に保つ）。
export function CardConfigScreen({
    scope,
    onScopeChange,
    onStart,
    isLoading,
    emptyState,
    onSwitchToAll,
    hasError,
}: CardConfigScreenProps) {
    // カード上の音量ボタンと同じ状態（表裏共通）
    const { enabled: audioEnabled, toggle: toggleAudio } = useCardAudioEnabled()

    return (
        <div className="space-y-8">
            <section className="space-y-3">
                <div className="text-sm text-ink-muted px-1">出題範囲</div>
                <SegmentedControl
                    label="出題範囲"
                    block
                    options={[
                        { value: 'all' as const, label: 'すべて' },
                        { value: 'unmastered' as const, label: '未習得' },
                    ]}
                    value={scope}
                    onChange={onScopeChange}
                />
            </section>

            <section className="space-y-3">
                <div className="text-sm text-ink-muted px-1">音声</div>
                <div className="w-full rounded-[14px] border border-line bg-white px-4 py-3.5 flex items-center justify-between">
                    <span className="text-[15px] text-ink-soft">発音を自動再生</span>
                    <button
                        type="button"
                        role="switch"
                        aria-checked={audioEnabled}
                        aria-label="発音を自動再生"
                        onClick={() => {
                            haptic('light')
                            toggleAudio()
                        }}
                        className={`w-11 h-6 rounded-full p-0.5 flex items-center transition-colors ${
                            audioEnabled ? 'bg-ink' : 'bg-wash-strong'
                        }`}
                    >
                        <motion.span
                            layout
                            transition={SPRING_SNAP}
                            className="w-5 h-5 rounded-full bg-white shadow-sm"
                            style={{ marginLeft: audioEnabled ? 'auto' : 0 }}
                        />
                    </button>
                </div>
            </section>

            {emptyState === 'unmastered' && (
                <div className="rounded-[14px] bg-success-soft border border-success-soft p-4 text-center space-y-2">
                    <p className="text-[14px] text-success leading-snug">
                        未習得の言葉はありません。ぜんぶ覚えています
                    </p>
                    <button
                        type="button"
                        onClick={onSwitchToAll}
                        className="text-[13px] font-medium text-accent active:opacity-60 transition-opacity"
                    >
                        すべてのカードで復習する
                    </button>
                </div>
            )}
            {emptyState === 'all' && (
                <div className="rounded-[14px] bg-wash border border-line p-4 text-center">
                    <p className="text-[14px] text-ink-muted leading-snug">
                        カードにする言葉がまだありません。まず言葉を登録してください
                    </p>
                </div>
            )}
            {hasError && (
                <div className="rounded-[14px] bg-danger-soft border border-danger-soft p-4 text-center">
                    <p className="text-[14px] text-danger leading-snug">
                        カードの取得に失敗しました。もう一度お試しください
                    </p>
                </div>
            )}

            <Button
                size="lg"
                block
                loading={isLoading}
                loadingLabel="カードを準備中..."
                haptic={false}
                onClick={onStart}
            >
                単語帳を始める
            </Button>
        </div>
    )
}
