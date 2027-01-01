// 出典の見せ方。一文の引用、ページ名（開ける）、ドメインだけ。URL の全文は出さない。
import { Linking, StyleSheet, View } from 'react-native'
import { space } from '~/theme'
import { PressableScale } from '~/ui/PressableScale'
import { Text, type TextVariant } from '~/ui/Text'
import { parseSource } from './source'

const LINK_SLOP = { top: 10, bottom: 10, left: 8, right: 8 }

export function SourceView({
  value,
  variant = 'label',
  linked = true,
}: {
  value: string
  variant?: TextVariant
  /** 書いている途中の控えでは、開けないようにする */
  linked?: boolean
}) {
  const { text, page, url, domain } = parseSource(value)
  const name = page ?? domain
  return (
    <View style={styles.source}>
      {text ? (
        <Text variant={variant} tone="soft" selectable style={styles.text}>
          {text}
        </Text>
      ) : null}
      {url && linked ? (
        <PressableScale
          accessibilityRole="link"
          accessibilityLabel={`${name} を開く`}
          onPress={() => void Linking.openURL(url)}
          // 1行の文字でも、指で押せる高さを持たせる
          hitSlop={LINK_SLOP}
          style={styles.link}
        >
          <Text variant={variant} tone="accent" numberOfLines={2} style={styles.linkText}>
            {name}
          </Text>
        </PressableScale>
      ) : page ? (
        <Text variant={variant} tone="soft" numberOfLines={2} style={styles.text}>
          {page}
        </Text>
      ) : null}
      {domain && (page || !linked) ? (
        <Text variant="caption" tone="muted" numberOfLines={1}>
          {domain}
        </Text>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  source: { gap: space(0.5), alignItems: 'flex-start' },
  text: { fontWeight: '400' },
  link: { paddingVertical: space(0.5) },
  linkText: { fontWeight: '400', textDecorationLine: 'underline' },
})
