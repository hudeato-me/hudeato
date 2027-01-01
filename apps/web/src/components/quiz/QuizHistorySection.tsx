import { useQuizSessions } from '~/hooks/use-quiz'
import { haptic } from '~/lib/haptic'
import type { QuizSessionSummary } from '~/types'

interface QuizHistorySectionProps {
    wordSetId: string
    onSelect: (sessionId: string) => void
}

const SCOPE_LABEL: Record<QuizSessionSummary['scope'], string> = {
    all: 'すべて',
    unanswered: '未習得',
}

const DIRECTION_LABEL: Record<QuizSessionSummary['direction'], string> = {
    wordToMeaning: '言葉 → 意味',
    meaningToWord: '意味 → 言葉',
}

// クイズ開始画面の履歴セクション（見出しなしのカードリストのみ）。
// 0件・未読み込みのときはセクションごと非表示にする。
export function QuizHistorySection({ wordSetId, onSelect }: QuizHistorySectionProps) {
    const { data: sessions, isLoading } = useQuizSessions(wordSetId)

    if (isLoading) {
        return (
            <section className="space-y-2 animate-pulse">
                <div className="h-[74px] w-full bg-wash rounded-3xl" />
                <div className="h-[74px] w-full bg-wash rounded-3xl" />
            </section>
        )
    }

    if (!sessions || sessions.length === 0) return null

    return (
        <section className="space-y-2">
            {sessions.map((session) => (
                <QuizSessionCard key={session.id} session={session} onClick={() => onSelect(session.id)} />
            ))}
        </section>
    )
}

function QuizSessionCard({ session, onClick }: { session: QuizSessionSummary; onClick: () => void }) {
    return (
        <button
            type="button"
            onClick={() => {
                haptic('medium')
                onClick()
            }}
            className="w-full text-left rounded-3xl border border-line bg-paper-sunken backdrop-blur-xl px-5 py-4 flex items-center justify-between gap-3 transition-colors hover:bg-wash active:bg-wash-strong focus:outline-none focus:ring-2 focus:ring-accent/50"
        >
            <div className="min-w-0">
                <div className="text-[1.25rem] leading-tight font-medium text-ink">
                    {session.correctCount}
                    <span className="text-ink-muted text-[0.95rem]"> / {session.totalCount}</span>
                </div>
                <p className="text-ink-muted text-[12px] mt-1 truncate">
                    {SCOPE_LABEL[session.scope]} ・ {DIRECTION_LABEL[session.direction]} ・ {session.timeLimitSeconds}秒
                </p>
            </div>
        </button>
    )
}
