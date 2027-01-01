import path from "node:path";

// リポジトリのルート。Worker のエントリやマイグレーションをここからの絶対パスで指す。
export const repoRoot = path.resolve(import.meta.dirname, "../..");

// Workers の互換日付とフラグ。日付はローカル開発の apps/api/wrangler.toml と揃える。
// Alchemy のバンドラ（新しい unenv）はネイティブの `process` を前提にするため、
// この古い日付では nodejs_compat_v2 を明示しないと起動時に落ちる（wrangler の古い unenv は不要）。
export const apiCompatibility = { date: "2024-04-01", flags: ["nodejs_compat", "nodejs_compat_v2"] };

// GitHub 上のリポジトリ。プレビュー URL を PR にコメントするときに使う。
export const githubOwner = "hudeato-me";
export const githubRepository = "hudeato";

// プレビューを公開する Cloudflare のゾーン。
export const previewZone = "hudeato.me";

// プレビュー用 Turso DB を置く group。shared スタックで作り、PR ごとの DB はこの中に作る。
export const previewTursoGroup = "preview";

// Access の GitHub ログイン（shared スタックで作る IdP）の表示名。PR スタックはこの名前で引く。
export const githubIdentityProviderName = "GitHub";

// プレビューの stage 名は `pr-<PR番号>` に限る。誤って別の stage に PR 用リソースを作らないため。
const previewStagePattern = /^pr-(\d+)$/;

export const parsePreviewStage = (stage: string): number => {
	const matched = previewStagePattern.exec(stage);
	if (!matched) {
		throw new Error(
			`プレビューの stage は pr-<PR番号> の形式で指定してください（指定値: ${stage}）`,
		);
	}
	return Number(matched[1]);
};

// 例: pr-123 → pr-123-preview.hudeato.me
// サブドメインを1階層に保ち、Universal SSL の証明書でカバーできるようにする。
export const previewHostname = (stage: string): string => `${stage}-preview.${previewZone}`;
