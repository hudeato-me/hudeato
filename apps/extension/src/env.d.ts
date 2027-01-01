// ビルド時に esbuild の define で埋め込む値（scripts/build.mjs）

declare const __WEB_ORIGIN__: string;
declare const __API_ORIGIN__: string;
/** web の styles/app.css のトークン（CSS 変数の宣言の並び） */
declare const __THEME_TOKENS__: string;
/** アプリのアイコンと同じ「墨の一画」の SVG パス */
declare const __INK_PATH__: string;
/** 画面の検証用ビルドだけ true。通常はページから中を覗けないようにする */
declare const __OPEN_SHADOW__: boolean;
