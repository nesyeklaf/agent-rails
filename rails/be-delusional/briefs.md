# be-delusional briefs

## upgrade

The task: $task

If the task is empty, take the owner's most recent request in this conversation. If there is none, submit with `task` empty and every other field short; the rail then asks for one.

$note

If you work inside a codebase, look briefly at the relevant files, benchmarks, git history or test suite first, so the target rests on real numbers and real surfaces. Do not change anything.

Answer four questions, concisely and concretely:

1. **ceiling**: what modest improvement the request silently settles for, and what local-minimum tweak it would invite.
2. **levers** and **target**: the sharpest escalation mode for this task, or two that reinforce each other, and the specific new target.
   - `leap`: push a measurable metric (latency, throughput, memory, cost, build time, bundle size, token usage) 10x-100x, far past what tuning reaches.
   - `subtract`: delete 50%+ of the code, config, dependencies or workflow steps while keeping every required behavior.
   - `systematize`: instead of fixing or testing one case, sweep the whole history or surface (every past bug in git log, every endpoint, every config flag) into permanent automated checks or property tests.
   - `prove`: instead of spot-checking edge cases, extract the implicit invariants and formally verify them, fuzz them, or find concrete counterexamples.
3. **invariant**: what must stay strictly true, so the push cannot cheat by cutting corners, silently dropping edge cases or breaking callers.
4. **proof** and **floor**: the objective measurement, test suite, diff stat or counterexample search that proves success; and the honest floor: if the full target hits a real physical, algorithmic or architectural wall, what evidence proves the true ceiling, so the run stops with a verified win instead of faking one.

**baseline**: the starting number or source of truth to measure from, with where it comes from.

Then write **prompt**: the upgraded prompt the owner can run as it is. Punchy, direct, in the owner's voice and language. It carries the order-of-magnitude target, the baseline, the invariant that cannot be broken, and the proof bar, including the duty to prove the true ceiling if the full target is impossible. No fences around it.

In your reply, say the four answers in a few lines; the owner reads along. The rail shows the prompt in a dialog and asks before anything runs. Do not start the task.
