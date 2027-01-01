import { useCardAudioEnabled } from '~/hooks/cards/use-card-audio'
import { useMediaQuery } from '~/hooks/use-media-query'
import { useVoiceEnabled } from '~/hooks/use-tts'
import { setHapticsEnabled, useHapticsEnabled } from '~/lib/preferences'
import { SettingsGroup, SettingsRow } from './SettingsGroup'
import { Switch } from './Switch'

export function PreferenceSection() {
    const voice = useVoiceEnabled()
    const cardAudio = useCardAudioEnabled()
    const haptics = useHapticsEnabled()
    // 振動できるのは指で触る端末だけ
    const isTouch = useMediaQuery('(pointer: coarse)')

    return (
        <>
            <SettingsGroup title="音" description="この端末にだけ保存されます。">
                <SettingsRow label="クイズの音" description="言葉の読み上げと、正誤の効果音">
                    <Switch label="クイズの音" checked={voice.enabled} onChange={voice.toggle} />
                </SettingsRow>
                <SettingsRow label="単語帳の自動再生" description="カードをめくると発音します">
                    <Switch label="単語帳の自動再生" checked={cardAudio.enabled} onChange={cardAudio.toggle} />
                </SettingsRow>
            </SettingsGroup>
            {isTouch && (
                <SettingsGroup title="触覚">
                    <SettingsRow label="触覚フィードバック" description="操作に合わせて、端末が軽く震えます">
                        <Switch label="触覚フィードバック" checked={haptics} onChange={setHapticsEnabled} />
                    </SettingsRow>
                </SettingsGroup>
            )}
        </>
    )
}
