import * as Config from "effect/Config";
import * as Redacted from "effect/Redacted";

// 任意の値。未設定（空文字を含む）なら空文字を渡し、API 側はその機能を無効にする。
export const optionalSecret = (name: string) =>
	Config.Redacted(name).pipe(Config.withDefault(Redacted.make("")));

export const optionalString = (name: string) => Config.String(name).pipe(Config.withDefault(""));
