// What `hook.ts view` prints: where the session's latest journey stands. The rails-ui hooks module reads it and
// imports this type, so the file imports nothing.

/** One finished step of a journey, as the logbook has it. */
export type ViewStep = { seq: number; kind: string; station: string };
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
			/** drive: the station's brief has been handed to the agent. ask: the question has been put to the owner. */
			shown?: boolean;
			/** ask: the station's title, a short question. */
			title?: string;
			/** ask: the question as the owner should see it. With comment, every choice but the first takes an optional note. */
			question?: { text: string; choices: { label: string; description?: string }[]; comment: boolean };
	  }
	| { kind: "ended"; rail: string; journey: string; steps: ViewStep[]; outcome: "done" | "failed" | "aborted"; error?: string };
