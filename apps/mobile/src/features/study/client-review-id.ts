// 学習の記録を送り直しても二重に数えないための番号。同じ本人の同じ値は、サーバーが1回だけ記録する。
// TODO: packages/schema の送信の型に clientReviewId が入ったら、この型はそちらに置き換える。
export const withClientReviewId = <Body extends object>(
  body: Body,
  clientReviewId: string,
): Body & { clientReviewId: string } => ({ ...body, clientReviewId })
