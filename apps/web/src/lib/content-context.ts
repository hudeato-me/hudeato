import { createContext, useContext } from 'react'
import type { WordSet } from '~/types'

export interface ContentContextValue {
    selectedWordSetId: string | null
    wordSets: WordSet[]
    // セット一覧がまだ届いていない。「セットが無い」と区別して、スケルトンを出すために使う
    isWordSetsLoading: boolean
    selectWordSet: (wordSetId: string) => void
    // 新しいセットを作るダイアログを開く
    openCreateSet: () => void
    // 没入モード（クイズ出題中など）のON/OFFをレイアウト側(_content.tsx)へ伝える。
    // stateはレイアウト側が保持し、ここではセッターのみ公開する。
    setImmersive: (on: boolean) => void
}

export const ContentContext = createContext<ContentContextValue>({
    selectedWordSetId: null,
    wordSets: [],
    isWordSetsLoading: false,
    selectWordSet: () => {},
    openCreateSet: () => {},
    setImmersive: () => {},
})
// useContextを使用して、コンテキストを他のコンポーネントで使えるようにする
export const useContentContext = () => useContext(ContentContext)
