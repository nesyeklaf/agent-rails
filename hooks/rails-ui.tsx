// The rails plugin's hooks module: what Claude Code draws for a journey. The engine stays in the command hooks
// (src/claude/hook.ts); this module only reads where the journey stands, through `hook.ts view`, draws it, and
// asks the owner the rail's questions in Claude Code's own dialog. Without it (a Claude Code without hooks
// modules), rails work as before, in plain text.
import type { EngineInterface, Register } from 'claude-code'

import type { View } from '../src/claude/view.ts'

/** A journey at a station; at an ask, the view carries the question. */
type Asking = Extract<View, { station: string }>

/** Questions this module has opened the dialog for, by journey and step, so a question is asked once. */
const asked = new Set<string>()
/** Whether this session has a person to ask: then the engine leaves the questions to this module. */
const session = { attached: false }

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

/** The status line, under the plugin's name: the rail and its station while a journey runs, nothing otherwise. */
function statusOf(view: View | undefined): string | undefined {
  if (!view || view.kind === 'none' || view.kind === 'ended') return undefined
  const doing = view.kind === 'ask' ? 'waits for you' : view.kind === 'drive' ? 'agent works' : `${view.kind}s`
  return `${view.rail} › ${view.station} · ${doing}`
}

async function refresh($: EngineInterface, command: 'view' | 'attach' = 'view'): Promise<View | undefined> {
  try {
    const view = await look($, command)
    $.ui.status(statusOf(view))
    return view
  } catch (error) {
    $.ui.log(`rails status: ${error}`, { to: 'debug' })
    return undefined
  }
}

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
