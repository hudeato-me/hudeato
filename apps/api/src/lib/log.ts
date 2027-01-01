// 利用者の言葉や DB の値をログに残さないための出口。
// 例外のメッセージには SQL の引数（言葉・メールアドレス・トークン）や外部の応答本文が
// 入りうるので、種類・コード・呼び出し位置だけを残す。

export type LogFields = Record<string, string | number | boolean | undefined>;

export type ErrorSummary = {
	errorName: string;
	errorCode?: string;
	status?: number;
	stack?: string[];
	cause?: ErrorSummary;
};

const MAX_FRAMES = 8;
const MAX_CAUSE_DEPTH = 2;

// V8 の呼び出し位置の行。メッセージの行は通さない
const FRAME = /^at .*(?::\d+:\d+\)?|\(native\)|\(<anonymous>\))$/;

// 種類とコードは決まった形のものだけを通す（値を入れられる欄なので）
const NAME = /^[A-Za-z_$][\w$]{0,59}$/;
const CODE = /^[A-Z][A-Z0-9_]{1,59}$/;

// 手元の開発サーバーだけが有効にする。原因を追えるようにメッセージも出す
let isDetailed = false;

export const enableDetailedErrorLogs = () => {
	isDetailed = true;
};

const framesOf = (error: Error): string[] => {
	const stack = error.stack ?? "";
	let frames = stack;
	// 先頭にはメッセージがそのまま入る。複数行の値を位置と取り違えないように、先に切り落とす
	if (error.message) {
		const start = stack.indexOf(error.message);
		if (start < 0) return [];
		frames = stack.slice(start + error.message.length);
	}
	return frames
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => FRAME.test(line))
		.slice(0, MAX_FRAMES);
};

const nameOf = (error: Error): string => {
	// DrizzleQueryError のように name を付けない例外は、クラス名で見分ける
	const name = error.name !== "Error" ? error.name : error.constructor.name;
	return NAME.test(name) ? name : "Error";
};

export const describeError = (error: unknown, depth = 0): ErrorSummary => {
	if (!(error instanceof Error)) return { errorName: typeof error };
	const { code, status, statusCode, cause } = error as {
		code?: unknown;
		status?: unknown;
		statusCode?: unknown;
		cause?: unknown;
	};
	const httpStatus = [statusCode, status].find((value) => typeof value === "number");
	return {
		errorName: nameOf(error),
		...(typeof code === "string" && CODE.test(code) && { errorCode: code }),
		...(typeof httpStatus === "number" && { status: httpStatus }),
		stack: framesOf(error),
		...(cause instanceof Error &&
			depth < MAX_CAUSE_DEPTH && { cause: describeError(cause, depth + 1) }),
		...(isDetailed && { message: error.message }),
	};
};

// 本番のログは項目ごとに検索できるよう、1件を1つのオブジェクトにする
export const logError = (event: string, error?: unknown, fields: LogFields = {}) => {
	console.error({
		level: "error",
		event,
		...fields,
		...(error !== undefined && describeError(error)),
	});
};

export const logWarn = (event: string, error?: unknown, fields: LogFields = {}) => {
	console.warn({
		level: "warn",
		event,
		...fields,
		...(error !== undefined && describeError(error)),
	});
};

const requestIds = new WeakMap<Request, string>();

// 1件のリクエストから出るログを突き合わせる番号。Cloudflare が付けるものがあれば使う
export const requestIdOf = (request: Request): string => {
	let id = requestIds.get(request);
	if (!id) {
		id = request.headers.get("cf-ray") ?? crypto.randomUUID();
		requestIds.set(request, id);
	}
	return id;
};

// ---------------------------------------------------------------------------
// ライブラリが直接書くログ
// ---------------------------------------------------------------------------

const EMAIL = /[^\s@"'<>,;:()[\]{}]+@[^\s@"'<>,;:()[\]{}]+/g;

// クエリの引数や、Redis へ送った命令（セッションの中身を含む）が続く文
const CARRIES_VALUES = /Failed query|params:|command was:/;

export const redactText = (text: string): string =>
	CARRIES_VALUES.test(text) ? "[redacted]" : text.replace(EMAIL, "[email]");

const redactArgs = (args: unknown[]): unknown[] => {
	if (isDetailed) return args;
	// better-auth の既定の出力は、見出しの後ろに検索条件などの値を並べる
	const isFromBetterAuth =
		typeof args[0] === "string" && args[0].includes("[Better Auth]");
	return args.flatMap((arg) => {
		if (arg instanceof Error) return [describeError(arg)];
		if (typeof arg === "string") return [redactText(arg)];
		return isFromBetterAuth ? [] : [arg];
	});
};

type ConsoleLike = Pick<Console, "log" | "info" | "warn" | "error" | "debug">;

// 例外をそのまま console に渡すライブラリがあるので、出口でも同じ形に直す。
export const redactConsole = (target: ConsoleLike) => {
	for (const method of ["log", "info", "warn", "error", "debug"] as const) {
		const write = target[method].bind(target);
		target[method] = (...args: unknown[]) => write(...redactArgs(args));
	}
};
