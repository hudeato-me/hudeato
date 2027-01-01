import { COMPLETION_PROMPT_MAX_LENGTH, WORD_TEXT_MAX_LENGTH } from '@hudeato/schema'
import type { CollectInput } from '~/lib/completion/store'

// 集める前の下書きと、外から持ち込まれた言葉の読み取り

export interface CaptureDraft {
  text: string
  /** 知った場所・メモ */
  locationLabel: string
  /** 出典（出会った一文・ページ名・URL） */
  source: string
  imageKey: string | null
  /** 自分で書いた意味。空欄は AI が書く */
  meaning: string
  /** AI への一言 */
  prompt: string
}

export const EMPTY_DRAFT: CaptureDraft = {
  text: '',
  locationLabel: '',
  source: '',
  imageKey: null,
  meaning: '',
  prompt: '',
}

/** 同じ言葉かどうかの比べ方（サーバーの lookup と揃える） */
export const normalizeWordText = (text: string) => text.trim().normalize('NFC').toLowerCase()

export function toCollectInput(setId: string, draft: CaptureDraft): CollectInput {
  const meaning = draft.meaning.trim()
  const source = draft.source.trim()
  return {
    setId,
    text: draft.text.trim(),
    locationLabel: draft.locationLabel.trim() || null,
    imageKey: draft.imageKey,
    meanings: meaning || source ? [{ slot: 1, meaning, ...(source ? { source } : {}) }] : [],
    completionPrompt: draft.prompt.trim().slice(0, COMPLETION_PROMPT_MAX_LENGTH) || null,
  }
}

/** 次の言葉へ持ち越す下書き。場所と出典は、同じ本や場所から続けて集めるので残す */
export const nextDraft = (draft: CaptureDraft): CaptureDraft => ({
  ...EMPTY_DRAFT,
  locationLabel: draft.locationLabel,
  source: draft.source,
})

const CONTEXT_MAX_LENGTH = 300
/** これより長い選択は言葉ではなく文章とみなし、出典に回して言葉を選んでもらう */
const WORD_LIKE_MAX_LENGTH = 60

const collapse = (text: string) => text.replace(/\s+/g, ' ').trim()

const truncate = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text

export interface CaptureSource {
  /** 選択を含む一文 */
  context?: string
  title?: string
  url?: string
}

/** 出典の欄に残す形。「一文」・ページ名・URL を行で並べる */
export function buildSource({ context, title, url }: CaptureSource): string {
  const sentence = context ? collapse(context) : ''
  return [
    sentence ? `「${truncate(sentence, CONTEXT_MAX_LENGTH)}」` : '',
    title ? collapse(title) : '',
    url?.trim() ?? '',
  ]
    .filter(Boolean)
    .join('\n')
}

export interface CaptureParams extends CaptureSource {
  text?: string
}

const PARAM_MAX_LENGTH = 2000

/** /capture の検索パラメータ。文字列以外と長すぎる値は受け取らない */
export function parseCaptureParams(search: Record<string, unknown>): CaptureParams {
  const read = (key: keyof CaptureParams) => {
    const value = search[key]
    // URL の値は数字だけだと数として届く
    const text = typeof value === 'number' ? String(value) : value
    return typeof text === 'string' && text.trim() ? { [key]: text.slice(0, PARAM_MAX_LENGTH) } : {}
  }
  return { ...read('text'), ...read('url'), ...read('title'), ...read('context') }
}

const URL_PATTERN = /https?:\/\/\S+/i

/** 持ち込まれた内容を、入力欄の言葉と出典に分ける */
export function toCaptureSeed(params: CaptureParams): { text: string; source: string } {
  let { url, context } = params
  let text = params.text?.trim() ?? ''
  // 共有シートは URL を text に入れてくることがある
  const found = url ? null : text.match(URL_PATTERN)?.[0]
  if (found) {
    url = found
    text = text.replace(found, '').trim()
  }
  text = collapse(text).replace(/^[「『"“]+|[」』"”]+$/g, '')
  if (text.length > WORD_LIKE_MAX_LENGTH) {
    context ||= text
    text = ''
  }
  // 選択の無い共有では、ページ名は言葉ではなく出典
  return {
    text: text.slice(0, WORD_TEXT_MAX_LENGTH),
    source: buildSource({ context, title: params.title, url }),
  }
}

const SENTENCE_END = /[。．！？!?\n]|\.(?=\s|$)/g

/** 選択（start〜end）を含む一文を、段落の文字列から抜き出す */
export function extractSentence(paragraph: string, start: number, end: number): string {
  let from = 0
  let to = paragraph.length
  for (const match of paragraph.matchAll(SENTENCE_END)) {
    const after = match.index + match[0].length
    if (after <= start) from = after
    else if (match.index >= end - 1) {
      to = after
      break
    }
  }
  return paragraph.slice(from, to).trim()
}
