import fs from "node:fs";
import path from "node:path";
import { repoRoot } from "./constants.ts";

// api のマイグレーションは drizzle-kit 0.x の形式（meta/_journal.json 付き）で、
// Alchemy はこの形式を直接は読めない（drizzle-kit v1 形式か、.sql を並べただけの形式のみ対応）。
// ローカルの `db:generate` / `db:migrate` の運用は変えたくないので、
// デプロイ時に .sql だけを journal の順で別ディレクトリへ写し、それを Alchemy に渡す。
const drizzleMigrationsDir = path.join(repoRoot, "apps/api/migrations");
const flatMigrationsDir = path.join(repoRoot, "infra/.alchemy/api-migrations");

type DrizzleJournal = { entries: { idx: number; tag: string }[] };

export const prepareApiMigrations = (): string => {
	const journal = JSON.parse(
		fs.readFileSync(path.join(drizzleMigrationsDir, "meta/_journal.json"), "utf8"),
	) as DrizzleJournal;

	fs.rmSync(flatMigrationsDir, { recursive: true, force: true });
	fs.mkdirSync(flatMigrationsDir, { recursive: true });

	// Alchemy はファイル名順に流すので、タグ（0000_xxx のように番号始まり）をそのまま名前に使う。
	for (const { tag } of [...journal.entries].sort((a, b) => a.idx - b.idx)) {
		fs.copyFileSync(
			path.join(drizzleMigrationsDir, `${tag}.sql`),
			path.join(flatMigrationsDir, `${tag}.sql`),
		);
	}
	return flatMigrationsDir;
};
