import { HTTPValidationError } from "@polar-sh/sdk/models/errors/httpvalidationerror";
import { ResourceNotFound } from "@polar-sh/sdk/models/errors/resourcenotfound";
import type { Product } from "@polar-sh/sdk/models/components/product";
import {
	BillingPlansSchema,
	PLAN_LIMITS,
	type BillingMe,
	type BillingPlans,
	type PlanLimits,
} from "@hudeato/schema";
import { primaryWebOrigin } from "../../lib/auth/origins";
import type { Bindings } from "../../types";
import { getBillingConfig, type BillingConfig, type BillingContext } from "./config";
import {
	clearSubscriptionCache,
	effectivePlan,
	loadSubscriptionState,
} from "./entitlement";
import { usageMonth } from "./limits";
import { createPolarClient } from "./polar-client";
import {
	countUserSets,
	countUserWords,
	deleteSubscription,
	findAiUsageCount,
	findSubscription,
	findUserContact,
} from "./repository";

const UNLIMITED: PlanLimits = {
	sets: null,
	words: null,
	aiCompletionsPerMonth: null,
};

export const getBillingMe = async (
	billing: BillingContext,
	userId: string,
	now: Date = new Date(),
): Promise<BillingMe> => {
	const billingEnabled = getBillingConfig(billing.env) !== null;
	const [state, sets, words, aiCompletionsThisMonth] = await Promise.all([
		billingEnabled ? loadSubscriptionState(billing, userId) : null,
		countUserSets(billing.db, userId),
		countUserWords(billing.db, userId),
		findAiUsageCount(billing.db, userId, usageMonth(now)),
	]);
	const plan = effectivePlan(state, now);

	return {
		billingEnabled,
		plan,
		status: state?.status ?? null,
		currentPeriodEnd: state?.currentPeriodEnd?.toISOString() ?? null,
		cancelAtPeriodEnd: state?.cancelAtPeriodEnd ?? false,
		limits: billingEnabled ? PLAN_LIMITS[plan] : UNLIMITED,
		usage: { sets, words, aiCompletionsThisMonth },
	};
};

// ---------------------------------------------------------------------------
// 価格
// ---------------------------------------------------------------------------

const PLANS_CACHE_TTL_SECONDS = 60 * 60;

// 表示できる形（定額・1単位ごとの定期払い）でなければ null。
// 間隔が「3か月ごと」のような商品は、間隔の単位だけを出すと価格を偽るので出さない。
const toProPrice = (product: Product): BillingPlans["pro"] => {
	if (!product.recurringInterval || (product.recurringIntervalCount ?? 1) !== 1) {
		return null;
	}
	for (const price of product.prices) {
		if (price.isArchived || !("priceAmount" in price)) continue;
		return {
			priceAmount: price.priceAmount,
			priceCurrency: price.priceCurrency,
			recurringInterval: product.recurringInterval,
		};
	}
	return null;
};

export const getBillingPlans = async (env: Bindings): Promise<BillingPlans> => {
	const config = getBillingConfig(env);
	if (!config) return { pro: null };

	const key = `billing:plans:${config.proProductId}`;
	const cached = BillingPlansSchema.safeParse(
		await env.MEANING_CACHE.get(key, "json"),
	);
	if (cached.success) return cached.data;

	try {
		const product = await createPolarClient(config).products.get({
			id: config.proProductId,
		});
		const plans: BillingPlans = { pro: toProPrice(product) };
		if (plans.pro) {
			await env.MEANING_CACHE.put(key, JSON.stringify(plans), {
				expirationTtl: PLANS_CACHE_TTL_SECONDS,
			});
		}
		return plans;
	} catch (error) {
		logPolarError("products.get", error);
		return { pro: null };
	}
};

// ---------------------------------------------------------------------------
// 決済画面と契約の管理画面
// ---------------------------------------------------------------------------

