// What `hook.ts view` prints: where the session's latest journey stands. The rails-ui hooks module reads it and
// imports this type, so the file imports nothing.

/** One finished step of a journey, as the logbook has it; a run step says whether its command passed. */
export type ViewStep = { seq: number; kind: string; station: string; ok?: boolean };
/** A spawn station's subagent while it runs: its tool calls so far, the last one, and when it last wrote. */
export type ViewActivity = { calls: number; tool?: string; at: string };
/** Where the session's latest journey stands, for the rails-ui module to draw. Reading it writes nothing. */
export type View =
	| { kind: "none" }
	| {
			kind: "drive" | "ask" | "run" | "spawn";
			rail: string;
			journey: string;
			station: string;
			seq: number;
			steps: ViewStep[];
			/** When the journey reached this station: the time of its latest logbook entry. */
			since: string;
			/** spawn: what the subagent has done so far, while it runs. */
			activity?: ViewActivity;
			/** drive: the station's brief has been handed to the agent. ask: the question has been put to the owner. */
			shown?: boolean;
			/** ask: the station's title, a short question. */
			title?: string;
			/** ask: the question as the owner should see it. With comment, every choice but the first takes an optional note. */
			question?: { text: string; choices: { label: string; description?: string }[]; comment: boolean };
	  }
	| { kind: "ended"; rail: string; journey: string; steps: ViewStep[]; outcome: "done" | "failed" | "aborted"; error?: string };
