// 開いている面（シート・ダイアログ・パレット）とブラウザの履歴を合わせる。
// 面を1つ開くと履歴を1つ積み、「戻る」はいちばん手前の面を閉じるだけにする。

export interface HistoryPort {
  /** 今の履歴の項目が、面をいくつ開いた状態か */
  depth(): number
  /** 同じ URL のまま、深さだけを変えた項目を積む */
  push(depth: number): void
  /** 履歴を移動する。終わったら onPop が呼ばれる */
  go(delta: number): void
  onPop(listener: () => void): void
  /** 同じ操作の中の開閉をまとめてから履歴を触る */
  schedule(task: () => void): void
}

/** 「戻る」で呼ばれる。閉じられないとき（処理中など）は false を返すと、面を開いたままにする */
export type CloseSurface = () => boolean

export function createSurfaceStack(port: HistoryPort) {
  const stack: Array<{ close: CloseSurface }> = []
  const waitingTasks: Array<() => void> = []
  let isTraveling = false
  let isScheduled = false

  const schedule = () => {
    if (isScheduled) return
    isScheduled = true
    port.schedule(reconcile)
  }

  // 面の数と履歴の深さを合わせる
  const reconcile = () => {
    isScheduled = false
    if (isTraveling) return
    const actual = port.depth()
    if (actual > stack.length) {
      isTraveling = true
      port.go(stack.length - actual)
      return
    }
    for (let depth = actual + 1; depth <= stack.length; depth += 1) port.push(depth)
    if (stack.length === 0) waitingTasks.splice(0).forEach((task) => task())
  }

  port.onPop(() => {
    // 自分で戻した分
    if (isTraveling) {
      isTraveling = false
      reconcile()
      return
    }
    const depth = port.depth()
    while (stack.length > depth) {
      const top = stack.pop()!
      if (!top.close()) {
        stack.push(top)
        break
      }
    }
    // 閉じた面の項目（画面を移ったあとに残ったものなど）に着いたら、そのまま通り過ぎる
    schedule()
  })

  return {
    /** 面が開いたことを知らせる。返り値は、画面の操作で閉じたときに呼ぶ */
    open(close: CloseSurface): () => void {
      const entry = { close }
      stack.push(entry)
      schedule()
      return () => {
        const index = stack.indexOf(entry)
        // 「戻る」で閉じた面はもう無い
        if (index < 0) return
        stack.splice(index, 1)
        schedule()
      }
    },
    /**
     * 面がすべて閉じ、積んだ履歴を戻し終えてから実行する。画面を移るときに使う
     * （面の項目の上で移ると、「戻る」の行き先がずれる）
     */
    afterAllClosed(task: () => void): void {
      waitingTasks.push(task)
      schedule()
    },
  }
}

export type SurfaceStack = ReturnType<typeof createSurfaceStack>

const DEPTH_KEY = '__surfaceDepth'

const browserPort: HistoryPort = {
  depth: () => (window.history.state as Record<string, number> | null)?.[DEPTH_KEY] ?? 0,
  // ルーターの状態を写して積む。URL は変えないので、画面は読み直されない
  push: (depth) =>
    window.history.pushState({ ...(window.history.state as object), [DEPTH_KEY]: depth }, ''),
  go: (delta) => window.history.go(delta),
  onPop: (listener) => window.addEventListener('popstate', listener),
  // ルーターは履歴の書き込みをマイクロタスクに回すので、その後にする
  schedule: (task) => void setTimeout(task, 0),
}

let browserStack: SurfaceStack | null = null

/** ブラウザの履歴につないだ共通の1本 */
export function surfaceStack(): SurfaceStack {
  browserStack ??= createSurfaceStack(browserPort)
  return browserStack
}
