// The rails plugin's hooks module: what Claude Code draws for a journey. The engine stays in the command hooks
// (src/claude/hook.ts); this module only reads where the journey stands, through `hook.ts view`, draws it, and
// asks the owner the rail's questions in Claude Code's own dialog. Without it (a Claude Code without hooks
// modules), rails work as before, in plain text.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { View } from '../src/claude/view.ts'
import type { Band } from './state'

/** A journey at a station; at an ask, the view carries the question. */
type Asking = Extract<View, { station: string }>

/** Questions this module has opened the dialog for, by journey and step, so a question is asked once. */
const asked = new Set<string>()
/** Whether this session has a person to ask: then the engine leaves the questions to this module. */
const session = { attached: false }

const band = atom({ plugin: 'rails', key: 'band' } as const, null)
const clock = atom({ plugin: 'rails', key: 'now' } as const, 0)
/** The view drawn last, to tell what changed: a station done, a journey ended. */
const seen: { view?: View } = {}
/** While a station works, a timer moves the band's clock each second, and looks again every third while a command or subagent runs (the stop holds every other event then). */
const ticking: { timer?: { cancel(): void }; ticks: number; busy: boolean } = { ticks: 0, busy: false }

/** Runs `hook.ts view` (or `attach`, `asking`); undefined when the engine cannot say (the reason goes to the debug log). */
async function look($: EngineInterface, command: 'view' | 'attach' | 'asking' = 'view'): Promise<View | undefined> {
  const env = await $.process.hookEnv()
  const ran = await $.process.run(
    ['node', '--experimental-strip-types', '--no-warnings', `${env.CLAUDE_PLUGIN_ROOT}/src/claude/hook.ts`, command],
    { env, stdin: JSON.stringify({ session_id: env.CLAUDE_CODE_SESSION_ID }) },
  )
  if (ran.exitCode !== 0) {
    $.ui.log(`rails ${command} failed: ${(ran.stderr || ran.stdout).trim().slice(0, 300)}`, { to: 'debug' })
    return undefined
  }
  return JSON.parse(ran.stdout)
}

/** What the band shows for a view: the journey at its station, or null. */
function bandOf(view: View | undefined): Band | null {
  if (!view || !('station' in view)) return null
  const { rail, station, seq, kind, since, steps, activity } = view
  return {
    rail, station, seq, kind,
    since: Date.parse(since),
    done: steps.map(step => (step.ok === undefined ? { station: step.station } : { station: step.station, ok: step.ok })),
    ...(activity ? { activity: { calls: activity.calls, ...(activity.tool ? { tool: activity.tool } : {}), at: Date.parse(activity.at) } } : {}),
  }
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
    const shown = bandOf(view)
    const now = await $.clock.now()
    await update($, band, () => shown)
    await update($, clock, () => now)
    const working = shown !== null && shown.kind !== 'ask'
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
  if (ticking.ticks % 3 !== 0 || ticking.busy || (kind !== 'spawn' && kind !== 'run')) return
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

async function askOwner($: EngineInterface, view: Asking): Promise<void> {
  const question = view.question
  if (!question) return
  const labels = question.choices.map(c => c.label)
  await $.session.append({ message: { type: 'system', content: [{ type: 'text', text: cardOf(view) }], name: 'rails.ask' } })
  $.ui.notify(`${view.rail} › ${view.station}: ${view.title ?? 'waits for you'}`).catch(() => undefined)
  const later = (why?: unknown) => {
    if (why) $.ui.log(`rails ask: ${why}`, { to: 'debug' })
    $.ui.toast('Answer the rail with your next message: a choice or its number, then a note.')
  }
  for (let round = 0; round < 3; round++) {
    let pick: string
    try {
      pick = await dialog($, view.title ?? 'Your choice?', labels)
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

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    // Only a session with a person in it gets the dialog; in claude -p the question stays in the chat.
    session.attached = e.isInteractive
    await refresh($, session.attached ? 'attach' : 'view')
    return started
  })

  // A drawing that fails must not hold up the event it rides on: each .catch lets the event go on (next replays
  // what an earlier call settled to). A journey moves at the stop (the next brief, a command, a subagent, a
  // question), when the owner answers, and when the agent submits a value or boards a rail.
  on('classic.Stop', async ($, e, next) => {
    const stopped = await next(e)
    await refresh($)
    return stopped
  }).catch(($, e, next) => next(e))

  on('prompt.submit', async ($, e, next) => {
    const entered = await next(e)
    await refresh($)
    return entered
  }).catch(($, e, next) => next(e))

  on('tool.call', async ($, e, next) => {
    const ran = await next(e)
    if (/rail_(submit|board)$/.test(e.tool)) await refresh($)
    return ran
  }).catch(($, e, next) => next(e))

  // The owner is asked once the turn is over: a prompt can only be submitted from here.
  on('turn.complete', async ($, e, next) => {
    const completed = await next(e)
    if (!session.attached || e.agentId) return completed
    const view = await refresh($)
    if (view?.kind !== 'ask' || !view.shown || (view.question?.choices.length ?? 0) > 4) return completed
    const key = `${view.journey}:${view.seq}`
    if (asked.has(key)) return completed
    asked.add(key)
    await askOwner($, view)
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
    return (
      <Box flexDirection="column">
        <Text>
          <Text bold>{shown.rail}</Text> › {shown.station} <Text dimColor>#{shown.seq}</Text> · {DOING[shown.kind]}
          {shown.kind === 'ask' ? '' : ` · ${clockText(now - shown.since)}`}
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

  on('ui.render', { plugin: 'rails', component: 'ask' }, ($, e) => {
    const { Box, Markdown, Text } = $.ui.resolve(e)
    return (
      <Box flexDirection="column" borderStyle="round" paddingX={1}>
        <Markdown text={String(e.props.text)} />
        <Text dimColor>Esc in the dialog: answer with your next message instead.</Text>
      </Box>
    )
  })
}
