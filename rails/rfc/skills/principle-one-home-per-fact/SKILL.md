---
name: principle-one-home-per-fact
description: "Apply when you write or move a rule, a lesson, a doc page, a path, or any fact more than one file needs. Give the fact one home and link to it; a copy drifts until the system contradicts itself."
disable-model-invocation: true
---

# One Home per Fact

- **One home, many links.** Each fact lives in exactly one file. Every other file that needs it links there and does not restate it. A restated fact is a second copy, and the copies drift apart the first time one of them changes.
- **Choose the home by kind.** A rule that must hold goes to the prescriptive pages (agent instructions, vision, decisions). A description of what the code is goes to the descriptive page of that part. What happened goes to the record (lineage, the PR). A word's meaning goes to the glossary. The repository's own layout names these homes.
- **Share before you mark.** When two pieces of code need the same value, give it one owner and import it; then nothing needs keeping in sync. A fact that cannot be shared (prose, a prompt string, a value a script and a doc both name) carries a marker next to the value, such as `<!-- carrier(<id>) -->`, in every file that knows it, so whoever edits one copy finds the others with one search.
- **Search before you write.** Before adding a rule, a lesson, or a page, search for the claim. When it exists, sharpen that home and add your source. When two notes turn out to make one claim, keep the better one, move what is worth keeping into it, and mark the other deprecated with a link to the survivor.
- **A fact in a generated file has its home in the generator's source.** Edit the source and rerun the generator.
- **After you change a value, rerun what measured it.** Find the earlier sentences and checks that measured the value, and recheck each by what it claims, not by the number alone, which can match while the claim is false. A marker can be grepped, but a measurement has no marker.

**Corollary:** When a fix has to change the same sentence in several files, the fix is to give that sentence one home first (the **principle-encode-lessons-in-structure** skill).
