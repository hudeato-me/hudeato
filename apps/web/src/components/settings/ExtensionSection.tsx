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
                        読んでいるページの言葉を選んで、右クリックの<span className="whitespace-nowrap">「〜を集める」</span>
                        {'。'}意味がその場で書かれ、出会った一文とページも一緒に残ります。パソコンの Chrome と Edge で使えます。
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
                <SettingsRow label="選んだ言葉を集める" description="キーは拡張機能の設定で変えられます">
                    <Kbd combo="alt+shift+h" />
                </SettingsRow>
                <SettingsRow
                    label="選んだ言葉のそばにボタンを出す"
                    description="はじめは切になっています。ツールバーの hudeato のアイコンから入れられます"
                />
            </SettingsGroup>
        </>
    )
}
