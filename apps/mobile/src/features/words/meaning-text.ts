// 以前の保存では、意味の無い言葉に「意味なし」という文字が入っていた。意味が空の言葉として扱う。
const EMPTY_MEANING = '意味なし'

export const meaningText = (value: string) => (value.trim() === EMPTY_MEANING ? '' : value)
