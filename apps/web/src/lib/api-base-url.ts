// API の接続先。
// 既定は「今開いているページと同じホストの 8787 番」で、ローカル開発はこのまま動く。
// 実機から HTTPS のドメインで開くときなど、別の接続先が要る場合だけ VITE_API_URL で上書きする。
// 値は各自の環境（起動時の環境変数や .env.local）で渡し、リポジトリには含めない。
const defaultApiBaseUrl =
	typeof window !== "undefined"
		? `http://${window.location.hostname}:8787`
		: "http://localhost:8787";

const readOverride = (): string | null => {
	const value: unknown = import.meta.env.VITE_API_URL;
	if (typeof value !== "string") return null;
	// 末尾の "/" は、後ろにパスをつなげたとき "//" になるので落とす
	const trimmed = value.trim().replace(/\/+$/, "");
	return trimmed === "" ? null : trimmed;
};

export const apiBaseUrl = readOverride() ?? defaultApiBaseUrl;
