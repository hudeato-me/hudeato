import {
  Platform,
  Text as NativeText,
  type TextProps as NativeTextProps,
  type TextStyle,
} from 'react-native'
import { colors, fonts, typography } from '~/theme'
import { phraseStyle, phrasing, spokenLabel } from './phrasing'

const TONES = {
  ink: colors.ink,
  soft: colors.inkSoft,
  muted: colors.inkMuted,
  faint: colors.inkFaint,
  accent: colors.accent,
  success: colors.success,
  danger: colors.danger,
  paper: colors.paper,
} as const

export type TextTone = keyof typeof TONES
export type TextVariant = keyof typeof typography

export type TextProps = NativeTextProps & {
  variant?: TextVariant
  tone?: TextTone
  /** word は集めた言葉そのもの、brush は見せ場だけ */
  font?: 'ui' | 'word' | 'brush'
  align?: TextStyle['textAlign']
  /**
   * 日本語を語の途中で折らない（children が文字列のときに効く）。
   * 数を渡すと、字の大きさを 1 とした幅として、句読点の切れ目で先に折る
   */
  phrases?: boolean | number
  ref?: React.Ref<NativeText>
}

// 大きな見出しは、文字サイズの設定が最大でも画面から溢れない倍率に抑える
export const MAX_SCALE: Record<TextVariant, number> = {
  display: 1.4,
  title: 1.6,
  heading: 1.8,
  body: 2,
  label: 2,
  caption: 2,
}

// web の日本語は、行の長さをそろえて文節で折り返す（1〜2字だけが次の行に残らないように）
const webPhraseWrap =
  Platform.OS === 'web'
    ? ({ textWrap: 'balance', wordBreak: 'auto-phrase' } as unknown as TextStyle)
    : null

export function Text({
  variant = 'body',
  tone = 'ink',
  font = 'ui',
  align,
  style,
  accessibilityRole,
  numberOfLines,
  phrases = false,
  children,
  ...props
}: TextProps) {
  const phrased = phrases !== false && typeof children === 'string' ? children : null
  const isHeading = variant === 'display' || variant === 'title'
  return (
    <NativeText
      maxFontSizeMultiplier={MAX_SCALE[variant]}
      accessibilityRole={accessibilityRole ?? (isHeading ? 'header' : undefined)}
      // 1字だけが次の行に残らないように折り返す（日本語）
      lineBreakStrategyIOS="push-out"
      textBreakStrategy="balanced"
      accessibilityLabel={phrased === null ? undefined : spokenLabel(phrased)}
      {...props}
      numberOfLines={numberOfLines}
      style={[
        // 行数を限る文では、web の折り返し指定が省略記号を打ち消すので付けない
        !numberOfLines && webPhraseWrap,
        phrased !== null && phraseStyle,
        typography[variant],
        { color: TONES[tone], textAlign: align },
        // 埋め込み書体に太さを指定すると OS の書体に置き換わるので、400 に固定する
        font !== 'ui' && { fontFamily: fonts[font], fontWeight: '400' },
        style,
      ]}
    >
      {phrased === null ? children : phrasing(phrased, typeof phrases === 'number' ? phrases : undefined)()}
    </NativeText>
  )
}
