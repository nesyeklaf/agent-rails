// The rails-ui module against Claude Code's test kit: `claude plugin test .`. The engine's answer to
// `hook.ts view` is faked here; test/claude.test.ts checks the view itself.
import { expect, test } from 'claude-code/testing'

import type { View } from '../src/claude/view.ts'

const ASK: View = {
  kind: 'ask',
  rail: 'be-ambitious',
  journey: 'j-1',
  station: 'decide',
  seq: 1,
  steps: [{ seq: 0, kind: 'drive', station: 'upgrade' }],
  shown: true,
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
