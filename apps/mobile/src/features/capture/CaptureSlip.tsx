// 集めた言葉の紙片。AI が意味を書き添えていく。
import type { PartialGeneratedMeaning } from '@hudeato/schema'
import { forwardRef, useState } from 'react'
import { Platform, StyleSheet, View } from 'react-native'
import Animated, { LinearTransition } from 'react-native-reanimated'
import { DraftLines } from '~/features/words/DraftLines'
import { Enter } from '~/features/words/Enter'
import { InkText } from '~/features/words/InkText'
import { LandingInk } from '~/features/words/LandingInk'
import { isWriting, type Capture } from '~/features/words/capture-store'
import { useCapture, useWordsStores } from '~/features/words/WordsProvider'
import { SPRING_UI } from '~/lib/motion'
import { colors, radius, shadow, space } from '~/theme'
import { Button } from '~/ui/Button'
import { confirm } from '~/ui/confirm'
import { Icon } from '~/ui/Icon'
import { PressableScale } from '~/ui/PressableScale'
import { Text } from '~/ui/Text'

export const SLIP_WORD_SIZE = 24
export const SLIP_WORD_LINE = 34

// web のレイアウトアニメーションは拡大縮小で描くため文字が潰れる。ネイティブだけで使う
const move =
  Platform.OS === 'web'
    ? undefined
    : LinearTransition.springify()
        .stiffness(SPRING_UI.stiffness)
        .damping(SPRING_UI.damping)
        .mass(SPRING_UI.mass)

type CaptureSlipProps = {
  captureKey: string
  /** 最新の1枚は意味まで見せる。前の紙片は1行に畳む */
  expanded: boolean
  /** 言葉が飛んでいる間は、紙片の側の言葉を隠す */
  hideWord: boolean
  landed: boolean
  onOpen: (wordId: string) => void
}

export const CaptureSlip = forwardRef<View, CaptureSlipProps>(function CaptureSlip(
  { captureKey, expanded, hideWord, landed, onOpen },
  wordRef,
) {
  const capture = useCapture(captureKey)
  const { captures } = useWordsStores()
  if (!capture) return null

  const discard = async () => {
    const accepted = await confirm({
      title: `「${capture.text}」を消しますか`,
      message: 'まだ保存していないので、あとから戻せません。',
      confirmLabel: '消す',
      destructive: true,
    })
    if (accepted) captures.discard(capture.key)
  }

  const canOpen = !!capture.wordId
  const summary = capture.meanings
    .map((meaning) => meaning.meaning)
    .filter(Boolean)
    .join('、')

  return (
    <Animated.View layout={move}>
      {/* 紙片の面だけが下から少し現れる（中の言葉は飛んできたものが着く） */}
      <Enter fromY={6}>
        <PressableScale
          pressedScale={0.985}
          disabled={!canOpen}
          onPress={() => capture.wordId && onOpen(capture.wordId)}
          accessibilityLabel={[capture.text, summary || statusText(capture)]
            .filter(Boolean)
            .join('、')}
          accessibilityHint={canOpen ? '言葉の詳細を開きます' : undefined}
          style={[styles.slip, !expanded && styles.compact]}
        >
          <View style={styles.head}>
            <View style={styles.word}>
              <View style={styles.wordBox}>
                <LandingInk active={landed} />
                <View ref={wordRef} collapsable={false} style={hideWord && styles.hidden}>
                  <Text font="word" numberOfLines={1} style={styles.wordText}>
                    {capture.text}
                  </Text>
                </View>
              </View>
              {/* 品詞は意味より後に届くので、行を動かさないよう言葉の横に置く */}
              {expanded && capture.meanings[0]?.partOfSpeech ? (
                <Text variant="caption" tone="muted" numberOfLines={1} style={styles.part}>
                  {capture.meanings[0].partOfSpeech}
                </Text>
              ) : null}
            </View>
            {canOpen && <Icon name="chevron-right" size={18} color={colors.inkFaint} />}
          </View>
          {expanded ? <SlipBody capture={capture} /> : <CompactBody capture={capture} />}
        </PressableScale>
        {capture.phase === 'failed' && (
          <View style={styles.retry}>
            <Button label="消す" variant="ghost" size="sm" onPress={() => void discard()} />
            {!capture.isWaiting && (
              <Button
                label="もう一度"
                variant="secondary"
                size="sm"
                icon="rotate-cw"
                onPress={() => captures.retry(capture.key)}
              />
            )}
          </View>
        )}
      </Enter>
    </Animated.View>
  )
})

