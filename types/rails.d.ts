// Types for rail.js. Put "// @ts-check" and a reference to this file at the top of rail.js,
// and your editor checks the rail without changing how pi runs it. Copied by /rail new from agent-rails.

/** An input or output shape: "text", "number", "boolean", "a | b" (choices), "text?" (optional), "text[]", [shape], { key: shape }. */
type RailShape = string | RailShape[] | { [key: string]: RailShape };

/** A declared station. Make one with drive, spawn, run, ask, tool or think. */
interface RailStation {
  readonly __station: "drive" | "spawn" | "run" | "ask" | "tool" | "think";
}

interface RailThinkOptions {
  /** The shape of the value the model answers with. */
  output: RailShape;
}

/** A tool step's outcome. A call a guard refused or that failed has ok false and the reason in text. */
interface RailToolResult {
  ok: boolean;
  text: string;
  details: unknown;
}

interface RailAgentOptions {
  /** The tools the station may use; calls to every other tool are blocked. */
  tools?: string[];
  /** Skills whose text goes into the station prompt. */
  skills?: string[];
  /** The shape of the value the station answers with. Without it you get { said }. */
  output?: RailShape;
}

interface RailRunOptions {
  /** Allow network access inside the sandbox. */
  net?: boolean;
  /** Seconds before the command is stopped. Default 600. */
  timeout?: number;
}

interface RailRunResult {
  ok: boolean;
  code: number;
  stdout: string;
  stderr: string;
  sandbox: string;
}

interface RailQuestion {
  /** The evidence the person decides on. Long text is folded; the person can open it in full. */
  text?: string;
  /** What the person can pick. The answer is the label; a description says in a few words what the choice does. */
  choices: (string | { label: string; description?: string })[];
  /** Ask for a comment on every choice but the first; the answer becomes { choice, comment }. */
  comment?: boolean;
}

/** The journey: every call is one numbered step in the logbook. */
interface RailJourney {
  drive(station: string, vars?: Record<string, unknown>): Promise<any>;
  spawn(station: string, vars?: Record<string, unknown>): Promise<any>;
  run(station: string, args?: string[]): Promise<RailRunResult>;
  ask(station: string, question: RailQuestion): Promise<string | { choice: string; comment: string }>;
  /** Calls the station's pi tool with args, as the agent would, through every guard. pi only. */
  tool(station: string, args?: Record<string, unknown>): Promise<RailToolResult>;
  /** One model call without tools, filled with vars; the value matches the station's output. pi only. */
  think(station: string, vars?: Record<string, unknown>): Promise<any>;
  /** Today's date as YYYY-MM-DD, recorded so it replays. */
  today(): Promise<string>;
}

interface RailDefinition {
  /** One sentence: what the rail does and when to use it. */
  description: string;
  /** true: the agent may start this rail itself with rail_board, and it is listed in the agent's prompt. */
  modelInvocation?: boolean;
  input?: RailShape;
  stations: Record<string, RailStation>;
  run(j: RailJourney, input: any): Promise<unknown>;
}

/** A rail; export it with "export default rail({...})". */
declare function rail(definition: RailDefinition): RailDefinition;
/** One turn of this session's agent, limited to options.tools. */
declare function drive(brief: string | string[], options?: RailAgentOptions): RailStation;
/** A fresh pi process with only options.tools. */
declare function spawn(brief: string | string[], options?: RailAgentOptions): RailStation;
/** A command without a shell, in the project folder. */
declare function run(argv: string[], options?: RailRunOptions): RailStation;
/** A question to the person. */
declare function ask(title?: string): RailStation;
/** One call of a pi tool, such as "grep" or "read", made by the rail without a model turn. */
declare function tool(name: string): RailStation;
/** One model call with no tools; its answer is checked against options.output. */
declare function think(brief: string | string[], options: RailThinkOptions): RailStation;
