import type { WordSetPresetsResponse } from '@hudeato/schema'
import { useQuery } from '@tanstack/react-query'
import { client } from '~/lib/api-client'
import { readJson } from '~/lib/api-error'

/** 公開中のプリセット。例の言葉つき */
export const usePresets = () =>
    useQuery({
        queryKey: ['presets'],
        queryFn: async ({ signal }) =>
            readJson<WordSetPresetsResponse>(
                await client.api.v1.presets.$get({}, { init: { signal } }),
            ),
        select: (data) => data.presets,
        staleTime: 60 * 60 * 1000,
    })
