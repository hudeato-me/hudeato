import type { Capture, SlipEvent } from "../lib/messages";
import { readSettings, writeSettings } from "../lib/settings";
import type { SlipState } from "../lib/state";
import type { ApiClient } from "./api";
import { CaptureJob, createJobRecord, type JobRecord } from "./job";

// 進行中の言葉と、それを描いている画面の対応。
// service worker が止まっても続けられるよう、記録は storage.session に置く。

export interface JobPlace {
	/** 紙片を出したタブ。ポップアップから集めたときは null */
	tabId: number | null;
	frameId: number;
}

interface StoredJob extends JobPlace {
	record: JobRecord;
	savedAt: number;
}

interface Entry extends JobPlace {
	job: CaptureJob;
	ports: Set<chrome.runtime.Port>;
}

const KEY_PREFIX = "job:";
const KEEP_JOBS = 20;

const keyOf = (jobId: string) => `${KEY_PREFIX}${jobId}`;

export const createJobs = ({
	api,
	onUnwatched,
}: {
	api: ApiClient;
	/** 描いている画面が無いまま集め終えたとき */
	onUnwatched: (state: SlipState) => void;
}) => {
	const entries = new Map<string, Entry>();

	const post = (port: chrome.runtime.Port, event: SlipEvent) => {
		try {
			port.postMessage(event);
		} catch {
			// 閉じたあとの画面には届けない
		}
	};

	const store = (record: JobRecord, place: JobPlace) => {
		const stored: StoredJob = {
			record,
			tabId: place.tabId,
			frameId: place.frameId,
			savedAt: Date.now(),
		};
		void chrome.storage.session.set({ [keyOf(record.state.jobId)]: stored });
	};

	const createEntry = (record: JobRecord, place: JobPlace): Entry => {
		let lastPhase = record.state.phase;
		const entry: Entry = {
			...place,
			ports: new Set(),
			job: new CaptureJob(record, {
				api,
				getSelectedSetId: async () => (await readSettings()).selectedSetId,
				selectSet: (selectedSetId) => writeSettings({ selectedSetId }),
				save: (next) => store(next, entry),
				emit: (state) => {
					for (const port of entry.ports) {
						post(port, { type: "state", state });
					}
					const justCollected =
						state.phase === "collected" && lastPhase !== "collected";
					lastPhase = state.phase;
					if (justCollected && entry.ports.size === 0) onUnwatched(state);
				},
				delay: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
			}),
		};
		entries.set(record.state.jobId, entry);
		return entry;
	};

	const discardOld = async () => {
		const all = await chrome.storage.session.get(null);
		const stale = Object.entries(all)
			.filter(([key]) => key.startsWith(KEY_PREFIX))
			.sort(
				([, a], [, b]) => (b as StoredJob).savedAt - (a as StoredJob).savedAt,
			)
			.slice(KEEP_JOBS)
			.map(([key]) => key);
		if (stale.length === 0) return;
		for (const key of stale) entries.delete(key.slice(KEY_PREFIX.length));
		await chrome.storage.session.remove(stale);
	};

	return {
		create(
			capture: Capture,
			source: string | null,
			sourceTitle: string | null,
			place: JobPlace,
		): Entry {
			const record = createJobRecord(
				crypto.randomUUID(),
				capture,
				source,
				sourceTitle,
			);
			const entry = createEntry(record, place);
			store(record, place);
			void discardOld();
			return entry;
		},

		/** メモリに無ければ保存した記録から戻し、通信の続きを始める。 */
		async find(jobId: string): Promise<Entry | null> {
			const known = entries.get(jobId);
			if (known) return known;
			const key = keyOf(jobId);
			const stored = (await chrome.storage.session.get(key))[key] as
				| StoredJob
				| undefined;
			if (!stored) return null;
			// 読んでいる間に別の画面が戻していれば、そちらを使う
			const restored = entries.get(jobId);
			if (restored) return restored;
			const entry = createEntry(stored.record, stored);
			void entry.job.recover();
			return entry;
		},

		watch(entry: Entry, port: chrome.runtime.Port) {
			entry.ports.add(port);
			port.onDisconnect.addListener(() => entry.ports.delete(port));
			post(port, { type: "state", state: entry.job.state });
		},

		gone(port: chrome.runtime.Port) {
			post(port, { type: "gone" });
		},
	};
};
