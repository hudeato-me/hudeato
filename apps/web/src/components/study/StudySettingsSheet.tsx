import { useRef, type ReactNode } from 'react'
import { Button } from '~/components/ui/Button'
import { Kbd } from '~/components/ui/Kbd'
import { SegmentedControl, type SegmentOption } from '~/components/ui/SegmentedControl'
import { Sheet } from '~/components/ui/Sheet'
import { useCardAudioEnabled } from '~/hooks/cards/use-card-audio'
import { useVoiceEnabled } from '~/hooks/use-tts'
import { useStudySettings, updateStudySettings } from '~/lib/study/settings'

export type StudyMode = 'quiz' | 'cards'

const DIRECTIONS = [
    { value: 'wordToMeaning', label: '言葉 → 意味' },
    { value: 'meaningToWord', label: '意味 → 言葉' },
] as const

const ON_OFF = [
    { value: 'on', label: 'あり' },
    { value: 'off', label: 'なし' },
] as const

const numberOptions = (values: number[], unit: string): SegmentOption<string>[] =>
    values.map((value) => ({ value: String(value), label: `${value}${unit}` }))

/** 出題の設定。選んだ内容はすぐ覚える */
export function StudySettingsSheet({
    mode,
    onClose,
    onStart,
}: {
    mode: StudyMode | null
    onClose: () => void
    onStart: (mode: StudyMode) => void
}) {
    const settings = useStudySettings()
    const voice = useVoiceEnabled()
    const cardAudio = useCardAudioEnabled()
    // 閉じる動きの間も中身を保つ
    const lastModeRef = useRef<StudyMode>(mode ?? 'quiz')
    if (mode) lastModeRef.current = mode
    const shown = lastModeRef.current

    return (
        <Sheet
            open={mode !== null}
            onClose={onClose}
            title={shown === 'quiz' ? '4択クイズの設定' : '単語帳の設定'}
            footer={
                <Button
                    size="lg"
                    block
                    haptic="medium"
                    onClick={() => {
                        onClose()
                        onStart(shown)
                    }}
                >
                    {shown === 'quiz' ? 'この設定で解く' : 'この設定でめくる'}
                </Button>
            }
        >
            <div className="space-y-5 pt-2">
                {shown === 'quiz' ? (
                    <>
                        <Field label="出す言葉">
                            <SegmentedControl
                                block
                                label="出す言葉"
                                options={[
                                    { value: 'all', label: 'すべて' },
                                    { value: 'unanswered', label: 'まだ覚えていない' },
                                ]}
                                value={settings.quiz.scope}
                                onChange={(scope) => updateStudySettings('quiz', { scope })}
                            />
                        </Field>
                        <Field label="向き">
                            <SegmentedControl
                                block
                                label="向き"
                                options={DIRECTIONS}
                                value={settings.quiz.direction}
                                onChange={(direction) => updateStudySettings('quiz', { direction })}
                            />
                        </Field>
                        <Field label="問題の数">
                            <SegmentedControl
                                block
                                label="問題の数"
                                options={numberOptions([5, 10, 20], '問')}
                                value={String(settings.quiz.count)}
                                onChange={(count) => updateStudySettings('quiz', { count: Number(count) })}
                            />
                        </Field>
                        <Field label="1問の時間">
                            <SegmentedControl
                                block
                                label="1問の時間"
                                options={numberOptions([10, 20, 30], '秒')}
                                value={String(settings.quiz.timeLimit)}
                                onChange={(value) =>
                                    updateStudySettings('quiz', { timeLimit: Number(value) as 10 | 20 | 30 })
                                }
                            />
                        </Field>
                        <Field label="発音と効果音">
                            <SegmentedControl
                                block
                                label="発音と効果音"
                                options={ON_OFF}
                                value={voice.enabled ? 'on' : 'off'}
                                onChange={voice.toggle}
                            />
                        </Field>
                    </>
                ) : (
                    <>
                        <Field label="めくる言葉">
                            <SegmentedControl
                                block
                                label="めくる言葉"
                                options={[
                                    { value: 'all', label: 'すべて' },
                                    { value: 'unmastered', label: 'まだ覚えていない' },
                                ]}
                                value={settings.cards.scope}
                                onChange={(scope) => updateStudySettings('cards', { scope })}
                            />
                        </Field>
                        <Field label="向き">
                            <SegmentedControl
                                block
                                label="向き"
                                options={DIRECTIONS}
                                value={settings.cards.direction}
                                onChange={(direction) => updateStudySettings('cards', { direction })}
                            />
                        </Field>
                        <Field label="発音の自動再生">
                            <SegmentedControl
                                block
                                label="発音の自動再生"
                                options={ON_OFF}
                                value={cardAudio.enabled ? 'on' : 'off'}
                                onChange={cardAudio.toggle}
                            />
                        </Field>
                        <p className="hidden flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted lg:flex">
                            <span><Kbd combo="arrowleft" /> まだ</span>
                            <span><Kbd combo="arrowright" /> 覚えた</span>
                            <span><Kbd>Space</Kbd> 裏返す</span>
                            <span><Kbd>Z</Kbd> 戻す</span>
                        </p>
                    </>
                )}
            </div>
        </Sheet>
    )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="space-y-2">
            <p aria-hidden="true" className="px-1 text-[13px] text-ink-muted">
                {label}
            </p>
            {children}
        </div>
    )
}
