// The rails-ui module's state contract: what the band above the prompt draws. Self-contained, as Claude Code
// requires; the module makes a Band from what `hook.ts view` prints (src/claude/view.ts).

/** The journey the band shows while it is at a station. */
export type Band = {
  rail: string
  journey: string
  station: string
  seq: number
  kind: 'drive' | 'ask' | 'run' | 'spawn'
  /** When the journey reached the station, in ms since the epoch. */
  since: number
  /** The station's place among the rail's stations (1-based) and how many there are. */
  index: number
  total: number
  /** Set once the journey is over: done, aborted, or failed with the reason. The band stays until the owner's next prompt. */
  end?: string
  /** The stations done so far, latest last; a run says whether its command passed. */
  done: { station: string; ok?: boolean }[]
  /** drive: the station waits for the owner instead of working: paused on its tool limit, or after the owner's own turn. */
  held?: string
  /** Spawn subagents that run in the background. */
  background?: number
  /** spawn: the subagent's tool calls so far, the last one, and when it last wrote (ms). */
  activity?: { calls: number; tool?: string; at: number }
}

/** A journey's logbook as the pane shows it: one row per step, its value in a few lines for when it is unfolded. */
export type LogPage = {
  journey: string
  rail: string
  /** The journey's input, a line per field. */
  input: string[]
  /** The journey has not ended: the pane offers resume and abort. */
  isOpen: boolean
  /** Where an open journey stands: its station and what it waits for. */
  at?: string
  /** How it ended: done, aborted, or failed with the reason. */
  end?: string
  steps: { seq: number; kind: string; station: string; mark: string; after: string; lines: string[] }[]
}

declare module 'claude-code' {
  interface PluginState {
    rails: {
      /** What the band shows; null when no journey runs. */
      band: Band | null
      /** The time the band counts to, in ms; a timer moves it while a station works. */
      now: number
      /** The station each rail_submit call answered, by tool_use_id, for its card in the transcript. */
      submits: Record<string, { rail: string; station: string; seq: number }>
      /** The journey the logbook pane shows; null before /rails:rail log. */
      logbook: LogPage | null
      /** The steps unfolded in the logbook pane, by seq. */
      unfolded: number[]
    }
  }
}
