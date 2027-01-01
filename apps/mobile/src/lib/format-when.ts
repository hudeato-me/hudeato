// 日時の短い表し方（今日 14:02 / 昨日 9:15 / 3月4日）。
const pad = (value: number) => String(value).padStart(2, '0')

export function formatWhen(epochMs: number, now = new Date()) {
  const date = new Date(epochMs)
  const startOfDay = (value: Date) =>
    new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime()
  const days = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000)
  const time = `${date.getHours()}:${pad(date.getMinutes())}`
  if (days === 0) return `今日 ${time}`
  if (days === 1) return `昨日 ${time}`
  const day = `${date.getMonth() + 1}月${date.getDate()}日`
  return date.getFullYear() === now.getFullYear() ? day : `${date.getFullYear()}年${day}`
}
