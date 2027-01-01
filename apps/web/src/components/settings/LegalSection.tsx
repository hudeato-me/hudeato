import { LuChevronRight } from 'react-icons/lu'
import { SettingsGroup } from './SettingsGroup'

export interface LegalPage {
    path: string
    label: string
}

export const LEGAL_PAGES: LegalPage[] = [
    { path: '/terms', label: '利用規約' },
    { path: '/privacy', label: 'プライバシーポリシー' },
]

export function LegalSection({ pages }: { pages: LegalPage[] }) {
    return (
        <SettingsGroup title="規約とプライバシー">
            {pages.map((page) => (
                <a
                    key={page.path}
                    href={page.path}
                    className="flex min-h-14 items-center justify-between gap-3 px-4 text-[15px] hover:bg-wash lg:px-5"
                >
                    {page.label}
                    <LuChevronRight aria-hidden className="text-ink-muted" />
                </a>
            ))}
        </SettingsGroup>
    )
}
