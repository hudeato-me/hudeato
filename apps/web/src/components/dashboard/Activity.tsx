import { useMemo } from 'react'
import { ActivityDot } from './ActivityDot'
const ACTIVITY_COLUMNS = 10;
const ACTIVITY_ROWS = 7;

interface ActivityCell {
  id: number
  seed: number
  level: number
  count: number
  date: Date
}

export function Activity({ timestamps }: { timestamps: number[] }) {
  // 日付を2026-02-07のような形式にフォーマットする関数
  const formatDate = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

  const activityCells = useMemo(() => {
    const columns = ACTIVITY_COLUMNS
    const rows = ACTIVITY_ROWS
    const totalCells = columns * rows

    // 今日の日付の0時0分0秒を取得
    const today = new Date()
    today.setHours(0, 0, 0, 0)

    // 今日の曜日 (0: 日, 1: 月, ..., 6: 土)
    const todayIndex = today.getDay()

    // 今日のセルのインデックス (右端の列の該当する行)
    const todayCellIndex = (columns - 1) * rows + todayIndex

    // タイムスタンプを日付文字列(YYYY-MM-DD)に変換してカウント
    const countsByDate = new Map<string, number>()
    timestamps.forEach((ts) => {
      const d = new Date(ts)
      const dateStr = formatDate(d)
      countsByDate.set(dateStr, (countsByDate.get(dateStr) || 0) + 1)
    })

    // 最大カウントを求めてレベルを計算する基準にする
    let maxCount = 0
    countsByDate.forEach((count) => {
      if (count > maxCount) maxCount = count
    })

    const cells: ActivityCell[] = []
    for (let i = 0; i < totalCells; i++) {
      // i番目のセルが今日から何日前か
      const daysDiff = todayCellIndex - i

      const cellDate = new Date(today)
      cellDate.setDate(today.getDate() - daysDiff)

      // まだ来ていない日は描かない
      if (daysDiff < 0) continue
      const dateStr = formatDate(cellDate)
      const count = countsByDate.get(dateStr) || 0

      // countからlevel(0~4)を計算
      let level = 0
      if (count > 0) {
        if (maxCount <= 4) {
          level = count
        } else {
          level = Math.ceil((count / maxCount) * 4)
        }
        level = Math.min(Math.max(level, 1), 4) // 1~4に収める
      }

      cells.push({
        id: i,
        seed: i + 10,
        level,
        count,
        date: cellDate,
      })
    }

    return cells
  }, [timestamps])

  // 月のラベルを計算（最初の列と、その月の1日目がある列に表示）
  const monthLabels = useMemo(() => {
    const labels: { col: number; label: string }[] = []

    for (let col = 0; col < ACTIVITY_COLUMNS; col++) {
      let shouldAddLabel = false
      let monthStr = ''

      if (col === 0) {
        // 最初の列は常に月を表示
        const cell = activityCells[0]
        if (cell) {
          shouldAddLabel = true
          monthStr = `${cell.date.getMonth() + 1}月`
        }
      } else {
        // その月の1日目を含む列に月を表示
        for (let row = 0; row < ACTIVITY_ROWS; row++) {
          const cell = activityCells[col * ACTIVITY_ROWS + row]
          if (cell && cell.date.getDate() === 1) {
            shouldAddLabel = true
            monthStr = `${cell.date.getMonth() + 1}月`
            break
          }
        }
      }

      if (shouldAddLabel) {
        labels.push({ col: col + 1, label: monthStr })
      }
    }
    // 最初の月がすぐ次の月と重なるときは、次の月だけを出す
    if (labels.length > 1 && labels[1].col - labels[0].col < 2) labels.shift()
    return labels
  }, [activityCells])

  const todayKey = formatDate(new Date())
  const total = activityCells.reduce((sum, cell) => sum + cell.count, 0)
  const days = activityCells.filter((cell) => cell.count > 0).length

  return (
    <section className="rounded-card border border-line bg-paper-raised p-4 shadow-paper">
      <h2 className="mb-1 text-sm">集めた記録</h2>
      <p className="mb-3 text-[13px] text-ink-muted">
        {total > 0
          ? `この10週間で${days}日、${total.toLocaleString()}語。墨が濃い日ほど多く集めています`
          : '言葉を集めた日には、墨の点が濃く残ります'}
      </p>
      <div
        role="img"
        aria-label={`この10週間の記録。${days}日で${total}語を集めました`}
        className="grid grid-cols-[40px_1fr] grid-rows-[auto_auto] gap-x-2 gap-y-2 items-start"
        style={{ '--cell-size': 'clamp(21px, 5.4vw, 26px)' } as Record<string, string>}
      >
        <div />
        <div className="grid grid-cols-10 text-[11px] text-ink-muted px-[2px]">
          {monthLabels.map(({ col, label }, i) => (
            <span key={i} style={{ gridColumnStart: col }}>
              {label}
            </span>
          ))}
        </div>

        <div className="text-[11px] text-ink-muted grid grid-rows-[repeat(7,var(--cell-size))] leading-none">
          <p className="row-start-2 flex items-center">月</p>
          <p className="row-start-4 flex items-center">水</p>
          <p className="row-start-6 flex items-center">金</p>
        </div>
        <div className="grid grid-flow-col grid-rows-[repeat(7,var(--cell-size))] gap-0">
          {activityCells.map((cell) => (
            <ActivityDot
              key={cell.id}
              seed={cell.seed}
              level={cell.level}
              label={`${cell.date.getMonth() + 1}月${cell.date.getDate()}日 ${cell.count}語`}
              isToday={formatDate(cell.date) === todayKey}
            />
          ))}
        </div>
      </div>
    </section>
  )
}
