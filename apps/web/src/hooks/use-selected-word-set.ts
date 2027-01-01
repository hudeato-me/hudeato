import { useCallback, useState } from 'react'
import type { WordSet } from '~/types'

const STORAGE_KEY = 'hudeato:selected-word-set'

// プライベートブラウズなどで localStorage が使えなくても、選択そのものは動くようにする
const readStoredId = (): string | null => {
    try {
        return window.localStorage.getItem(STORAGE_KEY)
    } catch {
        return null
    }
}

const storeId = (wordSetId: string) => {
    try {
        window.localStorage.setItem(STORAGE_KEY, wordSetId)
    } catch {
        // 次に開いたとき先頭のセットになるだけなので、続行する
    }
}

/**
 * 選択中のセット。再読み込みしても保たれる。
 * 保存してあるセットがもう無ければ、先頭のセットを選ぶ。
 */
export function useSelectedWordSet(wordSets: WordSet[]) {
    const [storedId, setStoredId] = useState(() =>
        typeof window === 'undefined' ? null : readStoredId(),
    )
    const selectedId = wordSets.some((set) => set.id === storedId)
        ? storedId
        : (wordSets[0]?.id ?? null)

    const select = useCallback((wordSetId: string) => {
        setStoredId(wordSetId)
        storeId(wordSetId)
    }, [])

    return [selectedId, select] as const
}
