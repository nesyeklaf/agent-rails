// The rails-ui module against Claude Code's test kit: `claude plugin test .`. The engine's answer to
// `hook.ts view` is faked here; test/claude.test.ts checks the view itself.
import { expect, test, type TestBody } from 'claude-code/testing'

import type { View } from '../src/claude/view.ts'

type Running = Extract<View, { station: string }>

const ASK: Running = {
  kind: 'ask',
  rail: 'be-ambitious',
  journey: 'j-1',
  station: 'decide',
  seq: 1,
  steps: [{ seq: 0, kind: 'drive', station: 'upgrade' }],
  since: '2026-12-04T10:00:00.000Z',
  place: { index: 2, total: 3 },
  shown: true,
  title: 'Run the deeper prompt?',
  question: { text: 'Run it?', choices: [{ label: 'run' }, { label: 'stop' }], comment: true },
}

const T0 = Date.parse('2026-12-04T10:00:00.000Z')
const ABOVE = { plugin: 'rails', component: 'AbovePrompt', props: { hasSurvey: false, isCollapsed: false, isLoading: false }, surface: 'terminal' } as const

/** Answers `hook.ts view` with whatever `views.now` holds, the clock with `clock.now`, and keeps the toasts. */
function engine(on: On, views: { now: View | 'broken' }, clock = { now: T0 }) {
  const seen = { toasts: [] as string[], every: 0 }
  on('process.hookEnv', () => ({ value: { CLAUDE_PLUGIN_ROOT: '/plugin', CLAUDE_CODE_SESSION_ID: 's1' } }))
  on('process.run', () => {
    const broken = views.now === 'broken'
    return { value: { exitCode: broken ? 1 : 0, stdout: broken ? '' : JSON.stringify(views.now), stderr: broken ? 'rails: no rail x' : '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('clock.now', () => ({ value: clock.now }))
  on('clock.every', () => {
    seen.every += 1
    return { value: undefined }
  })
  on('ui.toast', (_, e) => {
    seen.toasts.push(e.text ?? '')
    return { value: undefined }
  })
  on('ui.log', () => ({ value: undefined }))
  on('classic.Stop', () => ({}))
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  return seen
}

async function bandText($: Parameters<TestBody>[0]): Promise<string> {
  const ui = await $.ui.mount(ABOVE as never)
  const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text)
  await ui.unmount()
  return texts.join('\n')
}

test('the band names the rail, station and time a command has run, with the stations done; a toast says how it went', async ($, on) => {
  const views: { now: View } = { now: { ...ASK, kind: 'run', station: 'test', seq: 2, steps: [...ASK.steps, { seq: 1, kind: 'drive', station: 'write' }] } }
  const clock = { now: T0 + 75_000 }
  const seen = engine(on, views, clock)

  await $.classic.Stop({ stop_hook_active: false })
  const text = await bandText($)
  expect(text).toContain('be-ambitious')
  expect(text).toContain('› test 2/3 · command runs · 1:15')
  expect(text).toContain('upgrade ✓ · write ✓')
  expect(seen.every).toBeGreaterThan(0)

  views.now = { ...ASK, kind: 'spawn', station: 'judge', seq: 3, since: '2026-12-04T10:01:15.000Z', steps: [...ASK.steps, { seq: 2, kind: 'run', station: 'test', ok: false }], activity: { calls: 3, tool: 'Read', at: '2026-12-04T10:01:20.000Z' } }
  clock.now = T0 + 90_000
  await $.classic.Stop({ stop_hook_active: false })
  expect(await bandText($)).toContain('subagent: 3 tool calls, last Read · last output 0:10 ago')
  expect(seen.toasts).toEqual(['✗ test failed'])

  views.now = { kind: 'ended', rail: 'be-ambitious', journey: 'j-1', steps: [...ASK.steps, { seq: 3, kind: 'spawn', station: 'judge' }], outcome: 'done' }
  await $.classic.Stop({ stop_hook_active: false })
  expect(seen.toasts).toEqual(['✗ test failed', '✓ judge: subagent done', 'be-ambitious done'])
  // The ended journey keeps its band until the owner moves on with a prompt of their own.
  expect(await bandText($)).toContain('be-ambitious done · 2 steps · /rails:rail log')
  await $.prompt.submit({ text: 'thanks', wait: 'none', origin: { kind: 'composer' } } as never)
  expect(await bandText($)).toBe('engine')
})

test('a view that fails empties the band and lets the stop go on', async ($, on) => {
  const views: { now: View | 'broken' } = { now: ASK }
  engine(on, views)
  await $.classic.Stop({ stop_hook_active: false })
  expect(await bandText($)).toContain('waits for you')
  views.now = 'broken'
  expect(await $.classic.Stop({ stop_hook_active: false })).toEqual({})
  expect(await bandText($)).toBe('engine')
})

const CHANGE: Running = {
  ...ASK,
  journey: 'j-2',
  question: { text: '**Field:** docs', choices: [{ label: 'run', description: 'now' }, { label: 'change' }, { label: 'stop' }], comment: true },
}

type On = Parameters<TestBody>[1]

/** Answers `hook.ts view` with the view, and each AskUserQuestion with the next answer (undefined: dismissed). */
function scene(on: On, view: View, answers: (string | undefined)[]) {
  const seen = { asked: [] as string[][], submitted: [] as string[], cards: [] as string[], toasts: [] as string[], commands: [] as string[] }
  on('process.hookEnv', () => ({ value: { CLAUDE_PLUGIN_ROOT: '/plugin', CLAUDE_CODE_SESSION_ID: 's1' } }))
  on('process.run', (_, e) => {
    seen.commands.push(e.argv.at(-1) ?? '')
    return { value: { exitCode: 0, stdout: JSON.stringify(view), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('clock.now', () => ({ value: T0 }))
  on('ui.log', () => ({ value: undefined }))
  on('ui.notify', () => ({ value: { isSent: false, reason: 'no-channel' } }))
  on('ui.toast', (_, e) => {
    seen.toasts.push(e.text)
    return { value: undefined }
  })
  on('session.append', (_, e, next) => {
    seen.cards.push(JSON.stringify(e.message))
    return next(e)
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.complete', () => ({ text: '' }))
  on('prompt.submit', (_, e) => {
    seen.submitted.push(e.text)
    return { text: e.text }
  })
  on('tool.call', { tool: 'AskUserQuestion' }, (_, e) => {
    const q = e.questions[0]!
    seen.asked.push([q.question, ...q.options.map(o => o.label)])
    const answer = answers.shift()
    if (answer === undefined) return { deny: 'The user dismissed the question.' }
    return { result: { questions: e.questions, answers: { [q.question]: answer } } }
  })
  return seen
}

const TURN = { answer: '', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' } as const

test('at the end of the turn the question shows as a card and the pick goes in as the answer, once', async ($, on) => {
  const seen = scene(on, ASK, ['run'])
  await $.session.start({ cwd: '/w', surface: 'terminal', isInteractive: true })
  await $.turn.complete(TURN)
  await $.turn.complete(TURN)
  expect(seen.asked).toEqual([['Run the deeper prompt?', 'run', 'stop']])
  expect(seen.submitted).toEqual(['run'])
  expect(seen.commands).toEqual(['attach', 'native', 'view', 'asking', 'view', 'view'])
  expect(seen.cards).toHaveLength(1)
  expect(seen.cards[0]).toContain('rails.ask')
  expect(seen.cards[0]).toContain('**be-ambitious › decide**')
})

test('a choice that takes a note asks for it; a typed note follows the choice, Back asks again', async ($, on) => {
  const seen = scene(on, CHANGE, ['change', 'Back', 'change', 'shorter, please'])
  await $.session.start({ cwd: '/w', surface: 'terminal', isInteractive: true })
  await $.turn.complete(TURN)
  expect(seen.asked.map(a => a[0])).toEqual(['Run the deeper prompt?', 'A note for "change"?', 'Run the deeper prompt?', 'A note for "change"?'])
  expect(seen.submitted).toEqual(['change: shorter, please'])
})

test('a dismissed dialog leaves the answer to the next message', async ($, on) => {
  const seen = scene(on, { ...ASK, journey: 'j-3' }, [undefined])
  await $.session.start({ cwd: '/w', surface: 'terminal', isInteractive: true })
  await $.turn.complete(TURN)
  expect(seen.submitted).toEqual([])
  expect(seen.toasts[0]).toContain('next message')
})

test('more than four choices go in pages of three with More…, and the pick goes in as the answer', async ($, on) => {
  const five: Running = { ...ASK, journey: 'j-5', question: { text: 'Which move?', choices: ['direct', 'upstream', 'move37', 'hybrid', 'stop'].map(label => ({ label })), comment: false } }
  const seen = scene(on, five, ['More…', 'More…', 'More…', 'hybrid'])
  await $.session.start({ cwd: '/w', surface: 'terminal', isInteractive: true })
  await $.turn.complete(TURN)
  expect(seen.asked).toEqual([
    ['Run the deeper prompt? (1/2)', 'direct', 'upstream', 'move37', 'More…'],
    ['Run the deeper prompt? (2/2)', 'hybrid', 'stop', 'More…'],
    ['Run the deeper prompt? (1/2)', 'direct', 'upstream', 'move37', 'More…'],
    ['Run the deeper prompt? (2/2)', 'hybrid', 'stop', 'More…'],
  ])
  expect(seen.submitted).toEqual(['hybrid'])
  expect(seen.cards[0]).toContain('- **stop**')
})

test('after an aside of the owner the open question is put again', async ($, on) => {
  const view: Running = { ...ASK, journey: 'j-6' }
  const seen = scene(on, view, [undefined, 'run'])
  await $.session.start({ cwd: '/w', surface: 'terminal', isInteractive: true })
  await $.turn.complete(TURN)
  await $.turn.complete(TURN)
  expect(seen.asked).toHaveLength(1)
  Object.assign(view, { asides: 1, aside: true })
  await $.turn.complete(TURN)
  expect(seen.asked).toHaveLength(2)
  expect(seen.submitted).toEqual(['run'])
})

test('a station that waits for the owner says so in the band, with resume, and no clock runs', async ($, on) => {
  const views: { now: View } = { now: { ...ASK, kind: 'drive', station: 'plan', seq: 1, shown: true, aside: true, asides: 1 } }
  const seen = engine(on, views)
  await $.classic.Stop({ stop_hook_active: false })
  expect(seen.every).toBe(0)
  expect(await bandText($)).toContain('› plan 2/3 · waits while you talk · /rails:rail resume')
  views.now = { ...ASK, kind: 'drive', station: 'plan', seq: 1, shown: true, paused: 'station plan: 3 calls denied (REPL ×3)' }
  await $.classic.Stop({ stop_hook_active: false })
  expect(await bandText($)).toContain('paused: station plan: 3 calls denied (REPL ×3) · /rails:rail resume')
})

test('without a person at the prompt nobody is asked', async ($, on) => {
  const seen = scene(on, { ...ASK, journey: 'j-4' }, ['run'])
  await $.session.start({ cwd: '/w', surface: null, isInteractive: false })
  await $.turn.complete(TURN)
  expect(seen.asked).toEqual([])
  expect(seen.cards).toEqual([])
})

const DRIVE: Running = { kind: 'drive', rail: 'move-37', journey: 'j-5', station: 'search', seq: 1, steps: [], since: '2026-12-04T10:00:00.000Z', place: { index: 3, total: 6 }, shown: false }

test('a brief the engine left goes in as a short prompt at the end of the turn, not after an Esc', async ($, on) => {
  const seen = scene(on, DRIVE, [])
  await $.session.start({ cwd: '/w', surface: 'terminal', isInteractive: true })
  await $.turn.complete({ ...TURN, isAborted: true, reason: 'aborted' })
  expect(seen.submitted).toEqual([])
  await $.turn.complete(TURN)
  await $.turn.complete(TURN)
  expect(seen.submitted).toEqual(['Next station: move-37 › search'])
})

test('a result the engine held goes in as a short prompt too, once, not after an Esc', async ($, on) => {
  const seen = scene(on, { kind: 'ended', rail: 'move-37', journey: 'j-1', steps: [], outcome: 'done', held: true }, [])
  await $.session.start({ cwd: '/w', surface: 'terminal', isInteractive: true })
  await $.turn.complete({ ...TURN, isAborted: true, reason: 'aborted' })
  expect(seen.submitted).toEqual([])
  await $.turn.complete(TURN)
  await $.turn.complete(TURN)
  expect(seen.submitted).toEqual(['Rail move-37 done'])
})

/** A session with background agents: the engine's spawn commands are faked, the rest answers `state.view`. */
function nativeScene(on: On, view: View) {
  const state = { view }
  const seen = { calls: [] as string[], spawned: [] as unknown[], submitted: [] as string[], registered: [] as string[] }
  on('process.hookEnv', () => ({ value: { CLAUDE_PLUGIN_ROOT: '/plugin', CLAUDE_CODE_SESSION_ID: 's1' } }))
  on('process.run', (_, e) => {
    const command = e.argv.at(-1) ?? ''
    const args = JSON.parse(e.init?.stdin ?? '{}').args
    if (command !== 'view' && command !== 'attach') seen.calls.push(`${command} ${args ?? ''}`.trim())
    const reply =
      command === 'spawns' ? [{ seq: 2, rail: 'move-37', station: 'judge', prompt: 'Judge it.', tools: ['Read'], attempt: 1 }]
      : command === 'spawn-done' ? ((state.view = { ...DRIVE, station: 'write', seq: 3 }), { kind: 'done' })
      : command === 'native' || command === 'spawned' ? {}
      : state.view
    return { value: { exitCode: 0, stdout: JSON.stringify(reply), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('clock.now', () => ({ value: T0 }))
  on('clock.every', () => ({ value: undefined }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.log', () => ({ value: undefined }))
  on('agent.limits', () => ({ value: { concurrent: 20, depth: 2, isBackgroundEnabled: true } }))
  on('agent.register', (_, e) => {
    seen.registered.push(e.name)
    return { value: { agent: `rails:${e.name}` } }
  })
  // Core alone sets agentId: a hook's answer starts no agent, which the module takes as a refusal.
  on('agent.spawn', (_, e) => {
    seen.spawned.push({ prompt: e.prompt, description: e.description })
    return { model: 'opus' }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.complete', () => ({ text: '' }))
  on('prompt.submit', (_, e) => {
    seen.submitted.push(e.text)
    return { text: e.text }
  })
  return { seen, state }
}

const BACKGROUND: Running = { ...DRIVE, kind: 'spawn', station: 'judge', seq: 2, background: 1 }

test('with background agents, a spawn station starts as a native subagent; one refused goes back to the stop', async ($, on) => {
  const { seen } = nativeScene(on, BACKGROUND)
  await $.session.start({ cwd: '/w', surface: 'terminal', isInteractive: true })
  expect(seen.registered).toEqual(['station'])
  expect(seen.calls).toEqual(['native {"on":true}'])
  expect(await bandText($)).toContain('1 subagent in the background')
  await $.turn.complete(TURN)
  expect(seen.spawned).toEqual([{ prompt: 'Judge it.', description: 'move-37 › judge' }])
  expect(seen.calls.slice(1)).toEqual(['spawns', 'native {"on":false}'])
  expect(seen.submitted).toEqual(['Next station: move-37 › judge'])
})

test("a native subagent's answer goes to the engine, then the rail moves on; a main turn starts nothing twice", async ($, on) => {
  const { seen } = nativeScene(on, BACKGROUND)
  await $.session.start({ cwd: '/w', surface: 'terminal', isInteractive: true })
  await $.turn.complete({ ...TURN, agentId: 'a1', answer: '{"ok":true}' })
  expect(seen.calls.at(-1)).toBe('spawn-done {"agent":"a1","answer":"{\\"ok\\":true}","failed":false}')
  expect(seen.submitted).toEqual(['Next station: move-37 › write'])
  await $.turn.complete({ ...TURN, agentId: 'a2', answer: 'late' })
  expect(seen.calls.filter(c => c.startsWith('spawn-done')).length).toBe(1)
})

test('without background agents the engine runs spawn stations itself', async ($, on) => {
  const seen = scene(on, { ...DRIVE, kind: 'spawn', station: 'judge' }, [])
  on('agent.limits', () => ({ value: { concurrent: 20, depth: 2, isBackgroundEnabled: false } }))
  await $.session.start({ cwd: '/w', surface: 'terminal', isInteractive: true })
  await $.turn.complete(TURN)
  expect(seen.commands).toEqual(['attach', 'native', 'view'])
  expect(seen.toasts).toEqual([])
  expect(seen.submitted).toEqual([])
})

const ROW = { plugin: 'rails', component: 'ToolUse', surface: 'terminal' } as const
const rowProps = (tool: string, input: unknown, more: object = {}) => ({
  tool_use_id: 'toolu_1', tool, input, isRunning: false, isErrored: false, isInterrupted: false, isExpanded: false, output: 'Recorded.', ...more,
})

async function rowText($: Parameters<TestBody>[0], props: object): Promise<string> {
  const ui = await $.ui.mount({ ...ROW, props } as never)
  const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text)
  await ui.unmount()
  return texts.join('\n')
}

test('a submitted value shows as a card under its station; a boarding names the rail; ctrl+o shows the call', async ($, on) => {
  engine(on, { now: { ...DRIVE, shown: true } })
  on('tool.call', () => ({ result: { text: 'Recorded.' } }))
  await $.classic.Stop({ stop_hook_active: false })
  const value = { moves: [{ kind: 'direct' }, { kind: 'upstream' }], pick: 'direct', why: 'x'.repeat(200) }
  await $.tool.call({ tool: 'mcp__plugin_rails_rails__rail_submit', tool_use_id: 'toolu_1', value } as never)

  const card = await rowText($, rowProps('mcp__plugin_rails_rails__rail_submit', { value }))
  expect(card).toContain('move-37 › search #1 · value recorded')
  expect(card).toContain('moves: 2 items · { kind }')
  expect(card).toContain('pick: direct')
  expect(card).toContain(`why: ${'x'.repeat(89)}…`)

  expect(await rowText($, rowProps('mcp__plugin_rails_rails__rail_board', { rail: 'move-37', input: { task: 'rename photos' } }))).toBe('Boarded move-37\ntask: rename photos')
  expect(await rowText($, rowProps('mcp__plugin_rails_rails__rail_submit', { value }, { isExpanded: true }))).toBe('engine')
  expect(await rowText($, rowProps('Bash', { command: 'ls' }))).toBe('engine')
})

test('a folded run of calls draws a card for each rail call, under the line for the others', async ($, on) => {
  engine(on, { now: { ...DRIVE, shown: true } })
  on('tool.call', () => ({ result: { text: 'Recorded.' } }))
  await $.classic.Stop({ stop_hook_active: false })
  await $.tool.call({ tool: 'mcp__plugin_rails_rails__rail_submit', tool_use_id: 'toolu_1', value: { pick: 'direct' } } as never)
  const submit = { tool_use_id: 'toolu_1', tool: 'mcp__plugin_rails_rails__rail_submit', input: { value: { pick: 'direct' } }, isRunning: false, isErrored: false, isInterrupted: false }
  const read = { tool_use_id: 'toolu_0', tool: 'Read', input: { file_path: '/w/README.md' }, isRunning: false, isErrored: false, isInterrupted: false }
  const group = (calls: object[], more: object = {}) => ({ plugin: 'rails', component: 'ToolGroup', surface: 'terminal', props: { calls, isActive: false, isExpanded: false, isCallsOnly: true, ...more } })
  const textOf = async (element: object) => {
    const ui = await $.ui.mount(element as never)
    const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text)
    await ui.unmount()
    return texts.join('\n')
  }
  expect(await textOf(group([submit]))).toBe('move-37 › search #1 · value recorded\npick: direct')
  expect(await textOf(group([read, submit]))).toBe('engine\nmove-37 › search #1 · value recorded\npick: direct')
  expect(await textOf(group([read]))).toBe('engine')
  expect(await textOf(group([submit], { isActive: true }))).toBe('engine')
})

/** Answers `hook.ts answer` from `replies` by its first word (and keeps what was asked), every view with none. */
function answers(on: On, replies: Record<string, unknown>, views: { now: View } = { now: { kind: 'none' } }) {
  const asked: string[] = []
  on('process.hookEnv', () => ({ value: { CLAUDE_PLUGIN_ROOT: '/plugin', CLAUDE_CODE_SESSION_ID: 's1', HOME: '/home/me' } }))
  on('process.run', (_, e) => {
    const args = e.argv.at(-1) === 'answer' ? String(JSON.parse(String(e.init?.stdin)).args) : undefined
    if (args !== undefined) asked.push(args)
    const reply = args === undefined ? views.now : replies[args.split(' ')[0] ?? '']
    return { value: { exitCode: 0, stdout: JSON.stringify(reply), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('clock.now', () => ({ value: T0 }))
  on('ui.log', () => ({ value: undefined }))
  on('ui.toast', () => ({ value: undefined }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('command.run', () => ({ text: 'engine' }))
  on('classic.Stop', () => ({}))
  return asked
}

/** The owner types `/<command> <args>` at the prompt. */
function typed($: Parameters<TestBody>[0], args: string, command = 'rails:rail') {
  return $.command.run({ command, args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } })
}

const LIST = {
  kind: 'list',
  home: '/home/me',
  rails: [
    { name: 'be-ambitious', scope: 'user', dir: '/home/me/.claude/rails/be-ambitious', description: 'Turn a task into a deeper one.', loads: true, mayStart: true, problems: [] },
    { name: 'rfc', scope: 'project', dir: '/p/.claude/rails/rfc', description: 'Write an RFC.', loads: true, mayStart: false, problems: ['station frame: skill grill is not installed', 'station draft: skill grill is not installed', 'station draft: skill unslop is not installed'] },
  ],
}

const CHECK = {
  kind: 'check',
  rail: {
    name: 'rfc', hash: 'a1b2c3', dir: '/p/.claude/rails/rfc', description: 'Write an RFC.', mayStart: false,
    input: [{ name: 'decision', required: true }, { name: 'context', required: false }],
    stations: [
      { id: 'frame', kind: 'drive', tools: ['Read', 'Grep'], skills: [{ name: 'grill', status: 'missing' }, { name: 'unslop', status: 'bundled', differs: '/home/me/.claude/skills/unslop' }, { name: 'tea', status: 'installed' }], output: true },
      { id: 'pick', kind: 'ask', title: 'Which option?' },
      { id: 'test', kind: 'run', argv: ['npm', 'test'], net: false },
    ],
  },
}

const LOG = {
  kind: 'log',
  journeys: ['j-1'],
  log: {
    journey: 'j-1', rail: 'move-37', hash: 'h', input: { task: 'rename photos' }, at: '2026-12-04T10:00:00.000Z', isOpen: true,
    steps: [
      { seq: 1, kind: 'drive', station: 'search', at: '2026-12-04T10:01:30.000Z', value: { candidates: [1, 2, 3] }, nudged: false },
      { seq: 2, kind: 'run', station: 'test', at: '2026-12-04T10:02:00.000Z', value: { ok: false, stdout: 'boom' }, nudged: false },
    ],
  },
}

const PANE = {
  plugin: 'rails', component: 'Pane', requestId: 'rails-log', surface: 'terminal',
  props: { title: 'Logbook', isFocused: false, bodyColumns: 80, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} },
} as const

test('list and check are answered without the model: badges, missing skills on one line, the stations as a tree', async ($, on) => {
  answers(on, { list: LIST, check: CHECK })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const list = await typed($, 'list', 'rails:rail')
  expect(list.isTextDisplayOnly).toBe(true)
  expect(list.text).toBe(
    [
      'be-ambitious  user · agent may start',
      '  Turn a task into a deeper one.',
      '  ~/.claude/rails/be-ambitious',
      '',
      'rfc           project · cannot run',
      '  Write an RFC.',
      '  ✗ skills missing: grill, unslop',
      '  /p/.claude/rails/rfc',
    ].join('\n'),
  )

  const check = await typed($, 'check rfc', 'rails:rail')
  expect(check.text).toBe(
    [
      'rfc (a1b2c3)',
      'Write an RFC.',
      'input: decision*, context',
      '├─ frame  drive · tools: Read, Grep · skills: grill ✗ missing, unslop ✓ bundled (differs from /home/me/.claude/skills/unslop), tea ✓ · → value',
      '├─ pick   ask · Which option?',
      '└─ test   run · npm test',
    ].join('\n'),
  )
})

test('starting, resuming and a session without a person go to the command as before', async ($, on) => {
  const asked = answers(on, { list: LIST })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect((await typed($, 'move-37 rename photos', 'rails:rail')).text).toBe('engine')
  expect((await typed($, 'resume', 'rails:rail')).text).toBe('engine')
  expect((await typed($, 'list', 'review')).text).toBe('engine')
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: false })
  expect((await typed($, 'list', 'rails:rail')).text).toBe('engine')
  expect(asked).toEqual([])
})

test('log opens the logbook in a pane: a step unfolds to its value, abort closes the journey', async ($, on) => {
  const book = structuredClone(LOG)
  const asked = answers(on, { log: book, abort: { kind: 'said', text: 'Journey j-1 of rail move-37 closed.' } })
  const opened: string[] = []
  on('ui.open', (_, e) => {
    opened.push(e.title ?? '')
    return { value: { isPlaced: true } }
  })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const log = await typed($, 'log', 'rails:rail')
  expect(log.text).toBe('Logbook of move-37 (j-1) opened in a pane; ctrl+x tab moves into it.')
  expect(opened).toEqual(['Logbook · move-37'])

  const ui = await $.ui.mount(PANE as never)
  const texts = async () => [...(await ui.findAll({ type: 'Button' })), ...(await ui.findAll({ type: 'Text' }))].map(t => t.text).join('\n')
  expect(await texts()).toContain('move-37 j-1 · open')
  expect(await texts()).toContain('task: rename photos')
  expect(await texts()).toContain('▸ #2 test ✗')
  expect(await texts()).not.toContain('candidates')

  await ui.press({ key: 'step:1' })
  expect(await texts()).toContain('▾ #1 search')
  expect(await texts()).toContain('candidates: 3 items · 1')

  book.log.isOpen = false
  ;(book.log as { end?: unknown }).end = { outcome: 'aborted', at: '2026-12-04T10:03:00.000Z' }
  await ui.press({ key: 'abort' })
  expect(asked).toEqual(['log', 'abort', 'log j-1'])
  expect(await texts()).toContain('move-37 j-1 · aborted')
  await ui.unmount()

  // Typed again without a name, log shows the session's latest journey, not the one the pane showed.
  await typed($, 'log')
  expect(asked.at(-1)).toBe('log')
})

test('where no pane can be placed, log answers with the logbook as text', async ($, on) => {
  answers(on, { log: { ...LOG, log: { ...LOG.log, isOpen: true, end: undefined } } })
  on('ui.open', () => ({ value: { isPlaced: false, reason: 'narrow' } }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const log = await typed($, 'log', 'rails:rail')
  expect(log.text).toBe(
    [
      'move-37 · j-1 · open: /rails:rail resume or abort',
      '  task: rename photos',
      '#1 search  drive · at 1:30',
      '    candidates: 3 items · 1',
      '#2 test ✗  run · at 2:00',
      '    ok: false',
      '    stdout: boom',
    ].join('\n'),
  )
})

test('the open pane follows the journey: a step done or a new journey reads the logbook again', async ($, on) => {
  const search: Running = { ...ASK, journey: 'j-1', kind: 'drive', station: 'search', seq: 1, shown: true }
  const views: { now: View } = { now: search }
  const asked = answers(on, { log: LOG }, views)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await typed($, 'log')
  await $.classic.Stop({ stop_hook_active: false })
  expect(asked).toEqual(['log'])

  const test: Running = { ...search, kind: 'run', station: 'test', seq: 2, steps: [...ASK.steps, { seq: 1, kind: 'drive', station: 'search' }] }
  views.now = test
  await $.classic.Stop({ stop_hook_active: false })
  views.now = { ...test, journey: 'j-2' }
  await $.classic.Stop({ stop_hook_active: false })
  expect(asked).toEqual(['log', 'log j-1', 'log j-2'])
})

const SURFACES = ['terminal', 'desktop', 'vscode', 'mobile'] as const

test('the band, a card and the logbook pane draw on every surface', async ($, on) => {
  answers(on, { log: LOG }, { now: { ...ASK, kind: 'run', station: 'test', seq: 2 } })
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('tool.call', () => ({ result: { text: 'Recorded.' } }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.classic.Stop({ stop_hook_active: false })
  await typed($, 'log')

  const textsOf = async (element: object) => {
    const ui = await $.ui.mount(element as never)
    const texts = [...(await ui.findAll({ type: 'Button' })), ...(await ui.findAll({ type: 'Text' }))].map(t => t.text).join('\n')
    await ui.unmount()
    return texts
  }
  for (const surface of SURFACES) {
    expect(await textsOf({ ...ABOVE, surface })).toContain('› test 2/3 · command runs')
    const row = { tool_use_id: 'toolu_9', tool: 'mcp__plugin_rails_rails__rail_board', input: { rail: 'move-37', input: { task: 'rename photos' } }, isRunning: false, isErrored: false, isInterrupted: false, isExpanded: false }
    expect(await textsOf({ plugin: 'rails', component: 'ToolUse', surface, props: row })).toContain('Boarded move-37')
    const pane = await textsOf({ ...PANE, surface })
    expect(pane).toContain('Resume')
    expect(pane).toContain('#2 test ✗')
  }
})
