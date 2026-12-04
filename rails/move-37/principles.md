# move-37: principles

Named after AlphaGo's 37th move against Lee Sedol: a move with a less than 1-in-10,000 human prior that reshaped the board and won the game. AlphaGo did not "think creatively" in one pass. It knew the human policy prior, searched orthogonal branches outside it, and used a value function to keep only moves that actually won. This rail reproduces that mechanism before a line of code is written.

1. **Ground every move in what exists.** Inside a codebase, look at the relevant files first. Name real files, protocols, data shapes or workflows, never hand-waving.
2. **Novelty is earned against a strong baseline.** The Direct Move is the cleanest, strongest version of the conventional approach. If it genuinely wins, say so.
3. **Don't manufacture a Move 37.** A concrete bug fix, a standard security or compliance flag, or a mandatory protocol contract has a tiny, near-optimal conventional fix. That is a Direct-Move trap.
4. **Kill ruthlessly.** Anything in the banned set or a thin reskin of it; a generic "put an LLM in the loop"; a buzzword rewrite (event sourcing, microservices, CRDTs) unless it uniquely collapses complexity; anything that does not beat the Direct Move by a step change; anything vague, sci-fi, untestable in a day, or dressed in borrowed jargon.
5. **Stop before building.** No code until the owner picks a move.
