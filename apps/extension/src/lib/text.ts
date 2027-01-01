// 言葉の前後に付きがちな句読点と括弧。選択したときに一緒に入ったものは落とす。
const LEADING_MARKS = /^[\s"'“”‘’「『（(【［[〈《<,.;:!?、。，．・…—–-]+/u;
const TRAILING_MARKS = /[\s"'“”‘’」』）)】］\]〉》>,;:!?、。，．・…—–-]+$/u;

/** 選択した文字列を、集める言葉の形にそろえる。 */
export const normalizeWord = (raw: string): string => {
	const collapsed = raw.normalize("NFC").replace(/\s+/gu, " ").trim();
	let word = collapsed.replace(LEADING_MARKS, "").replace(TRAILING_MARKS, "");
	// 文末のピリオドは落とすが、「U.S.」「e.g.」のような省略は残す
	if (word.endsWith(".") && !word.slice(0, -1).includes(".")) {
		word = word.slice(0, -1).trimEnd();
	}
	// 記号そのものを集めたいときは、そのまま返す
	return word || collapsed;
};

// 選んだ直後に出すボタンは、言葉らしい短い選択だけを対象にする。
// 段落のコピーのような長い選択に出すと、読む邪魔になる。
const BUBBLE_MAX_LENGTH = 60;
const BUBBLE_MAX_WORDS = 8;

export const looksLikeWord = (raw: string): boolean => {
	const trimmed = raw.trim();
	if (!trimmed || trimmed.length > BUBBLE_MAX_LENGTH) return false;
	if (trimmed.includes("\n")) return false;
	if (!/[\p{L}\p{N}]/u.test(trimmed)) return false;
	return trimmed.split(/\s+/u).length <= BUBBLE_MAX_WORDS;
};
