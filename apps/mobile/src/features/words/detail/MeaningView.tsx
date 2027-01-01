// 意味1件。セットの設定で表示にした項目だけを、その順に出す。
import { WORD_FIELDS, type PartialGeneratedMeaning, type WordFieldKey } from '@hudeato/schema'
import { Linking, StyleSheet, View } from 'react-native'
import { haptics } from '~/lib/haptics'
import { colors, radius, space, TOUCH_TARGET } from '~/theme'
import { PressableScale } from '~/ui/PressableScale'
import { Text } from '~/ui/Text'
import { DraftLines } from '../DraftLines'
import { InkText } from '../InkText'
import { SelectableText } from './SelectableText'

export type MeaningValues = PartialGeneratedMeaning & { source?: string | null }

type MeaningViewProps = {
  meaning: MeaningValues
  fields: readonly WordFieldKey[]
  /** 意味が2件以上あるときの番号 */
  number?: number
  writing: boolean
  onSelect: (selected: string | null, context: string) => void
}

const splitSynonyms = (value: string) =>
  value
    .split(/[,、，;；]/)
    .map((item) => item.trim())
    .filter(Boolean)

export function MeaningView({ meaning, fields, number, writing, onSelect }: MeaningViewProps) {
  const has = (field: WordFieldKey) => fields.includes(field) && !!meaning[field]
  // 出典は書いた本人の記録なので、非表示の設定でも残っていれば見せる
  const source = meaning.source

  return (
    <View style={styles.block}>
      <View style={styles.meta}>
        {number !== undefined && (
          <Text variant="label" tone="muted">
            {number}
          </Text>
        )}
        {has('partOfSpeech') && (
          <Text variant="caption" tone="soft" style={styles.part}>
            {meaning.partOfSpeech}
          </Text>
        )}
        {has('phonetic') && (
          <Text variant="caption" tone="muted" selectable>
            {meaning.phonetic}
          </Text>
        )}
      </View>

      {meaning.meaning ? (
        <InkText text={meaning.meaning} writing={writing} variant="body" style={styles.meaning} />
      ) : writing ? (
        <DraftLines widths={['90%', '54%']} lineHeight={28} />
      ) : (
        <Text variant="label" tone="muted">
          意味はまだありません
        </Text>
      )}

      {has('example') && (
        <Field field="example">
          {writing ? (
            <InkText
              text={meaning.example!}
              writing
              variant="label"
              tone="soft"
              style={styles.body}
            />
          ) : (
            <SelectableText
              style={styles.selectable}
              onSelect={(selected) => onSelect(selected, meaning.example!)}
            >
              {meaning.example!}
            </SelectableText>
          )}
        </Field>
      )}
      {has('collocation') && (
        <Field field="collocation">
          <InkText
            text={meaning.collocation!}
            writing={writing}
            variant="label"
            tone="soft"
            style={styles.body}
          />
        </Field>
      )}
      {has('synonym') && (
        <Field field="synonym">
          <View style={styles.chips}>
            {splitSynonyms(meaning.synonym!).map((synonym) => (
              <PressableScale
                key={synonym}
                accessibilityLabel={`${synonym}を選ぶ`}
                onPress={() => {
                  haptics.selection()
                  onSelect(synonym, '')
                }}
                style={styles.chip}
              >
                <Text variant="label">{synonym}</Text>
              </PressableScale>
            ))}
          </View>
        </Field>
      )}
      {has('etymology') && (
        <Field field="etymology">
          {writing ? (
            <InkText
              text={meaning.etymology!}
              writing
              variant="label"
              tone="soft"
              style={styles.body}
            />
          ) : (
            <SelectableText
              style={styles.selectable}
              onSelect={(selected) => onSelect(selected, meaning.etymology!)}
            >
              {meaning.etymology!}
            </SelectableText>
          )}
        </Field>
      )}
      {source ? <Source value={source} /> : null}
    </View>
  )
}

function Field({ field, children }: { field: WordFieldKey; children: React.ReactNode }) {
  return (
    <View style={styles.field}>
      <Text variant="caption" tone="muted">
        {WORD_FIELDS[field].label}
      </Text>
      {children}
    </View>
  )
}

// 出会った場面。URL の行は開ける
function Source({ value }: { value: string }) {
  return (
    <View style={styles.source}>
      <Text variant="caption" tone="muted">
        {WORD_FIELDS.source.label}
      </Text>
      {value.split('\n').map((line, index) =>
        /^https?:\/\/\S+$/.test(line) ? (
          <PressableScale
            key={index}
            accessibilityRole="link"
            accessibilityLabel={`${line} を開く`}
            onPress={() => void Linking.openURL(line)}
            style={styles.link}
          >
            <Text variant="caption" tone="accent" numberOfLines={1} style={styles.linkText}>
              {line}
            </Text>
          </PressableScale>
        ) : (
          <Text key={index} variant="label" tone="soft" selectable style={styles.body}>
            {line}
          </Text>
        ),
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  block: { gap: space(2.5) },
  meta: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  part: {
    paddingHorizontal: space(2),
    borderRadius: 6,
    backgroundColor: colors.wash,
  },
  meaning: { fontSize: 18, lineHeight: 30 },
  field: { gap: space(1) },
  body: { fontWeight: '400', lineHeight: 24 },
  selectable: { fontSize: 15, lineHeight: 24, color: colors.inkSoft },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  chip: {
    justifyContent: 'center',
    minHeight: TOUCH_TARGET,
    paddingHorizontal: space(4),
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    backgroundColor: colors.paperRaised,
  },
  source: {
    gap: space(0.5),
    paddingLeft: space(3),
    borderLeftWidth: 2,
    borderLeftColor: colors.lineStrong,
  },
  link: { minHeight: TOUCH_TARGET - 12, justifyContent: 'center' },
  linkText: { textDecorationLine: 'underline' },
})
