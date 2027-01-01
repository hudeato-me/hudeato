import type { EmailSender } from "../lib/auth/reset-password-email";

// ローカル開発では送らずに本文をコンソールへ出す（再設定のリンクを手で開けるように）。
export const createConsoleEmail = (): EmailSender => ({
	send: async ({ to, subject, text }) => {
		console.log(`--- メール（送信していません） ---\n宛先: ${to}\n件名: ${subject}\n\n${text}\n---`);
	},
});
