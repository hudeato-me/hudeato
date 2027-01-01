import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Turso from "@alchemy.run/turso";
import * as Alchemy from "alchemy";
import * as Layer from "effect/Layer";
import { productionStack } from "./src/production-stack.ts";

// 本番。手元や push / merge では動かさず、GitHub の deploy-production workflow から反映する。
// 手順と必要な環境変数は docs/deploy.md。
export default Alchemy.Stack(
	"hudeato-production",
	{
		providers: Layer.mergeAll(Cloudflare.providers(), Turso.providers()),
		state: Cloudflare.state(),
	},
	productionStack,
);
