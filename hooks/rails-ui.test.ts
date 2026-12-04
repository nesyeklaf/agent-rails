// The rails-ui module against Claude Code's test kit: `claude plugin test .`. The engine's answer to
// `hook.ts view` is faked here; test/claude.test.ts checks the view itself.
import { expect, test, type TestBody } from 'claude-code/testing'

import type { View } from '../src/claude/view.ts'

const ASK: View = {
  kind: 'ask',
  rail: 'be-ambitious',
  journey: 'j-1',
  station: 'decide',
  seq: 1,
  steps: [{ seq: 0, kind: 'drive', station: 'upgrade' }],
  shown: true,
  title: 'Run the deeper prompt?',
  question: { text: 'Run it?', choices: [{ label: 'run' }, { label: 'stop' }], comment: true },
}

test('the status line names the rail and station after a stop, and clears once the journey ended', async ($, on) => {
  let view: View = ASK
  const argvs: string[][] = []
  const shown: (string | undefined)[] = []
  on('process.hookEnv', () => ({ value: { CLAUDE_PLUGIN_ROOT: '/plugin', CLAUDE_CODE_SESSION_ID: 's1' } }))
  on('process.run', (_, e) => {
    argvs.push([...e.argv])
    return { value: { exitCode: 0, stdout: JSON.stringify(view), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('ui.status', (_, e) => {
    shown.push(e.text)
    return { value: undefined }
  })
  on('classic.Stop', () => ({}))

  await $.classic.Stop({ stop_hook_active: false })
  view = { kind: 'ended', rail: 'be-ambitious', journey: 'j-1', steps: ASK.steps, outcome: 'done' }
  await $.classic.Stop({ stop_hook_active: false })

  expect(argvs[0]?.slice(-2)).toEqual(['/plugin/src/claude/hook.ts', 'view'])
  expect(shown).toEqual(['be-ambitious › decide · waits for you', undefined])
})

test('a view that fails clears the status line and lets the stop go on', async ($, on) => {
  const shown: (string | undefined)[] = []
  on('process.hookEnv', () => ({ value: { CLAUDE_PLUGIN_ROOT: '/plugin', CLAUDE_CODE_SESSION_ID: 's1' } }))
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: 'rails: no rail x', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('ui.log', () => ({ value: undefined }))
  on('ui.status', (_, e) => {
    shown.push(e.text)
    return { value: undefined }
  })
  on('classic.Stop', () => ({}))

  expect(await $.classic.Stop({ stop_hook_active: false })).toEqual({})
  expect(shown).toEqual([undefined])
})

const CHANGE: View = {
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
  on('ui.status', () => ({ value: undefined }))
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
  expect(seen.commands).toEqual(['attach', 'view', 'asking', 'view', 'view'])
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

test('without a person at the prompt nobody is asked', async ($, on) => {
  const seen = scene(on, { ...ASK, journey: 'j-4' }, ['run'])
  await $.session.start({ cwd: '/w', surface: null, isInteractive: false })
  await $.turn.complete(TURN)
  expect(seen.asked).toEqual([])
  expect(seen.cards).toEqual([])
})
