import { Link } from '@tanstack/react-router'
import { LuChevronRight } from 'react-icons/lu'
import { publishedLegalPages } from '~/components/public/LegalLinks'
import { SettingsGroup } from './SettingsGroup'

export function LegalSection() {
    return (
        <SettingsGroup title="規約とプライバシー">
            {publishedLegalPages().map((page) => (
                <Link
                    key={page.to}
                    to={page.to}
                    className="flex min-h-14 items-center justify-between gap-3 px-4 text-[15px] hover:bg-wash lg:px-5"
                >
                    {page.label}
                    <LuChevronRight aria-hidden className="text-ink-muted" />
                </Link>
            ))}
        </SettingsGroup>
    )
}
