import * as Haptics from 'expo-haptics'
import { Platform } from 'react-native'
import { getPreferences } from './preferences'

// 触覚は補助。鳴らせない端末でも操作が成り立つように、失敗は無視する
const run = (play: () => Promise<void>) => {
  if (Platform.OS === 'web' || !getPreferences().haptics) return
  void play().catch(() => {})
}

/** 触覚は「何が起きたか」で選ぶ。強さで選ばない。 */
export const haptics = {
  /** 選択肢やタブを切り替えた */
  selection: () => run(() => Haptics.selectionAsync()),
  /** ボタンを押した */
  press: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  /** 紙片が自分の場所に収まった */
  land: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft)),
  /** 集めた・保存した・正解した */
  success: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  /** 取り消せない操作の確認や、上限への到達 */
  warning: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
  /** 失敗した・不正解だった */
  error: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
}
