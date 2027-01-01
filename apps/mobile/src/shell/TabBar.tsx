import { router, type Tabs } from 'expo-router'
import type { ComponentProps } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { tabAnchorKey } from '~/features/words/landing'
import { useWordsStores } from '~/features/words/WordsProvider'
import { haptics } from '~/lib/haptics'
import { colors, CONTENT_MAX_WIDTH, radius, shadow, space } from '~/theme'
import { Icon, type IconName } from '~/ui/Icon'
import { PressableScale } from '~/ui/PressableScale'
import { Text } from '~/ui/Text'

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0]

const TAB_ICONS: Record<string, IconName> = {
  index: 'home',
  list: 'list',
  study: 'book-open',
  settings: 'settings',
}

// 中央の「集める」は画面の切り替えではなく、どこからでも開けるモーダル
const CAPTURE_POSITION = 2

/** 下部のタブ。左右に2つずつ、中央に「集める」。 */
export function TabBar({ state, descriptors, navigation }: TabBarProps) {
  const insets = useSafeAreaInsets()
  const { landing } = useWordsStores()

  const tabs = state.routes.map((route, index) => {
    const isFocused = state.index === index
    const label = descriptors[route.key]?.options.title ?? route.name
    const color = isFocused ? colors.ink : colors.inkMuted
    return (
      <Pressable
        key={route.key}
        accessibilityRole="tab"
        accessibilityLabel={label}
        accessibilityState={{ selected: isFocused }}
        aria-selected={isFocused}
        // 文字サイズが大きい設定では、長押しで大きく表示する（iOS）
        accessibilityShowsLargeContentViewer
        accessibilityLargeContentTitle={label}
        style={styles.tab}
        onPress={() => {
          const event = navigation.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          })
          if (!isFocused && !event.defaultPrevented) {
            haptics.selection()
            navigation.navigate(route.name, route.params)
          }
        }}
      >
        {/* 行き先の言葉が画面に無いとき、紙片はこのアイコンへしまわれる */}
        <View
          collapsable={false}
          ref={(view) => {
            if (view) landing.anchors.set(tabAnchorKey(route.name), view)
          }}
        >
          <Icon name={TAB_ICONS[route.name] ?? 'circle'} size={22} color={color} />
        </View>
        <Text style={[styles.label, { color }]} maxFontSizeMultiplier={1.2} numberOfLines={1}>
          {label}
        </Text>
      </Pressable>
    )
  })

  tabs.splice(
    CAPTURE_POSITION,
    0,
    <View key="capture" style={styles.tab}>
      <PressableScale
        accessibilityLabel="言葉を集める"
        accessibilityShowsLargeContentViewer
        accessibilityLargeContentTitle="集める"
        pressedScale={0.92}
        onPress={() => {
          haptics.press()
          router.push('/capture')
        }}
        style={styles.capture}
      >
        <View style={styles.captureCircle}>
          <Icon name="plus" size={26} color={colors.paper} />
        </View>
        <Text style={[styles.label, styles.captureLabel]} maxFontSizeMultiplier={1.2}>
          集める
        </Text>
      </PressableScale>
    </View>,
  )

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, space(2)) }]}>
      <View accessibilityRole="tablist" style={styles.row}>
        {tabs}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: colors.paperRaised,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.lineStrong,
  },
  row: { flexDirection: 'row', width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center' },
  tab: { flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: space(0.5) },
  label: { fontSize: 11, lineHeight: 15, fontWeight: '500' },
  capture: { alignItems: 'center', gap: space(0.5), marginTop: -space(5), paddingHorizontal: space(2) },
  captureCircle: {
    width: 52,
    height: 52,
    borderRadius: radius.pill,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: colors.paperRaised,
    boxShadow: shadow.float,
  },
  captureLabel: { color: colors.ink },
})
