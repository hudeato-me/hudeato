// 入力の長さの上限。zod を含まないので、最初に読むコードからも値だけを取り込める

// 言葉そのものと検索語の長さの上限。AI への入力と共有キャッシュのキーになるため抑える。
export const WORD_TEXT_MAX_LENGTH = 200;

// 補完に添える指示の長さの上限
export const COMPLETION_PROMPT_MAX_LENGTH = 500;
