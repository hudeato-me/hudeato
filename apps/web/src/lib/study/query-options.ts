// 学習の画面で使う取得の共通の指定。既定では通信が切れている間は取得が止まったままになり、
// 下書き表示が終わらないので、すぐ試して「読み込めなかった」を出し、つながったら取り直す
export const OFFLINE_AWARE = {
    networkMode: 'always',
    refetchOnReconnect: true,
    retry: (failureCount: number) => navigator.onLine && failureCount < 2,
} as const
