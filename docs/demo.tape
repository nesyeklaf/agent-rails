# The README's first run: be-ambitious in Claude Code, about 30 seconds of screen after cuts.
# Needs vhs, a logged-in claude and the rails plugin installed. Run from an empty folder: vhs docs/demo.tape

Output docs/demo.gif
Require claude

Set Shell "bash"
Set FontSize 16
Set Width 1200
Set Height 720
Set TypingSpeed 40ms
Set Theme "Catppuccin Mocha"

Hide
Type "cd $(mktemp -d) && printf '# toy\nRenames photos by date.\n' > README.md && clear" Enter
Show

Type "claude" Enter
Sleep 4s

Type "/rails:rail list" Enter
Sleep 4s

Type "/rails:rail be-ambitious make the README of this project clearer" Enter
# The drive station: the agent answers the four questions and submits; the rail then asks run, change or stop.
Wait+Screen@120s /stop/
Sleep 4s

Type "stop" Enter
Sleep 8s

Type "/rails:rail log" Enter
Sleep 5s