const statusText = (capture: Capture) => {
  if (capture.phase === 'duplicate') return 'すでに集めています'
  if (isWriting(capture)) return 'AI が意味を書いています'
  return capture.message
}

function StatusLine({ capture }: { capture: Capture }) {
  const text = statusText(capture)
  if (!text) return null
  const isFailed = capture.phase === 'failed' && !capture.isWaiting
  return (
    <View style={styles.status} accessibilityLiveRegion="polite">
      {capture.phase === 'duplicate' && (
        <Icon name="check-circle" size={14} color={colors.accent} />
      )}
      {isFailed && <Icon name="alert-circle" size={14} color={colors.danger} />}
      {capture.isWaiting && <Icon name="wifi-off" size={14} color={colors.inkMuted} />}
      <Text variant="caption" tone={isFailed ? 'danger' : 'muted'} style={styles.statusText}>
        {text}
      </Text>
    </View>
  )
}

function SlipBody({ capture }: { capture: Capture }) {
  const writing = isWriting(capture)
  const meanings = capture.meanings.filter((meaning) => meaning.meaning)
  // この紙片で書いた意味は、書き始めから例文までの高さを取り、書き終えても詰めない
  const [wasWriting, setWasWriting] = useState(writing)
  if (writing && !wasWriting) setWasWriting(true)
  const hasRoom = writing || (wasWriting && meanings.length > 0)

  return (
    <View style={[styles.body, hasRoom && styles.bodySpace]}>
      {meanings.length > 0 ? (
        meanings.map((meaning, index) => (
          <MeaningLine
            key={index}
            meaning={meaning}
            index={meanings.length > 1 ? index : null}
            writing={writing}
            withExample={index === 0}
          />
        ))
      ) : writing ? (
        <DraftLines widths={['88%', '56%']} />
      ) : null}
      {!writing && <StatusLine capture={capture} />}
      {capture.photoFailed && (
        <Text variant="caption" tone="danger">
          写真は送れませんでした。言葉の詳細から追加できます
        </Text>
      )}
    </View>
  )
}

function MeaningLine({
  meaning,
  index,
  writing,
  withExample,
}: {
  meaning: PartialGeneratedMeaning
  index: number | null
  writing: boolean
  withExample: boolean
}) {
  return (
    <Animated.View layout={move} style={styles.meaningRow}>
      {index !== null && (
        <Text variant="caption" tone="muted" style={styles.number}>
          {index + 1}
        </Text>
      )}
      <View style={styles.meaningTexts}>
        <InkText
          text={meaning.meaning ?? ''}
          writing={writing}
          variant="label"
          style={styles.meaningText}
        />
        {withExample && meaning.example ? (
          <InkText
            text={meaning.example}
            writing={writing}
            tone="muted"
            variant="caption"
            numberOfLines={2}
          />
        ) : null}
      </View>
    </Animated.View>
  )
}

function CompactBody({ capture }: { capture: Capture }) {
  const first = capture.meanings[0]?.meaning
  if (first) {
    return (
      <Text variant="caption" tone="muted" numberOfLines={1}>
        {first}
      </Text>
    )
  }
  if (isWriting(capture)) return <DraftLines widths={['56%']} lineHeight={20} />
  return <StatusLine capture={capture} />
}

const styles = StyleSheet.create({
  slip: {
    gap: space(2),
    padding: space(4),
    borderRadius: radius.card,
    backgroundColor: colors.paperRaised,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    boxShadow: shadow.paper,
  },
  compact: { paddingVertical: space(2.5), gap: space(0.5) },
  head: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  word: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space(2) },
  wordBox: { flexShrink: 1 },
  part: { flexShrink: 0 },
  hidden: { opacity: 0 },
  wordText: { fontSize: SLIP_WORD_SIZE, lineHeight: SLIP_WORD_LINE },
  body: { gap: space(2) },
  // 意味2行と例文2行
  bodySpace: { minHeight: 48 + space(1) + 40 },
  meaningRow: { flexDirection: 'row', gap: space(2) },
  number: { width: space(3), lineHeight: 22 },
  meaningTexts: { flex: 1, gap: space(1) },
  meaningText: { fontWeight: '400', lineHeight: 24 },
  status: { flexDirection: 'row', alignItems: 'center', gap: space(1.5) },
  statusText: { flex: 1 },
  retry: { flexDirection: 'row', justifyContent: 'flex-end', gap: space(2), marginTop: space(2) },
})
