import { useEffect, useState } from 'react'

/** 入力が落ち着いてから値を返す。空にしたときはすぐ返す */
export function useDebouncedValue(value: string, delayMs = 200) {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    if (!value) {
      setDebounced(value)
      return
    }
    const timer = setTimeout(() => setDebounced(value), delayMs)
    return () => clearTimeout(timer)
  }, [value, delayMs])
  return value ? debounced : value
}
