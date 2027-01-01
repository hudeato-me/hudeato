// ログイン状態が変わり得る操作の合図。ほかのタブにも伝える

const SIGNAL_KEY = 'hudeato:auth-changed'
const listeners = new Set<() => void>()

const emit = () => listeners.forEach((listener) => listener())

export function notifyAuthChange() {
  emit()
  try {
    window.localStorage.setItem(SIGNAL_KEY, String(Date.now()))
  } catch {
    // 保存領域が使えない環境では、このタブだけに伝える
  }
}

export function onAuthChange(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === SIGNAL_KEY) emit()
  })
}
