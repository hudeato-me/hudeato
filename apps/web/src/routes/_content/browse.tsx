import { createFileRoute, Link } from '@tanstack/react-router'
import { LuGalleryVerticalEnd } from 'react-icons/lu'
import { PageContainer } from '~/components/shell/Page'
import { buttonClassName } from '~/components/ui/Button'
import { EmptyState } from '~/components/ui/EmptyState'
import { HapticOverlay } from '~/components/ui/haptic'

export const Route = createFileRoute('/_content/browse')({
    ssr: false,
    component: BrowsePage,
})

function BrowsePage() {
    return (
        <PageContainer width="narrow">
            <EmptyState
                headingLevel="h1"
                icon={<LuGalleryVerticalEnd />}
                title="眺める画面は準備中です"
                description="集めた言葉は、いまは一覧で読み返せます。"
                action={
                    <Link to="/list" className={buttonClassName()}>
                        一覧を見る
                        <HapticOverlay />
                    </Link>
                }
                className="pt-20"
            />
        </PageContainer>
    )
}
