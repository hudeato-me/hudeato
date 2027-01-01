// ひらがな・カタカナ（半角含む）・漢字・々〆。
const JAPANESE_CHAR_PATTERN = /[\u3005\u3006\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uff66-\uff9f]/;

/**
 * 読み上げる言語を、テキストの文字から決める（1文字でも日本語があれば日本語）。
 * 出題の向きでは決めない。日本語を集めたセットでは、言葉の側も日本語になる。
 */
export const detectTtsLang = (text: string): "en" | "ja" =>
	JAPANESE_CHAR_PATTERN.test(text) ? "ja" : "en";
