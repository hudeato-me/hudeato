import { Tabs } from 'expo-router'
import { TabBar } from '~/shell/TabBar'
import { colors } from '~/theme'

export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.paper } }}
    >
      <Tabs.Screen name="index" options={{ title: 'ホーム' }} />
      <Tabs.Screen name="list" options={{ title: '一覧' }} />
      <Tabs.Screen name="study" options={{ title: '学習' }} />
      <Tabs.Screen name="settings" options={{ title: '設定' }} />
    </Tabs>
  )
}
