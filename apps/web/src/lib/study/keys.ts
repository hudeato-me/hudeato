// 学習まわりのクエリキー
export const studyKeys = {
    set: (wordSetId: string) => ['study', wordSetId] as const,
    summary: (wordSetId: string) => ['study', wordSetId, 'summary'] as const,
}
