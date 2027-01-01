// 書き出したアプリの web 版を配る。どのパスでも index.html を返し、画面の切り替えはアプリに任せる。
import * as fs from "node:fs";
import * as http from "node:http";
import * as path from "node:path";
import process from "node:process";
import { URL } from "node:url";

const root = path.resolve(process.argv[2]);
const port = Number(process.argv[3]);
const TYPES = {
	".html": "text/html; charset=utf-8",
	".js": "text/javascript",
	".json": "application/json",
	".png": "image/png",
	".ico": "image/x-icon",
	".ttf": "font/ttf",
	".wav": "audio/wav",
};

http
	.createServer((request, response) => {
		const { pathname } = new URL(request.url, "http://localhost");
		let file = path.join(root, decodeURIComponent(pathname));
		const isAsset =
			file.startsWith(root + path.sep) &&
			fs.existsSync(file) &&
			fs.statSync(file).isFile();
		if (!isAsset) file = path.join(root, "index.html");
		response.writeHead(200, {
			"content-type": TYPES[path.extname(file)] ?? "application/octet-stream",
		});
		fs.createReadStream(file).pipe(response);
	})
	.listen(port);
