import { describe, expect, it } from 'vitest'
import { modalityForKey } from './input'

const page = { editable: false, touch: false }
const field = { editable: true, touch: false }

describe('modalityForKey', () => {
  it('入力欄の外のキーはキーボード操作', () => {
    expect(modalityForKey({ key: 'j' }, page)).toBe('keyboard')
    expect(modalityForKey({ key: 'Escape' }, page)).toBe('keyboard')
  })

  it('入力欄で文章を打つだけでは変わらず、操作のキーと ⌘ は変わる', () => {
    expect(modalityForKey({ key: 'a' }, field)).toBeNull()
    expect(modalityForKey({ key: 'Enter' }, field)).toBe('keyboard')
    expect(modalityForKey({ key: 'k', metaKey: true }, field)).toBe('keyboard')
  })

  it('指で操作中のソフトキーボードの確定は数えない', () => {
    expect(modalityForKey({ key: 'Enter' }, { editable: true, touch: true })).toBeNull()
  })

  it('IME の変換中と修飾キー単体は数えない', () => {
    expect(modalityForKey({ key: 'Enter', isComposing: true }, field)).toBeNull()
    expect(modalityForKey({ key: 'Process', keyCode: 229 }, page)).toBeNull()
    expect(modalityForKey({ key: 'Shift' }, page)).toBeNull()
  })
})
