// Cloudflare の send_email バインディングのうち、使う形だけを定義する。
export type EmailMessage = {
	from: { email: string; name: string };
	to: string;
	subject: string;
	text: string;
	html: string;
};

export type EmailSender = {
	send: (message: EmailMessage) => Promise<unknown>;
};

const SENDER_NAME = "hudeato";

const escapeHtml = (value: string) =>
	value
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;");

export const buildResetPasswordEmail = ({
	from,
	to,
	url,
	expiresInMinutes,
}: {
	from: string;
	to: string;
	url: string;
	expiresInMinutes: number;
}): EmailMessage => {
	const lead = "パスワードの再設定を受け付けました。";
	const instruction = "下のリンクを開いて、新しいパスワードを決めてください。";
	const expiry = `このリンクは${expiresInMinutes}分で使えなくなります。`;
	const ignore =
		"心当たりがないときは、このメールを破棄してください。パスワードは変わりません。";
	const href = escapeHtml(url);

	return {
		from: { email: from, name: SENDER_NAME },
		to,
		subject: "パスワードの再設定（hudeato）",
		text: [lead, instruction, "", url, "", expiry, ignore].join("\n"),
		html: `<!doctype html>
<html lang="ja">
<body style="margin:0;padding:32px 16px;background:#fbfaf7;color:#1f1d1a;font-family:sans-serif;line-height:1.8">
<div style="max-width:440px;margin:0 auto">
<p style="margin:0 0 24px;font-size:20px">hudeato</p>
<p style="margin:0 0 24px">${lead}<br>${instruction}</p>
<p style="margin:0 0 24px"><a href="${href}" style="display:inline-block;padding:12px 24px;background:#1f1d1a;color:#ffffff;border-radius:8px;text-decoration:none">新しいパスワードを決める</a></p>
<p style="margin:0 0 24px;font-size:13px;color:#5c5850">${expiry}<br>${ignore}</p>
<p style="margin:0;font-size:12px;color:#5c5850;word-break:break-all">ボタンが開かないときは、次の URL をブラウザに貼り付けてください。<br>${href}</p>
</div>
</body>
</html>`,
	};
};
