export const ENTRY = "rail";

export type StartRecord = { t: "start"; journey: string; rail: string; hash: string; input: unknown; at: string };
/** What a station's model work cost; a number the call did not report is 0. */
export type Usage = { input: number; output: number; cacheRead: number; cacheWrite: number; cost: number; turns: number; toolCalls: number; durationMs: number };
export type CallRecord = { t: "call"; journey: string; seq: number; kind: string; station: string; value: unknown; usage?: Usage; at: string };
/** A step with a side effect started; without its call record the journey pauses on resume instead of running it again. */
export type BeginRecord = { t: "begin"; journey: string; seq: number; kind: string; station: string; at: string };
export type PauseRecord = { t: "pause"; journey: string; reason: string; at: string };
export type EndRecord = { t: "end"; journey: string; outcome: "done" | "failed" | "aborted"; result?: unknown; error?: string; at: string };
export type JournalRecord = StartRecord | BeginRecord | CallRecord | PauseRecord | EndRecord;

/** Which step a begin record was for, so resume offers to run again only that step. */
export type BegunStep = { kind: string; station: string };

export type JourneyState = {
	start: StartRecord;
	calls: Map<number, CallRecord>;
	/** Steps that started, by sequence number, with the step each was; those without a call never finished. */
	begun: Map<number, BegunStep>;
	pauses: PauseRecord[];
	end?: EndRecord;
};

type EntryLike = { type?: string; customType?: string; data?: unknown };

export function records(entries: readonly EntryLike[]): JournalRecord[] {
	return entries
		.filter((entry) => entry.type === "custom" && entry.customType === ENTRY && entry.data && typeof entry.data === "object")
		.map((entry) => entry.data as JournalRecord);
}

export function journeys(entries: readonly EntryLike[]): Map<string, JourneyState> {
	const result = new Map<string, JourneyState>();
	for (const record of records(entries)) {
		if (record.t === "start") {
			result.set(record.journey, { start: record, calls: new Map(), begun: new Map(), pauses: [] });
			continue;
		}
		const state = result.get(record.journey);
		if (!state) continue;
		if (record.t === "call") state.calls.set(record.seq, record);
		else if (record.t === "begin") state.begun.set(record.seq, { kind: record.kind, station: record.station });
		else if (record.t === "pause") state.pauses.push(record);
		else if (record.t === "end") state.end = record;
	}
	return result;
}

export function latestOpen(entries: readonly EntryLike[]): JourneyState | undefined {
	return [...journeys(entries).values()].filter((state) => !state.end).at(-1);
}
