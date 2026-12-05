// The rails plugin's hooks module: what Claude Code draws for a journey. The engine stays in the command hooks
// (src/claude/hook.ts); this module only reads where the journey stands, through `hook.ts view`, draws it, and
// asks the owner the rail's questions in Claude Code's own dialog. Without it (a Claude Code without hooks
// modules), rails work as before, in plain text.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Answer, CheckedRail, CheckedSkill, JourneyLog, ListedRail, SpawnBrief, SpawnDone, View } from '../src/claude/view.ts'
import type { Band, LogPage } from './state'

/** A journey at a station; at an ask, the view carries the question. */
type Asking = Extract<View, { station: string }>

/** Questions this module has opened the dialog for, by journey and step, so a question is asked once. */
const asked = new Set<string>()
/** Whether this session has a person to ask: then the engine leaves the questions to this module. */
const session = { attached: false }

const band = atom({ plugin: 'rails', key: 'band' } as const, null)
const clock = atom({ plugin: 'rails', key: 'now' } as const, 0)
const submits = atom({ plugin: 'rails', key: 'submits' } as const, {})
const logbook = atom({ plugin: 'rails', key: 'logbook' } as const, null)
const unfolded = atom({ plugin: 'rails', key: 'unfolded' } as const, [])
const PANE = 'rails-log'
/** Whether the logbook pane has been opened: then each new step redraws it. */
const pane = { isOpen: false }
/** A journey that ended while this session watched it: the band shows its end until the owner's next own prompt. */
const finished: { journey?: string } = {}
/** The view drawn last, to tell what changed: a station done, a journey ended. */
const seen: { view?: View } = {}
/** While a station works, a timer moves the band's clock each second, and looks again every third while a command or subagent runs (the stop holds every other event then). */
const ticking: { timer?: { cancel(): void }; ticks: number; busy: boolean } = { ticks: 0, busy: false }

/** Runs `hook.ts <command>` and reads its JSON; undefined when the engine cannot say (the reason goes to the debug log). */
async function engine<T>($: EngineInterface, command: string, args?: string): Promise<T | undefined> {
  const env = await $.process.hookEnv()
  const ran = await $.process.run(
    ['node', '--experimental-strip-types', '--no-warnings', `${env.CLAUDE_PLUGIN_ROOT}/src/claude/hook.ts`, command],
    { env, stdin: JSON.stringify({ session_id: env.CLAUDE_CODE_SESSION_ID, ...(args === undefined ? {} : { args }) }) },
  )
  if (ran.exitCode !== 0) {
    $.ui.log(`rails ${command} failed: ${(ran.stderr || ran.stdout).trim().slice(0, 300)}`, { to: 'debug' })
    return undefined
  }
  return JSON.parse(ran.stdout)
}

/** Where the session's latest journey stands (`hook.ts view`, or `attach`, `asking`). */
function look($: EngineInterface, command: 'view' | 'attach' | 'asking' = 'view'): Promise<View | undefined> {
  return engine<View>($, command)
}

/** What the band shows for a view: the journey at its station, a journey just ended, or null. */
function bandOf(view: View | undefined, last: Band | null): Band | null {
  if (view?.kind === 'ended' && finished.journey === view.journey && last?.journey === view.journey) {
    const end = view.outcome === 'failed' ? `failed${view.error ? `: ${view.error.slice(0, 120)}` : ''}` : view.outcome
    return { ...last, done: doneOf(view.steps), end }
  }
  if (!view || !('station' in view)) return null
  const { rail, journey, station, seq, kind, since, steps, activity, place } = view
  return {
    rail, journey, station, seq, kind,
    since: Date.parse(since),
    index: place.index,
    total: place.total,
    done: doneOf(steps),
    ...(view.kind === 'drive' && view.paused ? { held: `paused: ${view.paused}` } : view.kind === 'drive' && view.aside ? { held: 'waits while you talk' } : {}),
    ...(view.background ? { background: view.background } : {}),
    ...(activity ? { activity: { calls: activity.calls, ...(activity.tool ? { tool: activity.tool } : {}), at: Date.parse(activity.at) } } : {}),
  }
}

function doneOf(steps: { station: string; ok?: boolean }[]): Band['done'] {
  return steps.map(step => (step.ok === undefined ? { station: step.station } : { station: step.station, ok: step.ok }))
}

