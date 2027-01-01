import { extendTailwindMerge } from 'tailwind-merge'

// app.css で足したトークン名は tailwind-merge が知らないため、同じ組として扱わせる
const merge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-family': [{ font: ['word', 'brush'] }],
      rounded: [{ rounded: ['control', 'card', 'sheet'] }],
      shadow: [{ shadow: ['paper', 'float', 'overlay'] }],
      ease: [{ ease: ['out', 'in', 'brush', 'sheet'] }],
    },
  },
})

/** クラス名をつなぐ。後から渡したクラスが、同じ性質の先のクラスに勝つ。 */
export function cn(...classes: Array<string | false | null | undefined>): string {
  return merge(classes.filter(Boolean).join(' '))
}
