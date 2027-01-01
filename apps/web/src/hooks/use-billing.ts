import {
    BillingMeSchema,
    BillingPlansSchema,
    BillingRedirectResponseSchema,
} from '@hudeato/schema'
import { useQuery } from '@tanstack/react-query'
import { client } from '~/lib/api-client'
import { ApiError, readJson } from '~/lib/api-error'

export const billingKeys = {
    me: ['billing', 'me'] as const,
    plans: ['billing', 'plans'] as const,
}

/** プランと利用状況。pollMs を渡すと、その間隔で読み直す */
export const useBillingMe = (pollMs: number | false = false) =>
    useQuery({
        queryKey: billingKeys.me,
        queryFn: async ({ signal }) =>
            BillingMeSchema.parse(
                await readJson(await client.api.v1.billing.me.$get({}, { init: { signal } })),
            ),
        // 言葉を集めるたびに変わるので、開くたびに読み直す
        staleTime: 0,
        refetchInterval: pollMs,
    })

export const useBillingPlans = (enabled: boolean) =>
    useQuery({
        queryKey: billingKeys.plans,
        queryFn: async ({ signal }) =>
            BillingPlansSchema.parse(
                await readJson(await client.api.v1.billing.plans.$get({}, { init: { signal } })),
            ),
        enabled,
        staleTime: 10 * 60 * 1000,
    })

/** 決済か契約管理の画面へ移る。契約済みなら、決済ではなく管理へ */
export async function openBilling(target: 'checkout' | 'portal'): Promise<void> {
    try {
        const res = await client.api.v1.billing[target].$post()
        const { url } = BillingRedirectResponseSchema.parse(await readJson(res))
        window.location.assign(url)
    } catch (error) {
        if (target === 'checkout' && error instanceof ApiError && error.status === 409) {
            return openBilling('portal')
        }
        throw error
    }
}
