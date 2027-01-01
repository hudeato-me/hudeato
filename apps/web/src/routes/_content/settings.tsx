import { createFileRoute, Link } from '@tanstack/react-router'
import { LuSettings } from 'react-icons/lu'
import { PageContainer } from '~/components/shell/Page'
import { buttonClassName } from '~/components/ui/Button'
import { EmptyState } from '~/components/ui/EmptyState'
import { HapticOverlay } from '~/components/ui/haptic'

export const Route = createFileRoute('/_content/settings')({
    ssr: false,
    component: SettingsPage,
})

function SettingsPage() {
    return (
        <PageContainer width="narrow">
            <EmptyState
                headingLevel="h1"
                icon={<LuSettings />}
                title="設定は準備中です"
                description="セットごとの設定は、セットの一覧から開けます。"
                action={
                    <Link to="/dashboard" className={buttonClassName()}>
                        ホームへ戻る
                        <HapticOverlay />
                    </Link>
                }
                className="pt-20"
            />
        </PageContainer>
    )
}
