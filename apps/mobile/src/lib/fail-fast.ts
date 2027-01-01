/**
 * 通信が無いとき、止めて待たせずに失敗させる（画面が「できなかったこと」と「もう一度」を出せる）。
 * 通信が戻ったら取り直す。端末に残したデータがあれば、そのまま表示し続ける。
 */
export const FAIL_FAST = { networkMode: 'always', refetchOnReconnect: true } as const
