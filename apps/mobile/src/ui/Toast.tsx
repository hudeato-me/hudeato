import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { AccessibilityInfo, Platform, Pressable, StyleSheet, View } from 'react-native'
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { FullWindowOverlay } from 'react-native-screens'
import { haptics } from '~/lib/haptics'
import { colors, CONTENT_MAX_WIDTH, duration, radius, shadow, space, TOUCH_TARGET } from '~/theme'
import { Text } from './Text'

type ToastOptions = {
  /** 同じ id で出すと置き換わる */
  id?: string
  message: string
  tone?: 'neutral' | 'success' | 'danger'
  action?: { label: string; onAction: () => void }
}

type ToastApi = {
  show: (options: ToastOptions) => string
  dismiss: (id: string) => void
}

const ToastContext = createContext<ToastApi | null>(null)

const VISIBLE_MS = 3500
// 操作があるときは、読んで押す時間を足す
const VISIBLE_WITH_ACTION_MS = 6000
// タブバーや画面下の主ボタンに重ならない高さ
const BOTTOM_OFFSET = 68

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<(ToastOptions & { id: string }) | null>(null)
  const sequence = useRef(0)

  const show = useCallback((options: ToastOptions) => {
    const id = options.id ?? `toast-${++sequence.current}`
    if (options.tone === 'danger') haptics.error()
    else if (options.tone === 'success') haptics.success()
    AccessibilityInfo.announceForAccessibility(options.message)
    setToast({ ...options, id })
    return id
  }, [])

  const dismiss = useCallback((id: string) => {
    setToast((current) => (current?.id === id ? null : current))
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(
      () => dismiss(toast.id),
      toast.action ? VISIBLE_WITH_ACTION_MS : VISIBLE_MS,
    )
    return () => clearTimeout(timer)
  }, [toast, dismiss])

  const api = useMemo(() => ({ show, dismiss }), [show, dismiss])

  return (
    <ToastContext.Provider value={api}>
      {children}
      <Viewport toastId={toast?.id}>
        {toast && <ToastCard key={toast.id} toast={toast} dismiss={dismiss} />}
      </Viewport>
    </ToastContext.Provider>
  )
}

// iOS ではモーダルで開いた画面の上にも出るように、最前面のウィンドウに置く
function Viewport({ toastId, children }: { toastId?: string; children: React.ReactNode }) {
  const insets = useSafeAreaInsets()
  // 出すたびに載せ直して、後から開いたモーダルより上にする。消える動きの間は残す
  const [overlayId, setOverlayId] = useState(toastId)
  if (toastId && toastId !== overlayId) setOverlayId(toastId)

  useEffect(() => {
    if (toastId) return
    const timer = setTimeout(() => setOverlayId(undefined), duration.base)
    return () => clearTimeout(timer)
  }, [toastId])

  const content = (
    <View pointerEvents="box-none" style={[styles.viewport, { bottom: insets.bottom + BOTTOM_OFFSET }]}>
      {children}
    </View>
  )
  if (Platform.OS !== 'ios') return content
  if (!overlayId) return null
  return (
    // 既定のままだと VoiceOver がトーストの外を読めなくなる
    <FullWindowOverlay key={overlayId} unstable_accessibilityContainerViewIsModal={false}>
      {content}
    </FullWindowOverlay>
  )
}

function ToastCard({
  toast,
  dismiss,
}: {
  toast: ToastOptions & { id: string }
  dismiss: (id: string) => void
}) {
  const { action } = toast
  return (
    <Animated.View
      entering={FadeInDown.duration(duration.base)}
      exiting={FadeOutDown.duration(duration.fast)}
      style={[styles.toast, toast.tone === 'danger' && styles.danger]}
    >
      <Text variant="label" tone="paper" style={styles.message} maxFontSizeMultiplier={1.6}>
        {toast.message}
      </Text>
      {action && (
        <Pressable
          accessibilityRole="button"
          style={styles.action}
          onPress={() => {
            haptics.press()
            dismiss(toast.id)
            action.onAction()
          }}
        >
          <Text variant="label" tone="paper" style={styles.actionLabel} maxFontSizeMultiplier={1.6}>
            {action.label}
          </Text>
        </Pressable>
      )}
    </Animated.View>
  )
}

export function useToast() {
  const context = useContext(ToastContext)
  if (!context) throw new Error('ToastProvider の中で使ってください')
  return context
}

const styles = StyleSheet.create({
  viewport: { position: 'absolute', left: space(4), right: space(4), alignItems: 'center' },
  toast: {
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3),
    minHeight: 52,
    paddingHorizontal: space(4),
    paddingVertical: space(2),
    borderRadius: radius.card,
    backgroundColor: colors.ink,
    boxShadow: shadow.float,
  },
  danger: { backgroundColor: colors.dangerStrong },
  message: { flex: 1, fontWeight: '400' },
  action: { minHeight: TOUCH_TARGET, justifyContent: 'center', paddingHorizontal: space(2) },
  actionLabel: { textDecorationLine: 'underline' },
})
