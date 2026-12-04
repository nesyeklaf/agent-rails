# The README's first run: be-ambitious in Claude Code, at double speed.
# Needs vhs, a logged-in claude and the rails plugin installed. Run from the repo root: vhs docs/demo.tape
# Start it with a clean environment (env -i HOME=... PATH=... TERM=xterm-256color) when you run it from inside Claude Code.

Output docs/demo.gif
Require claude

Set Shell "bash"
Set FontSize 15
Set Width 1000
Set Height 640
Set TypingSpeed 60ms
Set Framerate 12
Set Theme "Catppuccin Mocha"
# Everything plays at double speed; the pauses for reading are doubled to match.
Set PlaybackSpeed 2

Hide
Type "cd $(mktemp -d) && printf '# toy\nRenames photos by date.\n' > README.md && clear" Enter
Type "claude" Enter
# The folder is new, so Claude Code asks whether to trust it; the default is "No, exit".
Wait+Screen@30s /Enter to confirm/
Sleep 1s
Down
Sleep 1s
Enter
Sleep 4s
Show

Type "/rails:rail be-ambitious make the README of this project clearer" Sleep 500ms Enter
# The drive station: the agent answers the four questions and submits; the rail then asks run, change or stop in a dialog.
Wait+Screen@180s /Enter to select/
Sleep 12s

Down Sleep 500ms Down Sleep 500ms Enter
Sleep 14s

Type "/rails:rail log" Sleep 500ms Enter
Wait+Screen@60s /opened beside the chat/
Sleep 12s
