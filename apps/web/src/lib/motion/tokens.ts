// 動きの数値はここだけに置く。画面側は名前で呼び、時間や曲線を直書きしない。
// 時間は秒（motion の単位）。app.css の --ease-* / --motion-* と同じ値にする

/** 出現と、閉じる操作への応答。最初の数コマで大半が動く */
export const EASE_OUT = [0.16, 1, 0.3, 1] as const
/** 紙が去るとき（削除・送り出し） */
export const EASE_IN = [0.4, 0, 1, 1] as const
/** 筆の線。速く入って静かに止まる */
export const EASE_BRUSH = [0.22, 1, 0.36, 1] as const
/** CSS で動かす大きな面 */
export const EASE_SHEET = [0.32, 0.72, 0, 1] as const

/** タブ・ハイライト・セグメント。90% が約 120ms で届く */
export const SPRING_SNAP = { type: 'spring', stiffness: 1000, damping: 63 } as const
/** 画面の要素 */
export const SPRING_UI = { type: 'spring', stiffness: 420, damping: 38 } as const
/** シートやパネルなどの大きな面 */
export const SPRING_SURFACE = { type: 'spring', stiffness: 300, damping: 34 } as const
/** 見せ場（集めた紙片・単語帳）の着地だけに使う、わずかに弾むばね */
export const SPRING_PAPER = { type: 'spring', stiffness: 420, damping: 30 } as const
/** 一覧の行の横スワイプ */
export const SPRING_ROW = { type: 'spring', stiffness: 560, damping: 48, mass: 0.82 } as const

export const DURATION = {
  /** 画面の要素の出現 */
  enter: 0.2,
  /** 退出と、閉じる操作への応答 */
  exit: 0.12,
  /** 色と不透明度の切り替え */
  fade: 0.12,
  paletteEnter: 0.18,
  toastEnter: 0.22,
  toastExit: 0.16,
  /** 紙を画面の外へ送り出す。遠くまで動くぶん、退出より少し長い */
  paperOut: 0.16,
  /** 一筆の線が引ききるまで */
  brush: 0.3,
  /** チェックの線描き */
  check: 0.28,
  /** 書かれた1字に墨が乗るまで */
  ink: 0.16,
  /** 着地した場所の墨が引くまで */
  sink: 0.42,
  /** 不正解の首振り（1回だけ） */
  shake: 0.24,
  /** 不正解のあと、正解に墨が入るまでの間 */
  answerDelay: 0.15,
  /** 待ちの線が伸びていく時間。終わりに近いほど遅くなる */
  wait: 8,
} as const

/** 移動の量(px)。出は入りの半分 */
export const OFFSET = {
  menu: 6,
  menuExit: 3,
  palette: 8,
  toast: 8,
  /** 下部ナビが隠れる・戻る */
  nav: 24,
  dialog: 8,
  dialogExit: 4,
} as const

export const SCALE = {
  press: 0.97,
  menu: 0.94,
  menuExit: 0.97,
  dialog: 0.96,
  dialogExit: 0.98,
} as const

/** 不正解の首振り。x に渡す */
export const SHAKE_X = [0, -6, 4, 0]

/** 指で払って閉じる判定。距離(px)か速さ(px/s)のどちらかを超えたら閉じる */
export const DISMISS = { distance: 120, velocity: 600, toastDistance: 48, toastVelocity: 500 } as const

export const TRANSITION = {
  /** キーボード起点と、動きを無くすとき */
  instant: { duration: 0 },
  enter: { duration: DURATION.enter, ease: EASE_OUT },
  exit: { duration: DURATION.exit, ease: EASE_OUT },
  /** 紙が去る */
  leave: { duration: DURATION.exit, ease: EASE_IN },
  /** 紙を画面の外まで送り出す */
  paperOut: { duration: DURATION.paperOut, ease: EASE_IN },
  fade: { duration: DURATION.fade, ease: EASE_OUT },
  brush: { duration: DURATION.brush, ease: EASE_BRUSH },
} as const

/** 一覧の行の横スワイプ。距離は px、速さは px/s */
export const SWIPE = {
  /** 開いたままにする幅 */
  reveal: 88,
  /** これを超えて引くと、離しただけで実行する */
  commit: 112,
  /** 左へは行の幅のこの割合まで引くと、そのまま消す */
  deleteRatio: 0.55,
  openVelocity: 720,
  closeVelocity: 320,
  maxVelocity: 1500,
} as const