// Polar のエラー本文には顧客の情報が含まれうるので、種類と状態コードだけを出す
const logPolarError = (operation: string, error: unknown) => {
	const { name, statusCode } = (error ?? {}) as {
		name?: string;
		statusCode?: number;
	};
	console.error(`polar ${operation} failed`, name, statusCode);
};

// 戻り先は設定値と固定のパスだけから作る（リクエストの値を混ぜない）
const settingsUrl = (webOrigin: string, query = "") =>
	new URL(`/settings${query}`, webOrigin).toString();

export type RedirectResult =
	| { url: string }
	| { error: "billing_disabled" | "already_subscribed" | "no_subscription" | "provider_error" };

const requireRedirectConfig = (
	env: Bindings,
): { config: BillingConfig; webOrigin: string } | null => {
	const config = getBillingConfig(env);
	if (!config) return null;
	const webOrigin = primaryWebOrigin(env);
	if (!webOrigin) {
		console.error("WEB_ORIGIN が未設定のため、決済画面を開けません");
		return null;
	}
	return { config, webOrigin };
};

export const createCheckout = async (
	billing: BillingContext,
	userId: string,
): Promise<RedirectResult> => {
	const settings = requireRedirectConfig(billing.env);
	if (!settings) return { error: "billing_disabled" };

	// 二重に契約させないため、キャッシュを通さずに確かめる
	const current = await findSubscription(billing.db, userId);
	if (effectivePlan(current) === "pro") return { error: "already_subscribed" };

	const contact = await findUserContact(billing.db, userId);
	try {
		const checkout = await createPolarClient(settings.config).checkouts.create({
			products: [settings.config.proProductId],
			// Webhook でユーザーを特定するための対応づけ
			externalCustomerId: userId,
			customerEmail: contact?.email,
			customerName: contact?.name,
			successUrl: settingsUrl(settings.webOrigin, "?billing=success"),
			returnUrl: settingsUrl(settings.webOrigin),
		});
		return { url: checkout.url };
	} catch (error) {
		logPolarError("checkouts.create", error);
		return { error: "provider_error" };
	}
};

export const createPortal = async (
	billing: BillingContext,
	userId: string,
): Promise<RedirectResult> => {
	const settings = requireRedirectConfig(billing.env);
	if (!settings) return { error: "billing_disabled" };

	try {
		const session = await createPolarClient(settings.config).customerSessions.create({
			externalCustomerId: userId,
			returnUrl: settingsUrl(settings.webOrigin),
		});
		return { url: session.customerPortalUrl };
	} catch (error) {
		// 一度も決済していないユーザーは、Polar に顧客がいない
		if (error instanceof HTTPValidationError || error instanceof ResourceNotFound) {
			return { error: "no_subscription" };
		}
		logPolarError("customerSessions.create", error);
		return { error: "provider_error" };
	}
};

// ---------------------------------------------------------------------------
// アカウント削除
// ---------------------------------------------------------------------------

// アカウントを消す前に呼ぶ。Polar の顧客を消すと、有効なサブスクはすぐに解約される。
// 失敗したら例外を投げるので、呼び出し側は削除を中止する（請求だけが残らないように）。
export const cancelSubscriptionForUser = async (
	billing: BillingContext,
	userId: string,
): Promise<void> => {
	const { env, db } = billing;
	const accessToken = env?.POLAR_ACCESS_TOKEN;
	if (!accessToken) return;

	const config = getBillingConfig(env);
	// 課金を設定していない環境の使えないトークンで、削除を止めない
	if (!config && !(await findSubscription(db, userId))) return;

	const client = createPolarClient({
		accessToken,
		server: env.POLAR_SERVER === "sandbox" ? "sandbox" : "production",
	});
	try {
		await client.customers.deleteExternal({
			externalId: userId,
			anonymize: true,
		});
	} catch (error) {
		// 顧客がいない（一度も決済していない）なら、解約するものが無い
		if (!(error instanceof ResourceNotFound)) {
			logPolarError("customers.deleteExternal", error);
			throw new Error("failed to cancel subscription");
		}
	}

	await deleteSubscription(db, userId);
	await clearSubscriptionCache(env, userId);
};
