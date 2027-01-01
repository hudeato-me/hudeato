// 意味1件。セットの設定で表示にした項目だけを、その順に出す。
import { WORD_FIELDS, type PartialGeneratedMeaning, type WordFieldKey } from '@hudeato/schema'
import { useState } from 'react'
import { StyleSheet, useWindowDimensions, View } from 'react-native'
import { haptics } from '~/lib/haptics'
import { colors, radius, space, TOUCH_TARGET } from '~/theme'
import { PressableScale } from '~/ui/PressableScale'
import { Text } from '~/ui/Text'
import { DraftLines } from '../DraftLines'
import { Enter } from '../Enter'
import { InkText } from '../InkText'
import { SourceView } from '../SourceView'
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
  // この画面で書いた意味は、書き始めから項目の場所を取り、書き終えても詰めない
  const [wasWriting, setWasWriting] = useState(writing)
  if (writing && !wasWriting) setWasWriting(true)
  const [width, setWidth] = useState(0)
  const { fontScale } = useWindowDimensions()
  const has = (field: WordFieldKey) => fields.includes(field) && (wasWriting || !!meaning[field])
  // 出典は書いた本人の記録なので、非表示の設定でも残っていれば見せる
  const source = meaning.source
  const hasMeta = number !== undefined || has('partOfSpeech') || has('phonetic')

  const sentence = (field: 'example' | 'etymology') => (
    <Field field={field}>
      {meaning[field] ? (
        <SelectableText
          writing={writing}
          style={styles.sentence}
          onSelect={(selected) => onSelect(selected, meaning[field]!)}
        >
          {meaning[field]!}
        </SelectableText>
      ) : (
        <Blank writing={writing} />
      )}
    </Field>
  )

  return (
    <View style={styles.block}>
      {hasMeta && (
        <View style={styles.meta}>
          {number !== undefined && (
            <Text variant="label" tone="muted">
              {number}
            </Text>
          )}
          {meaning.partOfSpeech && has('partOfSpeech') ? (
            <Text variant="caption" tone="soft" style={styles.part}>
              {meaning.partOfSpeech}
            </Text>
          ) : null}
          {meaning.phonetic && has('phonetic') ? (
            <Text variant="caption" tone="muted" selectable>
              {meaning.phonetic}
            </Text>
          ) : null}
        </View>
      )}

      <View
        style={wasWriting && styles.meaningSpace}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      >
        {meaning.meaning ? (
          <InkText
            text={meaning.meaning}
            writing={writing}
            variant="body"
            style={styles.meaning}
            phrases={width ? width / (styles.meaning.fontSize * fontScale) : true}
          />
        ) : writing ? (
          <DraftLines widths={['90%', '54%']} lineHeight={30} />
        ) : (
          <Text variant="label" tone="muted">
            意味はまだありません
          </Text>
        )}
      </View>

      {has('example') && sentence('example')}
      {has('collocation') && (
        <Field field="collocation">
          {meaning.collocation ? (
            <InkText
              text={meaning.collocation}
              writing={writing}
              variant="label"
              tone="soft"
              style={styles.body}
            />
          ) : (
            <Blank writing={writing} />
          )}
        </Field>
      )}
      {has('synonym') && (
        <Field field="synonym">
          <View style={[styles.chips, wasWriting && styles.chipsSpace]}>
            {meaning.synonym ? (
              // 書き終わるまでは、途中の字を押せないようにする
              splitSynonyms(meaning.synonym).map((synonym, index) => (
                <Enter key={index} fromY={4} active={wasWriting}>
                  <PressableScale
                    accessibilityLabel={`${synonym}を選ぶ`}
                    disabled={writing}
                    onPress={() => {
                      haptics.selection()
                      onSelect(synonym, '')
                    }}
                    style={styles.chip}
                  >
                    <Text variant="label">{synonym}</Text>
                  </PressableScale>
                </Enter>
              ))
            ) : (
              <View style={styles.blankChip}>
                <Blank writing={writing} />
              </View>
            )}
          </View>
        </Field>
      )}
      {has('etymology') && sentence('etymology')}
      {source ? (
        <View style={styles.source}>
          <Text variant="caption" tone="muted">
            {WORD_FIELDS.source.label}
          </Text>
          <SourceView value={source} />
        </View>
      ) : null}
    </View>
  )
}

// まだ届いていない項目。書き終えても空なら、そのまま「なし」を示す
function Blank({ writing }: { writing: boolean }) {
  return writing ? (
    <DraftLines widths={['62%']} quiet />
  ) : (
    <Text variant="label" tone="muted" accessibilityLabel="なし">
      —
    </Text>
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

const styles = StyleSheet.create({
  block: { gap: space(2.5) },
  meta: { flexDirection: 'row', alignItems: 'center', gap: space(2), minHeight: 20 },
  part: {
    paddingHorizontal: space(2),
    borderRadius: 6,
    backgroundColor: colors.wash,
  },
  meaning: { fontSize: 18, lineHeight: 30 },
  meaningSpace: { minHeight: 60 },
  field: { gap: space(1) },
  body: { fontWeight: '400', lineHeight: 24 },
  sentence: { fontSize: 15, lineHeight: 24, fontWeight: '400', color: colors.inkSoft },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  chipsSpace: { minHeight: TOUCH_TARGET },
  blankChip: { flex: 1, justifyContent: 'center' },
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
})
