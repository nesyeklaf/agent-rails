# be-ambitious briefs

## upgrade

The task: $task

If the task is empty, take the owner's most recent request in this conversation. If there is none, submit with `task` empty and every other field short; the rail then asks for one.

$note

Name the **field** first (for example "investigative journalism", "SRE incident response", "clinical pharmacology"), then answer four questions for that field:

1. **moves**: what a top professional would do here that wasn't asked for. The two or three moves that separate expert work from competent work, such as stating the decision the work serves, checking base rates, reproducing before fixing, or writing the counter-argument.
2. **raw**: the rawest material. The primary sources they would start from instead of summaries: the dataset, not the chart; the filing, not the article; the logs and the code, not the bug report; the paper's methods section, not the abstract. Say where each lives if you know.
3. **methods**: named techniques, instruments, libraries, commands or frameworks, and why each fits this task.
4. **check**: what, other than the owner or you, would show it is right. An external check: a test suite or benchmark, a reproduction, ground-truth data, a known answer to compare against, a measurement, a domain expert or reviewer, a real user's behavior. Say what result counts as a pass and what counts as a failure.

**unsure**: what you don't know well enough to answer; empty if nothing.

Then write **prompt**: the rewritten prompt the owner can run as it is. It asks for exactly what the four answers describe: start from the raw material, use the named methods, end with the external check and its pass criterion. As long as it needs to be, in the owner's voice and language. No fences around it.

In your reply, say the field and the four answers in a few lines; the owner reads along. The rail shows the prompt in a dialog and asks before anything runs. Do not start the task.
