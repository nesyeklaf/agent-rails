// The rails plugin's hooks module: what Claude Code draws for a journey. The engine stays in the command hooks
// (src/claude/hook.ts); this module only reads where the journey stands, through `hook.ts view`, and draws it.
// Without it (a Claude Code without hooks modules), rails work as before, in plain text.
import type { EngineInterface, Register } from 'claude-code'

import type { View } from '../src/claude/view.ts'

/** Asks the engine where the session's journey stands; undefined when it cannot say (the reason goes to the debug log). */
async function look($: EngineInterface): Promise<View | undefined> {
  const env = await $.process.hookEnv()
  const ran = await $.process.run(
    ['node', '--experimental-strip-types', '--no-warnings', `${env.CLAUDE_PLUGIN_ROOT}/src/claude/hook.ts`, 'view'],
    { env, stdin: JSON.stringify({ session_id: env.CLAUDE_CODE_SESSION_ID }) },
  )
  if (ran.exitCode !== 0) {
    $.ui.log(`rails view failed: ${(ran.stderr || ran.stdout).trim().slice(0, 300)}`, { to: 'debug' })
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

async function refresh($: EngineInterface): Promise<void> {
  try {
    $.ui.status(statusOf(await look($)))
  } catch (error) {
    $.ui.log(`rails status: ${error}`, { to: 'debug' })
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await refresh($)
    return started
  })

  // A drawing that fails must not hold up the event it rides on: each .catch lets the event go on (next replays
  // what an earlier call settled to). A journey moves at the stop (the next brief, a command, a subagent, a question), when the owner answers,
  // and when the agent submits a value or boards a rail.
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
}
