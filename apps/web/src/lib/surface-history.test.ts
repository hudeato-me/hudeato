import { describe, expect, it, vi } from 'vitest'
import { createSurfaceStack, type HistoryPort } from './surface-history'

// 深さだけを持つ偽の履歴。schedule と go は flush するまで実行しない
const fakeHistory = () => {
  const entries = [0]
  let index = 0
  let listener = () => {}
  const queue: Array<() => void> = []
  const port: HistoryPort = {
    depth: () => entries[index],
    push: (depth) => {
      entries.splice(index + 1, entries.length, depth)
      index += 1
    },
    go: (delta) => {
      queue.push(() => {
        index += delta
        listener()
      })
    },
    onPop: (next) => {
      listener = next
    },
    schedule: (task) => void queue.push(task),
  }
  return {
    port,
    entries,
    position: () => index,
    flush: () => {
      while (queue.length) queue.shift()!()
    },
    back: () => {
      index -= 1
      listener()
    },
    /** ルーターによる画面の移動（面の情報を持たない項目） */
    navigate: () => port.push(0),
  }
}

const setup = () => {
  const history = fakeHistory()
  return { history, stack: createSurfaceStack(history.port) }
}

describe('createSurfaceStack', () => {
  it('開くと履歴を積み、画面の操作で閉じると戻す', () => {
    const { history, stack } = setup()
    const release = stack.open(() => true)
    history.flush()
    expect(history.position()).toBe(1)
    release()
    history.flush()
    expect(history.position()).toBe(0)
  })

  it('「戻る」はいちばん手前の面だけを閉じる', () => {
    const { history, stack } = setup()
    const lower = vi.fn(() => true)
    const upper = vi.fn(() => true)
    stack.open(lower)
    stack.open(upper)
    history.flush()
    history.back()
    history.flush()
    expect(upper).toHaveBeenCalledOnce()
    expect(lower).not.toHaveBeenCalled()
    expect(history.position()).toBe(1)
  })

  it('閉じてすぐ別の面を開くと、履歴の項目を使い回す', () => {
    const { history, stack } = setup()
    const release = stack.open(() => true)
    history.flush()
    release()
    stack.open(() => true)
    history.flush()
    expect(history.entries).toEqual([0, 1])
    expect(history.position()).toBe(1)
  })

  it('閉じられない面は「戻る」で閉じず、項目を積み直す', () => {
    const { history, stack } = setup()
    stack.open(() => false)
    history.flush()
    history.back()
    history.flush()
    expect(history.position()).toBe(1)
  })

  it('afterAllClosed は面の後始末が終わってから実行する', () => {
    const { history, stack } = setup()
    const release = stack.open(() => true)
    history.flush()
    let positionAtRun = -1
    release()
    stack.afterAllClosed(() => {
      positionAtRun = history.position()
      history.navigate()
    })
    history.flush()
    expect(positionAtRun).toBe(0)
    expect(history.position()).toBe(1)
  })

  it('面が開いている間は、画面の移動を待つ', () => {
    const { history, stack } = setup()
    const release = stack.open(() => true)
    history.flush()
    let ran = false
    stack.afterAllClosed(() => {
      ran = true
    })
    history.flush()
    expect(ran).toBe(false)
    release()
    history.flush()
    expect(ran).toBe(true)
  })

  it('面を開いたまま画面を移ったあとの空の項目は、戻るときに通り過ぎる', () => {
    const { history, stack } = setup()
    const release = stack.open(() => true)
    history.flush()
    history.navigate()
    release()
    history.flush()
    history.back()
    history.flush()
    expect(history.position()).toBe(0)
  })
})
