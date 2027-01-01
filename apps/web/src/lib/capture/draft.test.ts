import { describe, expect, it } from 'vitest'
import {
  buildSource,
  EMPTY_DRAFT,
  extractSentence,
  nextDraft,
  normalizeWordText,
  parseCaptureParams,
  toCaptureSeed,
  toCollectInput,
} from './draft'

describe('toCollectInput', () => {
  it('何も足していなければ、意味は空のまま AI に任せる', () => {
    const input = toCollectInput('set', { ...EMPTY_DRAFT, text: '  serendipity ' })
    expect(input).toMatchObject({ text: 'serendipity', meanings: [], imageKey: null })
    expect(input.locationLabel).toBeNull()
    expect(input.completionPrompt).toBeNull()
  })

  it('自分で書いた意味と出典は、最初の意味に入れる', () => {
    const input = toCollectInput('set', { ...EMPTY_DRAFT, text: 'a', meaning: ' 自分の意味 ', source: '本' })
    expect(input.meanings).toEqual([{ slot: 1, meaning: '自分の意味', source: '本' }])
  })

  it('出典だけでも残す', () => {
    const input = toCollectInput('set', { ...EMPTY_DRAFT, text: 'a', source: '本' })
    expect(input.meanings).toEqual([{ slot: 1, meaning: '', source: '本' }])
  })
})

it('次の言葉へは場所と出典だけを持ち越す', () => {
  const draft = { ...EMPTY_DRAFT, text: 'a', meaning: 'b', locationLabel: '京都', source: '本', imageKey: 'k', prompt: 'p' }
  expect(nextDraft(draft)).toEqual({ ...EMPTY_DRAFT, locationLabel: '京都', source: '本' })
})

it('大文字小文字と前後の空白を無視して同じ言葉とみなす', () => {
  expect(normalizeWordText(' Serendipity ')).toBe(normalizeWordText('serendipity'))
})

describe('buildSource', () => {
  it('一文・ページ名・URL を行で並べる', () => {
    expect(buildSource({ context: 'The  light\nlingered.', title: '記事', url: 'https://example.com' })).toBe(
      '「The light lingered.」\n記事\nhttps://example.com',
    )
  })

  it('無いものは飛ばす', () => {
    expect(buildSource({ url: 'https://example.com' })).toBe('https://example.com')
    expect(buildSource({})).toBe('')
  })
})

describe('parseCaptureParams', () => {
  it('知っている文字列だけを受け取る', () => {
    expect(parseCaptureParams({ text: 'run', url: ['x'], other: 'y', title: ' ' })).toEqual({ text: 'run' })
  })

  it('数として届いた言葉も受け取る', () => {
    expect(parseCaptureParams({ text: 404 })).toEqual({ text: '404' })
  })
})

describe('toCaptureSeed', () => {
  it('text に混ざった URL は出典に回す', () => {
    expect(toCaptureSeed({ text: 'linger https://example.com/a', title: '記事' })).toEqual({
      text: 'linger',
      source: '記事\nhttps://example.com/a',
    })
  })

  it('長い文章は言葉にせず、出典の一文にする', () => {
    const passage = 'The evening light lingered over the quiet town for what seemed like hours.'
    expect(toCaptureSeed({ text: passage })).toEqual({ text: '', source: `「${passage}」` })
  })

  it('かぎ括弧で囲まれた言葉は外す', () => {
    expect(toCaptureSeed({ text: '「木漏れ日」' }).text).toBe('木漏れ日')
  })
})

describe('extractSentence', () => {
  it('選択を含む一文だけを抜き出す', () => {
    const text = 'First one. The light lingered here. Last.'
    const start = text.indexOf('lingered')
    expect(extractSentence(text, start, start + 'lingered'.length)).toBe('The light lingered here.')
  })

  it('日本語の句点でも区切る', () => {
    const text = '朝が来た。木漏れ日が揺れる。夜になる。'
    const start = text.indexOf('木漏れ日')
    expect(extractSentence(text, start, start + 4)).toBe('木漏れ日が揺れる。')
  })
})
