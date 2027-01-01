// まだ送れていない言葉があることを、ホームで伝える。押すと集める画面で確かめられる。
import { router } from 'expo-router'
import { StyleSheet, View } from 'react-native'
import { haptics } from '~/lib/haptics'
import { useStore } from '~/lib/store'
import { colors, radius, space, TOUCH_TARGET } from '~/theme'
import { Icon } from '~/ui/Icon'
import { PressableScale } from '~/ui/PressableScale'
import { Text } from '~/ui/Text'
import type { Capture } from './capture-store'
import { useWordsStores } from './WordsProvider'

const countFailed = (captures: ReadonlyMap<string, Capture>) =>
  [...captures.values()].filter((capture) => capture.phase === 'failed').length

export function UnsentNotice() {
  const { captures } = useWordsStores()
  const count = useStore(captures, countFailed)
  if (count === 0) return null
  return (
    <PressableScale
      pressedScale={0.99}
      onPress={() => {
        haptics.press()
        router.push('/capture')
      }}
      style={styles.notice}
    >
      <Icon name="upload-cloud" size={16} color={colors.inkSoft} />
      <View style={styles.text}>
        <Text variant="caption" tone="soft">
          まだ保存していない言葉が{count}語あります
        </Text>
      </View>
      <Icon name="chevron-right" size={16} color={colors.inkMuted} />
    </PressableScale>
  )
}

const styles = StyleSheet.create({
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2),
    minHeight: TOUCH_TARGET,
    paddingHorizontal: space(3),
    paddingVertical: space(2),
    borderRadius: radius.control,
    backgroundColor: colors.paperSunken,
  },
  text: { flex: 1 },
})
