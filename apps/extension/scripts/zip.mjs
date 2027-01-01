// フォルダを zip にまとめる（ストアへの提出用）。依存を増やさないよう、必要な形式だけを書く。
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { crc32, deflateRawSync } from "node:zlib";

// 作るたびに中身が変わらないよう、日付は固定する（2000-01-01）
const DOS_DATE = ((2000 - 1980) << 9) | (1 << 5) | 1;
const UTF8_NAMES = 0x0800;
const DEFLATE = 8;

const listFiles = async (dir, prefix = "") => {
	const entries = await readdir(dir, { withFileTypes: true });
	const files = await Promise.all(
		entries.map((entry) => {
			const name = `${prefix}${entry.name}`;
			return entry.isDirectory()
				? listFiles(path.join(dir, entry.name), `${name}/`)
				: [name];
		}),
	);
	return files.flat().sort();
};

const header = (size, fields) => {
	const buffer = Buffer.alloc(size);
	let offset = 0;
	for (const [bytes, value] of fields) {
		if (bytes === 2) buffer.writeUInt16LE(value, offset);
		else buffer.writeUInt32LE(value >>> 0, offset);
		offset += bytes;
	}
	return buffer;
};

export const zipDirectory = async (dir) => {
	const parts = [];
	const central = [];
	let offset = 0;

	for (const name of await listFiles(dir)) {
		const data = await readFile(path.join(dir, name));
		const compressed = deflateRawSync(data, { level: 9 });
		const encodedName = Buffer.from(name, "utf8");
		// ローカルと中央の見出しで共通の部分
		const common = [
			[2, 20],
			[2, UTF8_NAMES],
			[2, DEFLATE],
			[2, 0],
			[2, DOS_DATE],
			[4, crc32(data)],
			[4, compressed.length],
			[4, data.length],
			[2, encodedName.length],
			[2, 0],
		];
		const local = header(30, [[4, 0x04034b50], ...common]);
		parts.push(local, encodedName, compressed);
		central.push(
			header(46, [
				[4, 0x02014b50],
				[2, 20],
				...common,
				[2, 0],
				[2, 0],
				[2, 0],
				[4, 0],
				[4, offset],
			]),
			encodedName,
		);
		offset += local.length + encodedName.length + compressed.length;
	}

	const directory = Buffer.concat(central);
	const count = central.length / 2;
	const end = header(22, [
		[4, 0x06054b50],
		[2, 0],
		[2, 0],
		[2, count],
		[2, count],
		[4, directory.length],
		[4, offset],
		[2, 0],
	]);
	return Buffer.concat([...parts, directory, end]);
};
