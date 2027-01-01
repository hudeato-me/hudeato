import { router } from 'expo-router'
import {
  ScrollView,
  StyleSheet,
  View,
  type ScrollViewProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native'
import { SafeAreaView, type Edge } from 'react-native-safe-area-context'
import { colors, CONTENT_MAX_WIDTH, SCREEN_PADDING, space } from '~/theme'
import { IconButton } from './IconButton'
import { Text } from './Text'

type HeaderProps = {
  title?: string
  /** back は積んだ画面、close はモーダルで使う */
  leading?: 'back' | 'close'
  /** 右上の操作 */
  actions?: React.ReactNode
}

type ScreenProps = HeaderProps & {
  children: React.ReactNode
  /** false にすると自分でスクロールを持つ（FlatList を置く画面） */
  scroll?: boolean
  refreshControl?: ScrollViewProps['refreshControl']
  contentStyle?: StyleProp<ViewStyle>
  /** 下にタブバーが無い画面は true（ホームインジケータを避ける） */
  bottomInset?: boolean
}

/** 直前の画面へ戻る。ディープリンクで直接開いたときはホームへ。 */
export function goBack() {
  if (router.canGoBack()) router.back()
  else router.replace('/')
}

export function ScreenHeader({ title, leading, actions }: HeaderProps) {
  return (
    <View style={[styles.header, styles.column]}>
      {leading && (
        <View style={styles.bar}>
          <IconButton
            label={leading === 'back' ? '戻る' : '閉じる'}
            icon={leading === 'back' ? 'chevron-left' : 'x'}
            onPress={goBack}
            style={styles.leading}
          />
          <View style={styles.spacer} />
          {actions}
        </View>
      )}
      {(title || (!leading && actions)) && (
        <View style={styles.titleRow}>
          <Text variant="title" style={styles.title}>
            {title}
          </Text>
          {!leading && actions}
        </View>
      )}
    </View>
  )
}

/** 画面の土台。safe area、左右の余白、見出しをそろえる。 */
export function Screen({
  children,
  title,
  leading,
  actions,
  scroll = true,
  refreshControl,
  contentStyle,
  bottomInset = !!leading,
}: ScreenProps) {
  const edges: Edge[] = bottomInset ? ['top', 'left', 'right', 'bottom'] : ['top', 'left', 'right']
  const header = (title || leading || actions) && (
    <ScreenHeader title={title} leading={leading} actions={actions} />
  )

  return (
    <SafeAreaView style={styles.screen} edges={edges}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          refreshControl={refreshControl}
        >
          {header}
          <View style={[styles.content, styles.column, contentStyle]}>{children}</View>
        </ScrollView>
      ) : (
        <>
          {header}
          <View style={[styles.content, styles.column, styles.fill, contentStyle]}>{children}</View>
        </>
      )}
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  column: { width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center' },
  fill: { flex: 1 },
  scrollContent: { flexGrow: 1, paddingBottom: space(6) },
  header: { paddingHorizontal: SCREEN_PADDING, paddingBottom: space(3) },
  bar: { flexDirection: 'row', alignItems: 'center', minHeight: 52 },
  // アイコンの見た目の端を本文の左端にそろえる
  leading: { marginLeft: -space(2.5) },
  spacer: { flex: 1 },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space(3),
    minHeight: 52,
    paddingTop: space(2),
  },
  title: { flexShrink: 1 },
  content: { paddingHorizontal: SCREEN_PADDING, gap: space(4) },
})
