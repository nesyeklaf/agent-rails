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
			/** The station's place among the rail's stations, as the rail lists them (1-based), and how many there are. */
			place: { index: number; total: number };
			/** spawn: what the subagent has done so far, while it runs. */
			activity?: ViewActivity;
			/** drive: the station's brief has been handed to the agent. ask: the question has been put to the owner. */
			shown?: boolean;
			/** drive: the station stalled on its tool limit and waits for the owner's /rails:rail resume or abort. */
			paused?: string;
			/** The owner wrote in between this many times at this step; the module puts a question again after each. */
			asides?: number;
			/** spawn: subagents that run natively in the background for this step. */
			background?: number;
			/** The owner's own turns hold this step: no tool limits, and a drive station waits for /rails:rail resume. */
			aside?: true;
			/** ask: the station's title, a short question. */
			title?: string;
			/** ask: the question as the owner should see it. With comment, every choice but the first takes an optional note. */
			question?: { text: string; choices: { label: string; description?: string }[]; comment: boolean };
	  }
	| {
			kind: "ended";
			rail: string;
			journey: string;
			steps: ViewStep[];
			outcome: "done" | "failed" | "aborted";
			error?: string;
			/** The result waits for the module's prompt, which hands it to the agent. */
			held?: true;
	  };

/** A rail as `/rails:rail list` shows it. `mayStart`: the agent may board it (modelInvocation, and it can run). */
export type ListedRail = { name: string; scope: string; dir: string; description: string; loads: boolean; mayStart: boolean; problems: string[] };
/** A station's skill as `/rails:rail check` shows it: SkillStatus in define.ts. differs: the folder of an installed namesake whose files are not the bundled copy's; reason: why the two could not be compared. */
export type CheckedSkill = { name: string; status: "bundled" | "installed" | "missing" | "not known yet"; differs?: string; reason?: string };
/** A station as `/rails:rail check` shows it; a skill says where it comes from. */
export type CheckedStation =
	| { id: string; kind: "drive" | "spawn"; tools: string[]; skills: CheckedSkill[]; output: boolean }
	| { id: string; kind: "run"; argv: string[]; net: boolean }
	| { id: string; kind: "ask"; title: string }
	| { id: string; kind: "tool"; tool: string }
	| { id: string; kind: "think" };
export type CheckedRail = { name: string; hash: string; dir: string; description: string; mayStart: boolean; input: { name: string; required: boolean }[]; stations: CheckedStation[] };
/** One step of a journey in its logbook, with the value it recorded. */
export type LogStep = { seq: number; kind: string; station: string; at: string; value: unknown; nudged: boolean };
export type JourneyLog = {
	journey: string;
	rail: string;
	hash: string;
	input: unknown;
	at: string;
	steps: LogStep[];
	end?: { outcome: "done" | "failed" | "aborted"; error?: string; at: string };
	/** The journey has not ended: it can be resumed or aborted. */
	isOpen: boolean;
};
/** A spawn station that waits for a native subagent: what the rails-ui module starts it with (`hook.ts spawns`). */
export type SpawnBrief = {
	seq: number;
	rail: string;
	station: string;
	/** The subagent's task: the station's brief, with the reason when its last answer was rejected. */
	prompt: string;
	/** The Claude Code tools the subagent may call. */
	tools: string[];
	/** 1, or 2 after a rejected answer. */
	attempt: number;
	/** The subagent running this attempt, once the module started it. */
	agent?: string;
};
/** What `hook.ts spawn-done` makes of a subagent's answer. */
export type SpawnDone = { kind: "done" | "ignored" } | { kind: "retry" | "failed"; problem: string };
/** What `hook.ts answer` prints for `/rails:rail list|check|log|abort`: the data the rails-ui module draws, or what to say. */
export type Answer =
	| { kind: "list"; rails: ListedRail[]; home: string }
	| { kind: "check"; rail: CheckedRail }
	| { kind: "log"; log: JourneyLog; journeys: string[] }
	| { kind: "said"; text: string };
