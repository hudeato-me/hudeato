import type { Bindings } from "../../types";
import type { Db } from "../../types/words-route-type";

// 課金の関数が共通で受け取るもの。リクエストにもキューの処理にも渡せる形にしている。
export type BillingContext = { env: Bindings; db: Db };

export type BillingConfig = {
	accessToken: string;
	webhookSecret: string;
	proProductId: string;
	server: "production" | "sandbox";
};

// 3つの値が揃っていなければ null（課金は無効で、上限を一切適用しない）。
export const getBillingConfig = (env: Bindings | undefined): BillingConfig | null => {
	const accessToken = env?.POLAR_ACCESS_TOKEN;
	const webhookSecret = env?.POLAR_WEBHOOK_SECRET;
	const proProductId = env?.POLAR_PRO_PRODUCT_ID;
	if (!accessToken || !webhookSecret || !proProductId) return null;

	return {
		accessToken,
		webhookSecret,
		proProductId,
		server: env?.POLAR_SERVER === "sandbox" ? "sandbox" : "production",
	};
};
