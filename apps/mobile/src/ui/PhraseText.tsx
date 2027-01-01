import { longestPhraseWidth } from '@hudeato/shared/phrases'
import { useState } from 'react'
import { StyleSheet, useWindowDimensions, View } from 'react-native'
import { typography } from '~/theme'
import { MAX_SCALE, Text, type TextProps } from './Text'

// 大きく見せる字を詰めても、これより小さくはしない
const MIN_FONT_SIZE = 16

/**
 * 大きく見せる日本語の文。幅を測り、まず句読点の切れ目で折る。
 * 長い文節が入らないときは、字を詰める
 */
export function PhraseText({
  children,
  style,
  ...props
}: Omit<TextProps, 'children' | 'phrases'> & { children: string }) {
  const [width, setWidth] = useState(0)
  const { fontScale } = useWindowDimensions()
  const { variant = 'body', maxFontSizeMultiplier } = props
  const { fontSize = typography.body.fontSize, lineHeight } = StyleSheet.flatten([typography[variant], style])
  const scale = Math.min(fontScale, maxFontSizeMultiplier ?? MAX_SCALE[variant])
  const longest = longestPhraseWidth(children)
  const isTooLong = width > 0 && fontSize > MIN_FONT_SIZE && longest * fontSize * scale > width
  const size = isTooLong ? Math.max(MIN_FONT_SIZE, Math.floor(width / (longest * scale))) : fontSize

  return (
    <View style={styles.box} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      <Text
        {...props}
        phrases={width ? width / (size * scale) : true}
        style={[
          style,
          isTooLong && { fontSize: size, lineHeight: lineHeight && Math.round((lineHeight * size) / fontSize) },
        ]}
      >
        {children}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({ box: { alignSelf: 'stretch' } })