/** Toasts for what happened between two views of one journey: a command or subagent done, the journey's end. */
function newsOf(before: View | undefined, after: View | undefined): string[] {
  if (!before || !after || !('journey' in before) || !('journey' in after) || before.journey !== after.journey) return []
  const news = after.steps
    .filter(step => !before.steps.some(old => old.seq === step.seq))
    .flatMap(step => (step.kind === 'run' ? [step.ok ? `✓ ${step.station} passed` : `✗ ${step.station} failed`] : step.kind === 'spawn' ? [`✓ ${step.station}: subagent done`] : []))
  if (after.kind === 'ended' && before.kind !== 'ended') {
    news.push(after.outcome === 'done' ? `${after.rail} done` : after.outcome === 'aborted' ? `${after.rail} aborted` : `${after.rail} failed${after.error ? `: ${after.error.slice(0, 120)}` : ''}`)
  }
  return news
}

async function refresh($: EngineInterface, command: 'view' | 'attach' = 'view'): Promise<View | undefined> {
  try {
    const view = await look($, command)
    const before = seen.view
    seen.view = view
    for (const text of newsOf(before, view)) $.ui.toast(text)
    if (view?.kind === 'ended' && before && 'station' in before && before.journey === view.journey) finished.journey = view.journey
    // The pane follows the session's journey, a new one too.
    if (pane.isOpen && moved(before, view)) await reloadLog($, view && 'journey' in view ? view.journey : undefined)
    const shown = bandOf(view, await read($, band))
    const now = await $.clock.now()
    await update($, band, () => shown)
    await update($, clock, () => now)
    const working = shown !== null && shown.kind !== 'ask' && !shown.end && !shown.held
    if (working && !ticking.timer) ticking.timer = $.clock.every(1000, () => void tick($))
    if (!working && ticking.timer) {
      ticking.timer.cancel()
      ticking.timer = undefined
    }
    return view
  } catch (error) {
    $.ui.log(`rails band: ${error}`, { to: 'debug' })
    return undefined
  }
}

async function tick($: EngineInterface): Promise<void> {
  ticking.ticks += 1
  const now = await $.clock.now()
  await update($, clock, () => now)
  const kind = seen.view?.kind
  const background = seen.view && 'background' in seen.view && seen.view.background
  if (ticking.ticks % 3 !== 0 || ticking.busy || background || (kind !== 'spawn' && kind !== 'run')) return
  ticking.busy = true
  try {
    await refresh($)
  } finally {
    ticking.busy = false
  }
}

