// 端末に取得の控えがあることを、描く前に知らせる印。
// 公開ページの head でも使うので、取得の仕組みとは分けて軽くしておく

// 端末に残したデータが誰のものか
export const OWNER_KEY = 'hudeato:cache-owner'
// 端末に控えがある（app.css が、読み込み直しの直後の骨組みを待たせる印）
const CACHED_MARK = 'data-cached'
/** 描く前に走らせる。控えがあるときは、骨組みを出さずに中身を待てる */
export const cacheHintScript = `try{if(localStorage.getItem('${OWNER_KEY}'))document.documentElement.setAttribute('${CACHED_MARK}','')}catch(e){}`
/** 控えから画面を描けたら、以降の骨組みはいつもの間合いに戻す */
export const clearCacheHint = () => document.documentElement.removeAttribute(CACHED_MARK)
