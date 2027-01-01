// 色・余白・書体・動きの定義。値は web の styles/app.css のトークンとそろえる。
import type { TextStyle } from 'react-native'

// 白い紙と墨。藍は操作と選択、朱と常盤は正誤にだけ使う
export const colors = {
  // 紙: 下地 / 浮いた面 / 一段沈んだ面
  paper: '#fcfbf8',
  paperRaised: '#ffffff',
  paperSunken: '#f4f2ed',
  // 墨の段階。本文と操作ラベルは inkMuted まで。inkFaint は装飾・無効状態にだけ使う
  ink: '#1d1c1a',
  inkSoft: '#45423d',
  inkMuted: '#69655e',
  inkFaint: '#a5a097',
  line: 'rgba(29, 28, 26, 0.09)',
  lineStrong: 'rgba(29, 28, 26, 0.2)',
  wash: 'rgba(29, 28, 26, 0.05)',
  washStrong: 'rgba(29, 28, 26, 0.09)',
  scrim: 'rgba(29, 28, 26, 0.36)',
  accent: '#264b73',
  accentStrong: '#1a3555',
  accentSoft: '#e9eef5',
  success: '#2c6a49',
  successSoft: '#e6f1ea',
  danger: '#ae3a2d',
  dangerStrong: '#8f2e23',
  dangerSoft: '#f9eae7',
} as const

export const radius = { control: 12, card: 18, sheet: 28, pill: 999 } as const

// boxShadow は新アーキテクチャと web の両方で同じ見た目になる
export const shadow = {
  paper: '0px 1px 2px rgba(29, 28, 26, 0.04), 0px 2px 10px rgba(29, 28, 26, 0.03)',
  float: '0px 10px 30px rgba(29, 28, 26, 0.12), 0px 2px 6px rgba(29, 28, 26, 0.06)',
  overlay: '0px 28px 70px rgba(29, 28, 26, 0.22)',
} as const

// 4pt の格子
export const space = (steps: number) => steps * 4

/** 指で押す要素の最小の大きさ */
export const TOUCH_TARGET = 44

/** 画面の左右の余白 */
export const SCREEN_PADDING = 20

/** タブレットや web で本文が広がりすぎないようにする幅 */
export const CONTENT_MAX_WIDTH = 560

// 集めた言葉は word、見せ場だけ brush。UI の文字は OS の書体を使う
export const fonts = {
  word: 'KleeOne_400Regular',
  brush: 'YujiSyuku_400Regular',
} as const

// 太字は使わず、大きさと余白で階層を作る（weight は 500 まで）
export const typography = {
  display: { fontSize: 32, lineHeight: 44, fontWeight: '500' },
  title: { fontSize: 24, lineHeight: 34, fontWeight: '500' },
  heading: { fontSize: 18, lineHeight: 28, fontWeight: '500' },
  body: { fontSize: 16, lineHeight: 26, fontWeight: '400' },
  label: { fontSize: 14, lineHeight: 22, fontWeight: '500' },
  caption: { fontSize: 13, lineHeight: 20, fontWeight: '400' },
} satisfies Record<string, TextStyle>

export const duration = { fast: 150, base: 220, slow: 300 } as const

// app.css の --ease-* と同じ曲線。Easing.bezier(...easing.brush) のように渡す
export const easing = {
  standard: [0.4, 0, 0.2, 1],
  brush: [0.22, 1, 0.36, 1],
  sheet: [0.32, 0.72, 0, 1],
} as const
