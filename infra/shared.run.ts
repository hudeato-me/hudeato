import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Turso from "@alchemy.run/turso";
import * as Alchemy from "alchemy";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { githubIdentityProviderName, previewTursoGroup } from "./src/constants.ts";

// 全プレビュー環境で共有する、作りっぱなしのリソース。
// `pnpm --filter infra deploy:shared` で手元から反映する（PR ごとの CI では触らない）。
export default Alchemy.Stack(
	"hudeato-shared",
	{
		providers: Layer.mergeAll(Cloudflare.providers(), Turso.providers()),
		state: Cloudflare.state(),
	},
	Effect.gen(function* () {
		// PR ごとの DB を作る group。東京リージョンに置き、API(Workers) との往復を短くする。
		// group の削除保護を有効にすると中の DB も消せず、PR を閉じたときの削除が失敗するので無効にする。
		// CI のトークンはこの group だけに絞った group-scoped token で、group 自体は消せない。
		const tursoGroup = yield* Turso.Group("PreviewGroup", {
			name: previewTursoGroup,
			location: "aws-ap-northeast-1",
			deleteProtection: false,
		});

		// Access で GitHub アカウントによるログインを使うための IdP。
		// client id / secret は GitHub の OAuth App のもの。
		const githubIdentityProvider = yield* Cloudflare.Access.IdentityProvider("GitHub", {
			name: githubIdentityProviderName,
			type: "github",
			config: {
				clientId: yield* Config.String("ACCESS_GITHUB_CLIENT_ID"),
				clientSecret: yield* Config.Redacted("ACCESS_GITHUB_CLIENT_SECRET"),
			},
		});

		return {
			tursoGroup: tursoGroup.name,
			githubIdentityProviderId: githubIdentityProvider.identityProviderId,
		};
	}),
);
