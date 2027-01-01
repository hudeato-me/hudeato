import { Kbd } from '~/components/ui/Kbd'
import { SHORTCUT_GROUPS } from '~/lib/shortcuts'
import { SettingsGroup, SettingsRow } from './SettingsGroup'

export function ShortcutsSection() {
    return (
        <>
            {SHORTCUT_GROUPS.map((group) => (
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