/** 75 s as 1:15. */
function clockText(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

/** A submitted value in a few lines: each field on its own, long text cut, lists and objects counted. */
function summaryOf(value: unknown, fields = 6): string[] {
  let v = value
  if (typeof v === 'string') {
    try {
      v = JSON.parse(v)
    } catch {}
  }
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return [shortOf(v)]
  const entries = Object.entries(v)
  const lines = entries.slice(0, fields).map(([key, field]) => `${key}: ${shortOf(field)}`)
  return entries.length > fields ? [...lines, `${entries.length - fields} more`] : lines
}

function shortOf(value: unknown, width = 90): string {
  if (typeof value === 'string') {
    const line = value.replace(/\s+/g, ' ').trim()
    return line.length > width ? `${line.slice(0, width - 1)}…` : line
  }
  if (Array.isArray(value)) {
    const first = value.length ? ` · ${shortOf(value[0], 60)}` : ''
    return `${value.length} item${value.length === 1 ? '' : 's'}${first}`
  }
  if (value && typeof value === 'object') {
    const keys = Object.keys(value)
    return `{ ${keys.slice(0, 4).join(', ')}${keys.length > 4 ? ', …' : ''} }`
  }
  return String(value)
}

/** Whether a journey took a step or changed its state between two views. */
function moved(before: View | undefined, after: View | undefined): boolean {
  if (!before || !after || before.kind !== after.kind) return before !== after
  if (!('journey' in before) || !('journey' in after)) return false
  return before.journey !== after.journey || before.steps.length !== after.steps.length
}

/** `/rails:rail list`: each rail with where it lives, whether the agent may start it, and what keeps it from running. */
function listText(rails: ListedRail[], home: string): string {
  if (!rails.length) return 'No rails. Put one in .claude/rails/<name>/rail.js or ~/.claude/rails/<name>/rail.js.'
  const width = Math.max(...rails.map(rail => rail.name.length))
  return rails
    .map(rail => {
      const badges = [rail.scope, ...(rail.mayStart ? ['agent may start'] : []), ...(!rail.loads ? ['does not load'] : rail.problems.length ? ['cannot run'] : [])]
      const lines = [`${rail.name.padEnd(width)}  ${badges.join(' · ')}`, `  ${oneLine(rail.description, 110)}`]
      for (const problem of foldProblems(rail.problems)) lines.push(`  ✗ ${problem}`)
      lines.push(`  ${home && rail.dir.startsWith(home) ? `~${rail.dir.slice(home.length)}` : rail.dir}`)
      return lines.join('\n')
    })
    .join('\n\n')
}

/** The engine's problems, the missing skills folded into one line. */
function foldProblems(problems: string[]): string[] {
  const skills = new Set<string>()
  const other: string[] = []
  for (const problem of problems) {
    const skill = /skill (\S+) is not installed/.exec(problem)?.[1]
    if (skill) skills.add(skill)
    else other.push(problem)
  }
  return [...(skills.size ? [`skill${skills.size === 1 ? '' : 's'} missing: ${[...skills].join(', ')}`] : []), ...other]
}

function skillText(skill: CheckedSkill): string {
  if (skill.status === 'missing') return `${skill.name} ✗ missing`
  if (skill.status === 'installed') return `${skill.name} ✓`
  if (skill.status === 'not known yet') return `${skill.name} ? not known yet`
  return `${skill.name} ✓ bundled${skill.differs ? ` (differs from ${skill.differs}${skill.reason ? `: ${skill.reason}` : ''})` : ''}`
}

/** `/rails:rail check <name>`: the rail's input and its stations as a tree, each skill marked bundled, installed or missing. */
function checkText(rail: CheckedRail): string {
  const width = Math.max(...rail.stations.map(station => station.id.length))
  const rows = rail.stations.map((station, i) => {
    const branch = i === rail.stations.length - 1 ? '└─' : '├─'
    let what: string
    if (station.kind === 'run') what = `run · ${station.argv.join(' ')}${station.net ? ' · network' : ''}`
    else if (station.kind === 'ask') what = `ask · ${station.title}`
    else if (station.kind === 'tool') what = `tool · ${station.tool} · not supported in Claude Code`
    else if (station.kind === 'think') what = 'think · → value · not supported in Claude Code'
    else {
      const parts = [station.kind, `tools: ${station.tools.join(', ') || 'none'}`]
      if (station.skills.length) parts.push(`skills: ${station.skills.map(skillText).join(', ')}`)
      if (station.output) parts.push('→ value')
      what = parts.join(' · ')
    }
    return `${branch} ${station.id.padEnd(width)}  ${what}`
  })
  const input = rail.input.length ? `input: ${rail.input.map(field => (field.required ? `${field.name}*` : field.name)).join(', ')}` : 'input: none'
  return [`${rail.name} (${rail.hash})${rail.mayStart ? ' · agent may start' : ''}`, oneLine(rail.description, 1000), input, ...rows].join('\n')
}

function oneLine(text: string, width: number): string {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > width ? `${line.slice(0, width - 1)}…` : line
}

/** A journey's logbook as the pane draws it. */
function pageOf(log: JourneyLog, view?: View): LogPage {
  const start = Date.parse(log.at)
  const input = log.input && typeof log.input === 'object' && Object.keys(log.input).length ? summaryOf(log.input) : []
  const at = log.isOpen && view && 'station' in view && view.journey === log.journey ? `${view.station} #${view.seq} · ${DOING[view.kind]}` : undefined
  const end = log.end ? (log.end.outcome === 'failed' ? `failed${log.end.error ? `: ${oneLine(log.end.error, 200)}` : ''}` : log.end.outcome) : undefined
  return {
    journey: log.journey,
    rail: log.rail,
    input,
    isOpen: log.isOpen,
    ...(at ? { at } : {}),
    ...(end ? { end } : {}),
    steps: log.steps.map(step => {
      const ok = step.kind === 'run' ? Boolean((step.value as { ok?: unknown } | null)?.ok) : undefined
      return {
        seq: step.seq,
        kind: step.kind,
        station: step.station,
        mark: ok === undefined ? '' : ok ? ' ✓' : ' ✗',
        after: `at ${clockText(Date.parse(step.at) - start)}`,
        lines: [...summaryOf(step.value, 12), ...(step.nudged ? ['(the agent was reminded to submit)'] : [])],
      }
    }),
  }
}

/** Reads a journey's logbook for the pane: the one named, or the session's latest. */
async function reloadLog($: EngineInterface, journey: string | undefined): Promise<Answer | undefined> {
  const said = await engine<Answer>($, 'answer', journey ? `log ${journey}` : 'log')
  if (said?.kind === 'log') {
    const page = pageOf(said.log, seen.view)
    const before = await read($, logbook)
    await update($, logbook, () => page)
    if (before?.journey !== page.journey) await update($, unfolded, () => [])
  }
  return said
}

/** The pane's abort button: the engine closes the journey, the band and the pane follow. */
async function abortJourney($: EngineInterface): Promise<void> {
  const said = await engine<Answer>($, 'answer', 'abort')
  // A closed journey gets its toast from the band's refresh; only "nothing to abort" needs one here.
  if (said?.kind === 'said' && !said.text.startsWith('Journey ')) $.ui.toast(said.text)
  await refresh($)
  await reloadLog($, (await read($, logbook))?.journey)
}

/** The words of /rails:rail this module answers itself, without the model. */
const ANSWERED = new Set(['list', 'check', 'log'])

const RAIL = /rail_(submit|board)$/

type RailCall = { tool: string; tool_use_id?: string; input: unknown }

/** One rail call's card: the station a value answered and the value in a few lines, or the rail boarded. */
function card($: EngineInterface, e: Parameters<EngineInterface['ui']['resolve']>[0], call: RailCall, known: Record<string, { rail: string; station: string; seq: number }>) {
  const args = (call.input ?? {}) as { rail?: unknown; input?: unknown; value?: unknown }
  let title: string
  let lines: string[]
  if (/rail_board$/.test(call.tool)) {
    title = `Boarded ${String(args.rail ?? 'a rail')}`
    lines = args.input && typeof args.input === 'object' && Object.keys(args.input).length ? summaryOf(args.input) : []
  } else {
    const at = call.tool_use_id ? known[call.tool_use_id] : undefined
    title = at ? `${at.rail} › ${at.station} #${at.seq} · value recorded` : 'Value recorded'
    lines = summaryOf(args.value)
  }
  const { Box, Text } = $.ui.resolve(e)
  return (
    <Box flexDirection="column" borderStyle="round" paddingX={1}>
      <Text bold>{title}</Text>
      {lines.length ? <Text dimColor>{lines.join('\n')}</Text> : null}
    </Box>
  )
}

/** The logbook as text, where no pane can be placed. */
function logText(page: LogPage): string {
  return [
    `${page.rail} · ${page.journey} · ${page.isOpen ? 'open: /rails:rail resume or abort' : page.end}`,
    ...(page.at ? [`at ${page.at}`] : []),
    ...page.input.map(line => `  ${line}`),
    ...page.steps.flatMap(step => [`#${step.seq} ${step.station}${step.mark}  ${step.kind} · ${step.after}`, ...step.lines.map(line => `    ${line}`)]),
  ].join('\n')
}

const DOING = { drive: 'agent works', ask: 'waits for you', run: 'command runs', spawn: 'subagent works' } as const

/** The question as a card in the transcript: where it comes from, the rail's text, and what each choice does. */
function cardOf(view: Asking): string {
  const question = view.question
  const choices = (question?.choices ?? []).map(c => `- **${c.label}**${c.description ? ` — ${c.description}` : ''}`)
  return [`**${view.rail} › ${view.station}** · ${view.title ?? ''}`, '', question?.text ?? '', '', ...choices].join('\n')
}

/** True when a typed answer starts with a choice or its number, as the engine reads a typed answer. */
function readsAsChoice(text: string, labels: string[]): boolean {
  const number = /^(\d+)\b/.exec(text)?.[1]
  if (number) return Number(number) >= 1 && Number(number) <= labels.length
  return labels.some(label => text.toLowerCase().startsWith(label.toLowerCase()))
}

/**
 * Puts the rail's question to the owner: the card, then the dialog with the choices; with a comment, every choice
 * but the first gets a second dialog for an optional note, as in pi. The answer goes in as the owner's prompt,
 * which the engine reads as before. Dismissed, the owner answers with a message instead.
 */
/** Opens the dialog; the engine's tool guard refuses AskUserQuestion at an ask unless `asking` came just before. */
async function dialog($: EngineInterface, question: string, options: string[]): Promise<string> {
  await look($, 'asking')
  return $.ui.ask(question, { header: 'rail', options })
}

/** Claude Code's dialog takes at most four options; more choices go in pages of three and a "More…" that turns the page. */
const PAGE = 4
const MORE = 'More…'
async function pickFrom($: EngineInterface, question: string, labels: string[]): Promise<string> {
  if (labels.length <= PAGE) return dialog($, question, labels)
  const pages = Math.ceil(labels.length / (PAGE - 1))
  for (let page = 0; ; page = (page + 1) % pages) {
    const options = [...labels.slice(page * (PAGE - 1), (page + 1) * (PAGE - 1)), MORE]
    const pick = await dialog($, `${question} (${page + 1}/${pages})`, options)
    if (pick !== MORE) return pick
  }
}

async function askOwner($: EngineInterface, view: Asking): Promise<void> {
  const question = view.question
  if (!question) return
  const labels = question.choices.map(c => c.label)
  await $.session.append({ message: { type: 'system', content: [{ type: 'text', text: cardOf(view) }], name: 'rails.ask', data: { journey: view.journey, seq: view.seq } } })
  $.ui.notify(`${view.rail} › ${view.station}: ${view.title ?? 'waits for you'}`).catch(() => undefined)
  const later = (why?: unknown) => {
    if (why) $.ui.log(`rails ask: ${why}`, { to: 'debug' })
    $.ui.toast('Answer the rail with your next message: a choice or its number, then a note.')
  }
  for (let round = 0; round < 3; round++) {
    let pick: string
    try {
      pick = await pickFrom($, view.title ?? 'Your choice?', labels)
    } catch (error) {
      return later(error)
    }
    let answer = pick
    const index = labels.indexOf(pick)
    if (index < 0 && !readsAsChoice(pick, labels)) {
      $.ui.toast(`Start with one of: ${labels.join(', ')}.`)
      continue
    }
    if (index > 0 && question.comment) {
      let note: string
      try {
        note = await dialog($, `A note for "${pick}"?`, ['No note', 'Back'])
      } catch (error) {
        return later(error)
      }
      if (note === 'Back') continue
      if (note !== 'No note') answer = `${pick}: ${note}`
    }
    await $.prompt.submit({ text: answer })
    return
  }
  later()
}

/** The agent type the rail's spawn stations run as; the engine holds each to its station's tools. */
const STATION_AGENT = 'rails:station'
const STATION_PROMPT = [
  'You run one station of a rail: a program that drives a task step by step. The task is your first message.',
  'Do only what it asks, with the tools it names; calls to other tools are blocked.',
  'Your last message is your answer: when the task asks for JSON, end with the JSON value alone.',
].join(' ')
/** Native subagents: whether this session runs spawn stations as background agents, and the ones it started. */
const native = { on: false, type: STATION_AGENT, agents: new Set<string>(), starting: false }

/** Background agents, when the session has them: the station agent is registered, and the engine leaves spawns to us. */
async function goNative($: EngineInterface): Promise<void> {
  try {
    const { isBackgroundEnabled } = await $.agent.limits()
    if (isBackgroundEnabled)
      native.type = (await $.agent.register({ name: 'station', description: 'Runs one spawn station of a rail. Only the rails plugin starts it.', prompt: STATION_PROMPT })).agent
    native.on = isBackgroundEnabled
  } catch (error) {
    $.ui.log(`rails native agents: ${error}`, { to: 'debug' })
    native.on = false
  }
  await engine($, 'native', JSON.stringify({ on: native.on }))
}

/** Starts a background subagent for each spawn station that waits for one; on a refusal the stop runs them itself. */
async function startSpawns($: EngineInterface): Promise<void> {
  if (native.starting) return
  native.starting = true
  try {
    for (const brief of (await engine<SpawnBrief[]>($, 'spawns')) ?? []) {
      if (brief.agent) continue
      // The engine's guard knows this Agent call as ours by its toolu_plugin_ id and the brief's first line, which names the station.
      const started = await $.agent.spawn({ prompt: brief.prompt, description: `${brief.rail} › ${brief.station}`, subagentType: native.type })
      if (!started.agentId) {
        $.ui.log(`rails spawn refused: ${'deny' in started ? started.deny : 'no agent'}`, { to: 'debug' })
        native.on = false
        await engine($, 'native', JSON.stringify({ on: false }))
        await $.prompt.submit({ text: `Next station: ${brief.rail} › ${brief.station}` })
        return
      }
      native.agents.add(started.agentId)
      await engine($, 'spawned', JSON.stringify({ seq: brief.seq, agent: started.agentId, attempt: brief.attempt }))
    }
  } finally {
    native.starting = false
  }
}

/** After a subagent's answer: start the next ones, or let the rail take its next step with a prompt or a question. */
async function moveOn($: EngineInterface, view: View | undefined): Promise<void> {
  if (view?.kind === 'ended' && view.held && !asked.has(`${view.journey}:end`)) {
    asked.add(`${view.journey}:end`)
    await $.prompt.submit({ text: `Rail ${view.rail} done` })
    return
  }
  if (!view || !('station' in view)) return
  if (view.kind === 'spawn' && view.background) return startSpawns($)
  const key = `${view.journey}:${view.seq}:${view.asides ?? 0}`
  if (asked.has(key)) return
  // A drive's brief, a command or the next subagents all start from a turn's stop: this prompt gives the rail one.
  if ((view.kind === 'drive' && !view.shown) || view.kind === 'run' || view.kind === 'spawn') {
    asked.add(key)
    await $.prompt.submit({ text: `Next station: ${view.rail} › ${view.station}` })
  } else if (view.kind === 'ask' && view.shown && view.question) {
    asked.add(key)
    await askOwner($, view)
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    // Only a session with a person in it gets the dialog; in claude -p the question stays in the chat.
    session.attached = e.isInteractive
    await refresh($, session.attached ? 'attach' : 'view')
    if (session.attached) await goNative($)
    return started
  })

  // The station agent is the rail's alone: the model never delegates to it.
  on('agent.offer', { agent: STATION_AGENT }, () => ({ isOffered: false }))

  // A drawing that fails must not hold up the event it rides on: each .catch lets the event go on (next replays
  // what an earlier call settled to). A journey moves at the stop (the next brief, a command, a subagent, a
  // question), when the owner answers, and when the agent submits a value or boards a rail.
  on('classic.Stop', async ($, e, next) => {
    const stopped = await next(e)
    await refresh($)
    return stopped
  }).catch(($, e, next) => next(e))

  on('prompt.submit', async ($, e, next) => {
    // The owner's own prompt moves on from a finished journey: its band goes.
    if (e.origin.kind !== 'plugin') finished.journey = undefined
    const entered = await next(e)
    await refresh($)
    return entered
  }).catch(($, e, next) => next(e))

  on('tool.call', async ($, e, next) => {
    const at = seen.view
    if (/rail_submit$/.test(e.tool) && e.tool_use_id && at && 'station' in at) {
      const id = e.tool_use_id
      await update($, submits, all => ({ ...all, [id]: { rail: at.rail, station: at.station, seq: at.seq } }))
    }
    const ran = await next(e)
    if (/rail_(submit|board)$/.test(e.tool)) await refresh($)
    return ran
  }).catch(($, e, next) => next(e))

  // The owner is asked once the turn is over: a prompt can only be submitted from here.
  on('turn.complete', async ($, e, next) => {
    const completed = await next(e)
    if (!session.attached) return completed
    if (e.agentId) {
      // One of the rail's subagents ended: its answer is the station's value, or it is asked again.
      // Ours by id, or while subagents run for the rail: after a reload the engine still knows its agents.
      const waiting = seen.view?.kind === 'spawn' && !!seen.view.background
      if (!native.agents.delete(e.agentId) && !waiting) return completed
      const done = await engine<SpawnDone>($, 'spawn-done', JSON.stringify({ agent: e.agentId, answer: e.answer ?? '', failed: e.isAborted || !e.answer }))
      if (done?.kind === 'retry') $.ui.toast(`A subagent's answer was rejected (${done.problem}); it runs again.`)
      if (done?.kind === 'failed') $.ui.toast(`A subagent gave no valid answer twice: ${done.problem}`)
      if (done?.kind === 'ignored') return completed
      await moveOn($, await refresh($))
      return completed
    }
    const view = await refresh($)
    if (view?.kind === 'spawn' && view.background) {
      await startSpawns($)
      return completed
    }
    // A finished journey's result goes to the agent the way a brief does, with a short prompt.
    if (view?.kind === 'ended' && view.held && !e.isAborted && !asked.has(`${view.journey}:end`)) {
      asked.add(`${view.journey}:end`)
      await $.prompt.submit({ text: `Rail ${view.rail} done` })
      return completed
    }
    if (!view || !('station' in view)) return completed
    // Due: a brief nobody has handed over, or a question that has been put.
    const due = view.kind === 'drive' ? !view.shown : view.kind === 'ask' && view.shown
    if (!due) return completed
    // An aside of the owner's puts an open question again once its turn is over.
    const key = `${view.journey}:${view.seq}:${view.asides ?? 0}`
    if (asked.has(key)) return completed
    if (view.kind === 'drive') {
      // The engine left the next brief to this prompt, which its UserPromptSubmit hook fills in. Not after an Esc.
      if (e.isAborted) return completed
      asked.add(key)
      await $.prompt.submit({ text: `Next station: ${view.rail} › ${view.station}` })
    } else if (view.kind === 'ask' && view.question) {
      asked.add(key)
      await askOwner($, view)
    }
    return completed
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const shown = await read($, band)
    if (e.props.hasSurvey || !shown) return next(e)
    const now = await read($, clock)
    const { Box, Text } = $.ui.resolve(e)
    const done = shown.done.slice(-4).map(d => `${d.station}${d.ok === false ? ' ✗' : ' ✓'}`)
    const more = shown.done.length > 4 ? `${shown.done.length - 4} more · ` : ''
    const activity = shown.activity
    if (shown.end) {
      return (
        <Box flexDirection="column">
          <Text>
            <Text bold>{shown.rail}</Text> {shown.end} <Text dimColor>· {shown.done.length} steps · /rails:rail log</Text>
          </Text>
        </Box>
      )
    }
    return (
      <Box flexDirection="column">
        <Text>
          <Text bold>{shown.rail}</Text> › {shown.station} <Text dimColor>{`${shown.index}/${shown.total}`}</Text> · {shown.held ?? (shown.background ? `${shown.background} subagent${shown.background > 1 ? 's' : ''} in the background` : DOING[shown.kind])}
          {shown.held ? <Text dimColor> · /rails:rail resume</Text> : shown.kind === 'ask' ? '' : ` · ${clockText(now - shown.since)}`}
        </Text>
        {shown.kind === 'spawn' ? (
          <Text dimColor>
            {activity
              ? `  subagent: ${activity.calls ? `${activity.calls} tool call${activity.calls === 1 ? '' : 's'}, last ${activity.tool}` : 'thinking'} · last output ${clockText(now - activity.at)} ago`
              : '  subagent starting'}
          </Text>
        ) : null}
        {done.length ? <Text dimColor>{`  ${more}${done.join(' · ')}`}</Text> : null}
      </Box>
    )
  })

  // rail_submit and rail_board calls as a short card instead of their raw JSON, as a row of their own or inside the
  // line Claude Code folds a run of calls into; ctrl+o still shows each call in full.
  on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
    const call = e.props
    if (!RAIL.test(call.tool) || call.isRunning || call.isErrored || call.isInterrupted || call.isExpanded) return next(e)
    return card($, e, call, await read($, submits))
  })

  on('ui.render', { component: 'ToolGroup' }, async ($, e, next) => {
    const { calls, isActive, isExpanded } = e.props
    const rails = calls.filter(call => RAIL.test(call.tool) && !call.isRunning && !call.isErrored && !call.isInterrupted)
    if (isExpanded || isActive || !rails.length) return next(e)
    const known = await read($, submits)
    const { Box } = $.ui.resolve(e)
    const others = calls.length > rails.length ? await next(e) : null
    return (
      <Box flexDirection="column">
        {others}
        {rails.map(call => card($, e, call, known))}
      </Box>
    )
  })

  // list, check and log need no model: the module answers them in place, the log in a pane. Everything else
  // (start, resume, abort) goes to the command, whose prompt the engine's UserPromptSubmit hook reads.
  on('command.run', async ($, e, next) => {
    if (!/^(rails:)?rail$/.test(e.command) || !session.attached) return next(e)
    const [word = 'list', name] = e.args.trim().split(/\s+/).filter(Boolean)
    if (!ANSWERED.has(word)) return next(e)
    if (word === 'log') {
      const said = await reloadLog($, name)
      if (said?.kind !== 'log') return { text: said?.kind === 'said' ? said.text : 'rails: the logbook could not be read.', isTextDisplayOnly: true }
      pane.isOpen = true
      const opened = await $.ui.open({ id: PANE, title: `Logbook · ${said.log.rail}` })
      if (opened.isPlaced) return { text: `Logbook of ${said.log.rail} (${said.log.journey}) opened in a pane; ctrl+x tab moves into it.`, isTextDisplayOnly: true }
      return { text: logText(pageOf(said.log, seen.view)), isTextDisplayOnly: true }
    }
    const said = await engine<Answer>($, 'answer', e.args)
    const text = !said ? 'rails: the engine did not answer; see the debug log.' : said.kind === 'list' ? listText(said.rails, said.home) : said.kind === 'check' ? checkText(said.rail) : said.kind === 'said' ? said.text : ''
    return { text, isTextDisplayOnly: true }
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Button, Text } = $.ui.resolve(e)
    const page = await read($, logbook)
    if (!page) return <Text dimColor>No journey in this session yet.</Text>
    const open = new Set(await read($, unfolded))
    const toggle = (seq: number) => update($, unfolded, list => (list.includes(seq) ? list.filter(s => s !== seq) : [...list, seq]))
    return (
      <Box flexDirection="column">
        <Text>
          <Text bold>{page.rail}</Text> <Text dimColor>{page.journey}</Text> · {page.isOpen ? 'open' : page.end}
        </Text>
        {page.at ? <Text>{`at ${page.at}`}</Text> : null}
        {page.input.length ? <Text dimColor>{page.input.join('\n')}</Text> : null}
        {page.isOpen ? (
          <Box flexDirection="row" gap={1}>
            <Button key="resume" label="Resume" hotkey="r" variant="primary" onPress={() => $.command.run({ command: 'rails:rail', args: 'resume' })} />
            <Button key="abort" label="Abort" hotkey="a" onPress={() => abortJourney($)} />
          </Box>
        ) : null}
        {page.steps.length ? <Text dimColor>{`Enter on a step shows its value${page.isOpen ? ' · r resume · a abort' : ''} · Esc leaves`}</Text> : <Text dimColor>No step finished yet.</Text>}
        {page.steps.map(step => (
          <Box key={`step:${step.seq}`} flexDirection="column">
            <Button key={`step:${step.seq}`} plain onPress={() => toggle(step.seq)}>
              {`${open.has(step.seq) ? '▾' : '▸'} #${step.seq} ${step.station}${step.mark}`} <Text dimColor>{`${step.kind} · ${step.after}`}</Text>
            </Button>
            {open.has(step.seq) ? <Text dimColor>{step.lines.map(line => `    ${line}`).join('\n')}</Text> : null}
          </Box>
        ))}
      </Box>
    )
  })

  on('ui.render', { plugin: 'rails', component: 'ask' }, async ($, e) => {
    const { Box, Markdown, Text } = $.ui.resolve(e)
    const asked = (e.props.data ?? {}) as { journey?: string; seq?: number }
    const shown = await read($, band)
    const isOpen = !!shown && !shown.end && shown.kind === 'ask' && shown.journey === asked.journey && shown.seq === asked.seq
    return (
      <Box flexDirection="column" borderStyle="round" paddingX={1}>
        <Markdown text={String(e.props.text)} />
        <Text dimColor>
          {isOpen ? 'Esc closes the dialog, and the rail still waits: answer with your next message, or /rails:rail abort.' : 'This question is closed.'}
        </Text>
      </Box>
    )
  })
}
