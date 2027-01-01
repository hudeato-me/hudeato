// 活動の時刻（登録・復習）から、端末の暦で数える。web のダッシュボードと同じ数え方。

export const dayKey = (date: Date) =>
  `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`

const shiftDays = (date: Date, days: number) => {
  const shifted = new Date(date)
  shifted.setDate(shifted.getDate() + days)
  return shifted
}

/** 今日（まだ何もしていなければ昨日）まで、続けて何かした日数。 */
export function countStreak(timestamps: readonly number[], today = new Date()) {
  const active = new Set(timestamps.map((time) => dayKey(new Date(time))))
  let day = active.has(dayKey(today)) ? today : shiftDays(today, -1)
  let streak = 0
  while (active.has(dayKey(day))) {
    streak += 1
    day = shiftDays(day, -1)
  }
  return streak
}
