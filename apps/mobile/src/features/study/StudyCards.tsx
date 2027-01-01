import { router, type Href } from 'expo-router'
import { StyleSheet, View } from 'react-native'
import { haptics } from '~/lib/haptics'
import { colors, radius, shadow, space } from '~/theme'
import { Icon } from '~/ui/Icon'
import { Underline } from '~/ui/Ink'
import { PressableScale } from '~/ui/PressableScale'
import { Text } from '~/ui/Text'

type Sample = { id: string; text: string }

// 見た目の幅。全角は半角の2字分と数える
const width = (text: string) =>
  [...text].reduce((total, letter) => total + (letter.codePointAt(0)! > 0x2e7f ? 2 : 1), 0)

const short = (words: Sample[], count: number) =>
  // 絵柄に使うので、紙に収まる短い言葉を選ぶ
  [...words.filter((word) => width(word.text) <= 10), ...words].slice(0, count)

/** 4択クイズ・単語帳・眺めるの入口。絵柄は集めた言葉で描く。 */
export function StudyCards({ words, unmastered }: { words: Sample[]; unmastered: number }) {
  const [first, second = first, third = first] = short(words, 3)
  const lacking = 4 - words.length

  return (
    <View style={styles.list}>
      <Entry
        href="/quiz"
        title="4択クイズ"
        detail={
          lacking > 0
            ? `あと${lacking}語集めると始められます`
            : unmastered > 0
              ? `まだ覚えていない言葉が${unmastered}語`
              : 'ぜんぶ覚えています。力試しをどうぞ'
        }
        large
      >
        <View style={styles.quizArt}>
          <View style={styles.answer}>
            <Text font="word" numberOfLines={1} style={styles.artWord} maxFontSizeMultiplier={1.2}>
              {first?.text}
            </Text>
            <Underline />
          </View>
          <View style={styles.choices}>
            {[64, 92, 52, 78].map((width, index) => (
              <View key={index} style={[styles.choice, index === 1 && styles.chosen]}>
                <View style={[styles.stroke, { width }]} />
              </View>
            ))}
          </View>
        </View>
      </Entry>

      <Entry href="/cards" title="単語帳" detail="覚えた・まだに仕分ける">
        <View style={styles.deck}>
          <View style={[styles.sheet, styles.sheetBack]} />
          <View style={[styles.sheet, styles.sheetMiddle]} />
          <View style={styles.sheet}>
            <Text font="word" numberOfLines={1} style={styles.cardWord} maxFontSizeMultiplier={1.2}>
              {second?.text}
            </Text>
          </View>
        </View>
      </Entry>

      <Entry href="/browse" title="眺める" detail="本のようにめくる">
        <View style={styles.book}>
          {[first, second, third].map((word, index) => (
            <Text
              key={index}
              font="word"
              numberOfLines={1}
              tone={index === 1 ? 'ink' : 'soft'}
              style={[styles.bookWord, BOOK_PLACES[index]]}
              maxFontSizeMultiplier={1.2}
            >
              {word?.text}
            </Text>
          ))}
        </View>
      </Entry>
    </View>
  )
}

function Entry({
  href,
  title,
  detail,
  large,
  children,
}: {
  href: Href
  title: string
  detail: string
  large?: boolean
  /** 飾りの絵柄。読み上げない */
  children: React.ReactNode
}) {
  return (
    <PressableScale
      pressedScale={0.985}
      accessibilityLabel={`${title}、${detail}`}
      onPress={() => {
        haptics.press()
        router.push(href)
      }}
      style={[styles.entry, !large && styles.row]}
    >
      <View
        aria-hidden
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={!large && styles.thumb}
      >
        {children}
      </View>
      <View style={styles.caption}>
        <View style={styles.texts}>
          <Text variant="heading">{title}</Text>
          <Text variant="caption" tone="muted">
            {detail}
          </Text>
        </View>
        <Icon name="arrow-right" size={20} color={colors.inkSoft} />
      </View>
    </PressableScale>
  )
}

const BOOK_PLACES = [
  { alignSelf: 'flex-start', fontSize: 14 },
  { alignSelf: 'flex-end', fontSize: 16 },
  { alignSelf: 'center', fontSize: 12 },
] as const

const styles = StyleSheet.create({
  list: { gap: space(3) },
  entry: {
    borderRadius: radius.card,
    backgroundColor: colors.paperRaised,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    boxShadow: shadow.paper,
    padding: space(4),
    gap: space(4),
  },
  row: { flexDirection: 'row', alignItems: 'center' },
  thumb: { width: 112, height: 84 },
  caption: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space(3) },
  texts: { flex: 1, gap: space(0.5) },
  quizArt: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(5),
    padding: space(4),
    borderRadius: radius.control,
    backgroundColor: colors.paperSunken,
    minHeight: 128,
  },
  answer: { flex: 1, alignItems: 'stretch' },
  artWord: { fontSize: 24, lineHeight: 36, textAlign: 'center' },
  choices: { gap: space(1.5) },
  choice: {
    width: 116,
    height: 22,
    justifyContent: 'center',
    paddingHorizontal: space(2.5),
    borderRadius: radius.pill,
    backgroundColor: colors.paperRaised,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  chosen: { backgroundColor: colors.ink, borderColor: colors.ink },
  stroke: { height: 3, borderRadius: radius.pill, backgroundColor: colors.lineStrong },
  deck: { flex: 1, margin: space(1.5) },
  sheet: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space(2),
    borderRadius: 10,
    backgroundColor: colors.paperRaised,
    borderWidth: 1,
    borderColor: colors.lineStrong,
  },
  sheetMiddle: { transform: [{ rotate: '4deg' }] },
  sheetBack: { transform: [{ rotate: '-5deg' }], backgroundColor: colors.paperSunken },
  cardWord: { fontSize: 16, lineHeight: 24 },
  book: {
    flex: 1,
    justifyContent: 'space-between',
    paddingVertical: space(2),
    paddingHorizontal: space(2),
    borderRadius: 10,
    backgroundColor: colors.paperSunken,
    borderLeftWidth: 4,
    borderLeftColor: colors.lineStrong,
  },
  bookWord: { lineHeight: 22, maxWidth: '100%' },
})
