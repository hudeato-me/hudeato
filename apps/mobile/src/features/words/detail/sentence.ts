/** 選んだ部分を含む一文。文の区切りが無ければ全体。 */
export function sentenceContaining(text: string, selected: string) {
  const sentences = text.match(/[^。.!?！？\n]+[。.!?！？]?/g) ?? [text]
  return (sentences.find((sentence) => sentence.includes(selected)) ?? text).trim()
}
