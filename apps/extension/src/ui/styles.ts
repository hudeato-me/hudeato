// 紙片・ボタン・ポップアップの見た目。色と書体は web の styles/app.css のトークンを使う。
// ページの CSS と混ざらないよう、長さはすべて px で持つ。

import {
	BUBBLE_ENTER_MS,
	EASE_BRUSH,
	EASE_IN,
	EASE_OUT,
	EXIT_MS,
	STROKE_MS,
} from "./motion";

export const tokensCss = (selector: string): string =>
	`${selector}{${__THEME_TOKENS__}}`;

const BASE = `
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
.root{
	font-family:var(--font-sans);font-size:13px;line-height:1.6;font-weight:400;
	color:var(--color-ink);letter-spacing:normal;text-align:left;
	-webkit-font-smoothing:antialiased;color-scheme:light;
}
button,select,input{font:inherit;color:inherit;letter-spacing:inherit}
button{background:none;border:0;cursor:pointer}
:focus-visible{outline:2px solid var(--color-accent);outline-offset:2px}
.icon{width:16px;height:16px;display:block;flex:none}
.visually-hidden{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}

.button{
	position:relative;display:inline-flex;align-items:center;justify-content:center;gap:6px;
	min-height:32px;padding:0 10px;border-radius:var(--radius-control);
	color:var(--color-ink-soft);white-space:nowrap;
	transition:background-color 160ms ${EASE_OUT},color 160ms ${EASE_OUT};
}
/* 押せる範囲は見た目より広く取る */
.button::after{content:"";position:absolute;inset:-6px -2px}
.button:hover{background:var(--color-wash);color:var(--color-ink)}
.button:active{background:var(--color-wash-strong)}
.button.primary{background:var(--color-ink);color:var(--color-paper);padding:0 16px;min-height:36px;font-weight:500}
.button.primary:hover{background:#000}
.button.primary:disabled{opacity:.4;cursor:default}
.button.icon-only{width:32px;padding:0}
`;

