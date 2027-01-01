// AI への書き直しの指示。直したい項目を選び、必要なら一言添える。
import {
  COMPLETABLE_FIELDS,
  COMPLETION_PROMPT_MAX_LENGTH,
  WORD_FIELDS,
  type CompletableField,
  type WordFieldKey,
  type WordRecompleteRequest,
} from '@hudeato/schema'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { haptics } from '~/lib/haptics'
import { colors, radius, space, TOUCH_TARGET } from '~/theme'
import { Button } from '~/ui/Button'
import { Icon } from '~/ui/Icon'
import { PressableScale } from '~/ui/PressableScale'
import { Text } from '~/ui/Text'
import { TextField } from '~/ui/TextField'

export function RewritePanel({
  fields,
  slots,
  onSubmit,
}: {
  fields: readonly WordFieldKey[]
  /** 書き直す意味の番号 */
  slots: readonly number[]
  onSubmit: (request: WordRecompleteRequest) => void
}) {
  const choices = fields.filter((field): field is CompletableField =>
    (COMPLETABLE_FIELDS as readonly string[]).includes(field),
  )
  const [isOpen, setOpen] = useState(false)
  const [prompt, setPrompt] = useState('')
  const [selected, setSelected] = useState<ReadonlySet<CompletableField>>(
    () => new Set(choices.filter((field) => field === 'meaning' || field === 'example')),
  )

  if (choices.length === 0) return null

  if (!isOpen) {
    return (
      <Button
        label="AI に指示して書き直す"
        variant="secondary"
        icon="edit-3"
        onPress={() => setOpen(true)}
      />
    )
  }

  const submit = () => {
    if (selected.size === 0) return
    setOpen(false)
    setPrompt('')
    onSubmit({
      prompt: prompt.trim() || null,
      targets: slots.map((slot) => ({ slot, fields: [...selected] })),
    })
  }

  return (
    <View style={styles.panel}>
      <TextField
        label="AI への指示"
        placeholder="例: もっとやさしい言葉で"
        value={prompt}
        onChangeText={setPrompt}
        maxLength={COMPLETION_PROMPT_MAX_LENGTH}
        returnKeyType="send"
        onSubmitEditing={submit}
        autoFocus
      />
      <View style={styles.fields}>
        <Text variant="caption" tone="muted">
          書き直す項目
        </Text>
        <View style={styles.chips}>
          {choices.map((field) => {
            const isOn = selected.has(field)
            return (
              <PressableScale
                key={field}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: isOn }}
                aria-checked={isOn}
                onPress={() => {
                  haptics.selection()
                  setSelected((current) => {
                    const next = new Set(current)
                    if (isOn) next.delete(field)
                    else next.add(field)
                    return next
                  })
                }}
                style={[styles.chip, isOn && styles.chipOn]}
              >
                {isOn && <Icon name="check" size={14} color={colors.paper} />}
                <Text variant="label" tone={isOn ? 'paper' : 'soft'}>
                  {WORD_FIELDS[field].label}
                </Text>
              </PressableScale>
            )
          })}
        </View>
      </View>
      <View style={styles.actions}>
        <Button label="やめる" variant="ghost" onPress={() => setOpen(false)} />
        <Button label="書き直す" disabled={selected.size === 0} onPress={submit} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  panel: {
    gap: space(3),
    padding: space(4),
    borderRadius: radius.card,
    backgroundColor: colors.paperSunken,
  },
  fields: { gap: space(2) },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(1.5),
    minHeight: TOUCH_TARGET,
    paddingHorizontal: space(4),
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    backgroundColor: colors.paperRaised,
  },
  chipOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: space(2) },
})
