// The rails-ui module's state contract: what the band above the prompt draws. Self-contained, as Claude Code
// requires; the module makes a Band from what `hook.ts view` prints (src/claude/view.ts).

/** The journey the band shows while it is at a station. */
export type Band = {
  rail: string
  station: string
  seq: number
  kind: 'drive' | 'ask' | 'run' | 'spawn'
  /** When the journey reached the station, in ms since the epoch. */
  since: number
  /** The stations done so far, latest last; a run says whether its command passed. */
  done: { station: string; ok?: boolean }[]
  /** spawn: the subagent's tool calls so far, the last one, and when it last wrote (ms). */
  activity?: { calls: number; tool?: string; at: number }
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
    }
  }
}
