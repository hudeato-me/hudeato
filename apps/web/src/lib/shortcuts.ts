// 画面に出すショートカットの一覧。設定の「キーボード操作」と、一覧の右側の案内が同じものを読む。
// combo は useHotkeys と同じ書き方。実際に受け付けるキーは各画面が持つ

export interface Shortcut {
  label: string
  combos: string[]
}

export const LIST_SHORTCUTS: Shortcut[] = [
  { label: '移動', combos: ['j', 'k'] },
  { label: '開く', combos: ['enter'] },
  { label: '覚えた', combos: ['m'] },
  { label: '選ぶ', combos: ['x'] },
  { label: '編集', combos: ['e'] },
  { label: '削除', combos: ['delete'] },
  { label: '絞り込む', combos: ['/'] },
]

export const SHORTCUT_GROUPS: Array<{ title: string; shortcuts: Shortcut[] }> = [
  {
    title: 'どの画面でも',
    shortcuts: [
      { label: '言葉を集める', combos: ['n'] },
      { label: '言葉を探す', combos: ['mod+k'] },
      { label: '閉じる', combos: ['escape'] },
    ],
  },
  { title: '一覧', shortcuts: LIST_SHORTCUTS },
  {
    title: 'クイズ',
    shortcuts: [
      { label: '答える', combos: ['1', '2', '3', '4'] },
      { label: 'わからない', combos: ['0'] },
      { label: '次の問題へ', combos: ['space'] },
      { label: 'いまの言葉を直す', combos: ['e'] },
    ],
  },
  {
    title: '単語帳',
    shortcuts: [
      { label: 'まだ・覚えた', combos: ['arrowleft', 'arrowright'] },
      { label: '裏返す', combos: ['space'] },
      { label: '直前の1枚を戻す', combos: ['z'] },
      { label: 'いまの言葉を直す', combos: ['e'] },
    ],
  },
  {
    title: '眺める',
    shortcuts: [
      { label: 'ページをめくる', combos: ['arrowleft', 'arrowright'] },
      { label: '発音を聞く', combos: ['p'] },
      { label: '覚えた', combos: ['m'] },
      { label: '詳しく見る', combos: ['enter'] },
    ],
  },
]
