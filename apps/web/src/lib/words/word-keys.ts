import { createId } from '~/lib/id'

// 登録した直後の言葉には、サーバーの id がまだ無い。仮の id で描き始め、id が届いたら
// 差し替える。そのとき行が作り直されないよう、画面で使う鍵は最初のものを保つ。

const renderKeys = new Map<string, string>()

export const TEMP_ID_PREFIX = 'tmp-'

export const createTempWordId = () => `${TEMP_ID_PREFIX}${createId()}`

/** まだサーバーに保存されていない言葉か（詳細を取りに行けない） */
export const isTempWordId = (wordId: string) => wordId.startsWith(TEMP_ID_PREFIX)

export const rememberRenderKey = (wordId: string, key: string) => void renderKeys.set(wordId, key)

/** 一覧の key と紙片の着地先に使う、変わらない鍵 */
export const wordRenderKey = (wordId: string) => renderKeys.get(wordId) ?? wordId