const SLIP = `
.slip{position:relative;width:100%;display:flex;flex-direction:column}
.paper{
	position:absolute;inset:0;border-radius:var(--radius-card);
	background:var(--color-paper);border:1px solid var(--color-line);
	box-shadow:var(--shadow-float);
}
.content{position:relative;display:flex;flex-direction:column;min-height:0;padding:10px 10px 8px}
.head{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:32px}
.set{position:relative;display:inline-flex;align-items:center;min-width:0;color:var(--color-ink-muted)}
.set select{
	appearance:none;-webkit-appearance:none;border:0;background:transparent;cursor:pointer;
	max-width:200px;text-overflow:ellipsis;min-height:32px;padding:0 24px 0 8px;
	border-radius:var(--radius-control);color:inherit;
}
.set select:hover{background:var(--color-wash);color:var(--color-ink)}
.set select option{color:var(--color-ink);background:var(--color-paper-raised)}
.set .icon{position:absolute;right:5px;pointer-events:none;width:14px;height:14px}

.title{display:flex;flex-direction:column;align-items:flex-start;flex:none;padding:0 8px}
.scroll{overflow-y:auto;overscroll-behavior:contain;min-height:0;padding:0 8px}
.head,.foot{flex:none}
.word{
	position:relative;isolation:isolate;display:inline-block;max-width:100%;font-family:var(--font-word);font-size:24px;line-height:1.4;
	overflow-wrap:anywhere;transform-origin:left center;
}
.word.long{font-size:17px;line-height:1.6}
/* 着地で沈む薄墨の下地 */
.word::before{
	content:"";position:absolute;inset:2px -6px;z-index:-1;border-radius:8px;
	background:var(--color-wash-strong);opacity:0;
}
.underline{
	display:block;width:72px;height:11px;color:var(--color-ink);margin:1px 0 6px -2px;
	clip-path:inset(0 100% 0 0);
	transition:clip-path ${EXIT_MS}ms ${EASE_IN};
}
.slip.is-inked .underline{clip-path:inset(0 0 0 0);transition:clip-path ${STROKE_MS}ms ${EASE_BRUSH} var(--ink-delay,0ms)}

.meaning + .meaning{margin-top:10px;padding-top:10px;border-top:1px solid var(--color-line)}
.field{position:relative;overflow-wrap:anywhere}
.meta{min-height:19px;font-size:12px;color:var(--color-ink-muted)}
.meta.arrived{animation:ink-in 240ms ${EASE_OUT} both}
.definition{min-height:22px;font-size:14px;line-height:22px}
.reserved .meaning.first .definition{min-height:44px}
.example{min-height:20px;margin-top:4px;color:var(--color-ink-soft);font-size:12.5px;line-height:20px}
.meaning:not(.first) .meta:empty,.meaning:not(.first) .example:empty,.settled .field:empty{display:none}
/* これから書かれる行の下書き線 */
.drafting .definition:empty::before,.drafting .example:empty::before{
	content:"";position:absolute;left:0;height:1px;background:var(--color-line-strong);opacity:.6;
}
.drafting .definition:empty::before{top:15px;width:94%;box-shadow:0 22px 0 var(--color-line-strong)}
.drafting .example:empty::before{top:14px;width:62%}
.wet{animation:ink-in 240ms ${EASE_OUT} both}
@keyframes ink-in{from{opacity:.08}to{opacity:1}}

.more{margin-top:8px;font-size:12px;color:var(--color-ink-muted)}
.message{font-size:13px;line-height:21px;color:var(--color-ink-soft);padding:2px 0 4px}
.notice{margin-top:8px;font-size:12px;line-height:19px;color:var(--color-ink-muted)}
.notice.problem{color:var(--color-danger)}
.notice .button{display:flex;width:max-content;margin:2px 0 0 -10px;color:var(--color-accent);font-size:12px}
.source{
	margin-top:10px;font-size:11.5px;color:var(--color-ink-muted);
	white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
}
/*
 * 意味が書き足されても操作の列が動かないよう、紙片が伸びる側と反対に置く。
 * 下へ伸びるときは言葉のすぐ下、上へ伸びるときは一番下
 */
.foot{
	display:flex;align-items:center;flex-wrap:wrap;gap:4px 2px;min-height:38px;
	margin:0 0 8px;padding:0 0 4px;border-bottom:1px solid var(--color-line);
}
.above .foot{order:1;margin:8px 0 0;padding:6px 0 0;border-bottom:0;border-top:1px solid var(--color-line)}
.is-bare .foot{margin:0;border:0;padding-bottom:0}
.is-bare .scroll{display:none}
.status{flex:1;min-width:0;padding-left:8px;font-size:12px;color:var(--color-ink-muted)}
.actions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:2px;margin-left:auto}
`;

export const slipCss = BASE + SLIP;

export const floatingCss = `
.floating{
	position:fixed;width:320px;max-width:calc(100vw - 16px);display:flex;pointer-events:auto;
}
.floating .slip{max-height:inherit}
.floating .content{flex:1;max-height:inherit}

.bubble{
	position:fixed;display:flex;align-items:center;gap:2px;padding:3px;pointer-events:auto;
	border-radius:999px;background:var(--color-paper);border:1px solid var(--color-line);
	box-shadow:var(--shadow-float);white-space:nowrap;
	animation:bubble-in ${BUBBLE_ENTER_MS}ms ${EASE_OUT} both;
}
.bubble.instant{animation:none}
.bubble.leaving{pointer-events:none;animation:bubble-out ${EXIT_MS}ms ${EASE_OUT} forwards}
@keyframes bubble-in{from{opacity:0;transform:scale(.97)}to{opacity:1;transform:none}}
@keyframes bubble-out{from{opacity:1}to{opacity:0}}
.bubble .button{border-radius:999px;min-height:34px}
.bubble .collect{padding:0 12px 0 10px;color:var(--color-ink);font-weight:500}
.bubble .mark{width:22px;height:8px;color:var(--color-ink);flex:none}
.bubble .button.icon-only{width:30px;color:var(--color-ink-muted)}

@media (prefers-reduced-motion:reduce){
	.bubble{animation-name:fade}
	.underline{transition:none!important}
	.wet,.meta.arrived{animation:none}
}
@keyframes fade{from{opacity:0}to{opacity:1}}
`;
