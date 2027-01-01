import { LuExternalLink } from 'react-icons/lu'
import { buttonClassName } from '~/components/ui/Button'
import { Kbd } from '~/components/ui/Kbd'
import { SettingsGroup, SettingsRow } from './SettingsGroup'

export function ExtensionSection({ storeUrl }: { storeUrl: string }) {
    return (
        <>
            <SettingsGroup title="ブラウザ拡張">
                <div className="px-4 py-4 lg:px-5">
                    <p className="text-phrase text-sm leading-relaxed text-ink-soft">
                        読んでいるページで言葉を選ぶだけで、意味と一緒に集められます。
                    </p>
                    <a
                        href={storeUrl}
                        target="_blank"
                        rel="noreferrer"
                        className={buttonClassName({ className: 'mt-4' })}
                    >
                        拡張機能を追加する
                        <LuExternalLink aria-hidden />
                    </a>
                </div>
                <SettingsRow label="選んだ言葉を集める">
                    <Kbd combo="alt+shift+h" />
                </SettingsRow>
            </SettingsGroup>
        </>
    )
}
