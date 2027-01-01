import { createFileRoute, Link } from '@tanstack/react-router'
import { LuChevronRight, LuGalleryHorizontalEnd, LuListChecks } from 'react-icons/lu'
import { PageContainer, PageHeader } from '~/components/shell/Page'
import { HapticOverlay } from '~/components/ui/haptic'
import { useContentContext } from '~/lib/content-context'
import { haptic } from '~/lib/haptic'

export const Route = createFileRoute('/_content/study')({
    ssr: false,
    component: StudyPage,
})

const MODES = [
    { to: '/quiz', title: '4択クイズ', description: '選んで覚える、テンポの良い復習', icon: LuListChecks },
    { to: '/cards', title: '単語帳', description: 'スワイプでテンポよく振り返る', icon: LuGalleryHorizontalEnd },
] as const

function StudyPage() {
    // コンテキストから選択中の単語セット名を表示する
    const { selectedWordSetId, wordSets } = useContentContext()
    const selectedWordSetName = wordSets.find((s) => s.id === selectedWordSetId)?.name ?? ''

    return (
        <PageContainer>
            <PageHeader
                title="学習"
                description={selectedWordSetName ? `${selectedWordSetName} の言葉で学ぶ` : undefined}
            />
            <ul className="grid gap-3 lg:grid-cols-2">
                {MODES.map(({ to, title, description, icon: Icon }) => (
                    <li key={to}>
                        <Link
                            to={to}
                            onClick={() => haptic('medium')}
                            className="relative flex w-full items-center gap-4 rounded-card border border-line bg-paper-raised p-5 shadow-paper transition-[transform,background-color] hover:bg-paper-sunken active:scale-[0.98] motion-reduce:active:scale-100"
                        >
                            <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-accent-soft text-2xl text-accent">
                                <Icon aria-hidden />
                            </span>
                            <span className="min-w-0 flex-1">
                                <span className="block font-medium">{title}</span>
                                <span className="mt-0.5 block text-[13px] leading-snug text-ink-muted">{description}</span>
                            </span>
                            <LuChevronRight aria-hidden className="shrink-0 text-ink-muted" />
                            <HapticOverlay />
                        </Link>
                    </li>
                ))}
            </ul>
        </PageContainer>
    )
}
