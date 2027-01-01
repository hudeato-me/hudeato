import { KleeOne_400Regular } from '@expo-google-fonts/klee-one/400Regular'
import { YujiSyuku_400Regular } from '@expo-google-fonts/yuji-syuku/400Regular'
import { useFonts } from 'expo-font'
import { Stack } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { useEffect } from 'react'
import { Platform, StyleSheet } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { SessionProvider } from '~/lib/session'
import { colors, fonts } from '~/theme'
import { iconFont } from '~/ui/Icon'
import { ToastProvider } from '~/ui/Toast'

void SplashScreen.preventAutoHideAsync().catch(() => {})
// web の書き出しは lang="en" になる。日本語の字形・文節の折り返し・読み上げのために指定する
if (Platform.OS === 'web' && typeof document !== 'undefined') document.documentElement.lang = 'ja'

export default function RootLayout() {
  // 書体が読めなくても OS の書体で表示できるので、失敗したら先へ進む
  const [fontsLoaded, fontError] = useFonts({
    [fonts.word]: KleeOne_400Regular,
    [fonts.brush]: YujiSyuku_400Regular,
    ...iconFont,
  })

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <SessionProvider>
          <ToastProvider>
            <StatusBar style="dark" />
            {(fontsLoaded || fontError) && <RootStack />}
          </ToastProvider>
        </SessionProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  )
}

// ログインの確認は待たずにスプラッシュを閉じる（確認中は画面側が骨組みを出す）
function RootStack() {
  useEffect(() => {
    void SplashScreen.hideAsync().catch(() => {})
  }, [])

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: styles.root, animation: 'fade' }}>
      <Stack.Screen name="(app)" />
      <Stack.Screen name="(auth)" />
    </Stack>
  )
}

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: colors.paper } })
