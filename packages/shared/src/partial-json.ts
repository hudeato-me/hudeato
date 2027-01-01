// 途中までしか届いていない JSON を、読める所まで値にする。
// AI の出力を生成中から画面に出すために使う。
//
// - 閉じていない文字列・配列・オブジェクトは、そこまでの内容で閉じる
// - 値がまだ無いキー、書きかけのキー・リテラル・エスケープは捨てる
// - 壊れた箇所があれば、その手前までを返す
// - 何も読めなければ undefined

const NOTHING = Symbol("nothing");

const ESCAPES: Record<string, string> = {
	'"': '"',
	"\\": "\\",
	"/": "/",
	b: "\b",
	f: "\f",
	n: "\n",
	r: "\r",
	t: "\t",
};

const LITERALS = [
	["true", true],
	["false", false],
	["null", null],
] as const;

export const parsePartialJson = (text: string): unknown => {
	let position = 0;
	// 途中で切れた（か壊れた）所に達したら、以降は読まずに閉じていく
	let stopped = false;

	const stop = () => {
		stopped = true;
		return NOTHING;
	};

	const skipWhitespace = () => {
		while (
			position < text.length &&
			" \t\r\n".includes(text.charAt(position))
		) {
			position++;
		}
	};

	// 開きの " の位置から読む
	const readString = () => {
		let value = "";
		position++;
		while (position < text.length) {
			const char = text.charAt(position);
			if (char === '"') {
				position++;
				return value;
			}
			if (char !== "\\") {
				value += char;
				position++;
				continue;
			}

			const escape = text.charAt(position + 1);
			if (escape === "u") {
				const hex = text.slice(position + 2, position + 6);
				if (!/^[0-9a-fA-F]{4}$/.test(hex)) break;
				value += String.fromCharCode(parseInt(hex, 16));
				position += 6;
			} else if (Object.hasOwn(ESCAPES, escape)) {
				value += ESCAPES[escape];
				position += 2;
			} else {
				break;
			}
		}
		stopped = true;
		// サロゲートペアの前半だけが残ると文字化けするので落とす
		return value.replace(/[\uD800-\uDBFF]$/, "");
	};

	const readNumber = () => {
		const pattern = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
		pattern.lastIndex = position;
		const match = pattern.exec(text);
		if (!match) return stop();
		position += match[0].length;
		return Number(match[0]);
	};

	const readArray = () => {
		const items: unknown[] = [];
		position++;
		skipWhitespace();
		if (text.charAt(position) === "]") {
			position++;
			return items;
		}
		while (!stopped) {
			const item = readValue();
			if (item === NOTHING) break;
			items.push(item);
			if (stopped) break;

			skipWhitespace();
			const next = text.charAt(position);
			position++;
			if (next === "]") return items;
			if (next !== ",") stopped = true;
		}
		return items;
	};

	const readObject = () => {
		const result: Record<string, unknown> = {};
		position++;
		skipWhitespace();
		if (text.charAt(position) === "}") {
			position++;
			return result;
		}
		while (!stopped) {
			skipWhitespace();
			if (text.charAt(position) !== '"') {
				stopped = true;
				break;
			}
			const key = readString();
			if (stopped) break;

			skipWhitespace();
			if (text.charAt(position) !== ":") {
				stopped = true;
				break;
			}
			position++;

			const value = readValue();
			if (value === NOTHING) break;
			// "__proto__" のようなキーも、JSON.parse と同じくただの項目にする
			Object.defineProperty(result, key, {
				value,
				enumerable: true,
				writable: true,
				configurable: true,
			});
			if (stopped) break;

			skipWhitespace();
			const next = text.charAt(position);
			position++;
			if (next === "}") return result;
			if (next !== ",") stopped = true;
		}
		return result;
	};

	const readValue = (): unknown => {
		skipWhitespace();
		const char = text.charAt(position);
		if (char === '"') return readString();
		if (char === "{") return readObject();
		if (char === "[") return readArray();
		for (const [word, value] of LITERALS) {
			if (text.startsWith(word, position)) {
				position += word.length;
				return value;
			}
		}
		return readNumber();
	};

	const value = readValue();
	return value === NOTHING ? undefined : value;
};
