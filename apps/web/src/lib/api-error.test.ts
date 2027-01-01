import { describe, expect, it } from 'vitest'
import { toApiError } from './api-error'

describe('toApiError', () => {
  it('回数の制限は、API の英語の本文ではなく次にすることを日本語で伝える', async () => {
    const error = await toApiError(Response.json({ error: 'Too Many Requests' }, { status: 429 }))

    expect(error.status).toBe(429)
    expect(error.message).toBe('操作が続いたため、一時的に止めています。少し待ってからお試しください')
  })

  it('ほかの失敗は、本文の error をそのまま使う', async () => {
    const error = await toApiError(Response.json({ error: '言葉が見つかりません' }, { status: 404 }))

    expect(error.message).toBe('言葉が見つかりません')
  })
})
