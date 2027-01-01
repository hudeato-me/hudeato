import { Kbd } from '~/components/ui/Kbd'
import { SettingsGroup, SettingsRow } from './SettingsGroup'

const GROUPS = [
    {
        title: 'どの画面でも',
        shortcuts: [
            { label: '言葉を集める', combos: ['n'] },
            { label: '言葉を探す', combos: ['mod+k'] },
            { label: '開いているものを閉じる', combos: ['escape'] },
        ],
    },
    {
        title: '一覧',
        shortcuts: [
            { label: '次の言葉・前の言葉', combos: ['j', 'k'] },
            { label: '言葉を開く', combos: ['enter'] },
        ],
    },
]

export function ShortcutsSection() {
    return (
        <>
            {GROUPS.map((group) => (
                <SettingsGroup key={group.title} title={group.title}>
                    {group.shortcuts.map((shortcut) => (
                        <SettingsRow key={shortcut.label} label={shortcut.label} className="min-h-14">
                            {shortcut.combos.map((combo) => (
                                <Kbd key={combo} combo={combo} />
                            ))}
                        </SettingsRow>
                    ))}
                </SettingsGroup>
            ))}
        </>
    )
}
