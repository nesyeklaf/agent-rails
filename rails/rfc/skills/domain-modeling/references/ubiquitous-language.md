# Extract mode: a ubiquitous language

Extract and formalize domain terminology from the current conversation into a consistent glossary, saved to the glossary's home in the repository (see [Where the files live](../SKILL.md#where-the-files-live)).

This mode was Matt Pocock's `/ubiquitous-language` skill, which saved to `UBIQUITOUS_LANGUAGE.md`. Its job moved into [domain-modeling](../SKILL.md), which maintains the whole model continuously, during the session. Use this mode when the conversation came first and the glossary did not keep up: one pass at the end that catches up, never a substitute for writing terms inline.

## Process

1. **Scan the conversation** for domain-relevant nouns, verbs, and concepts
2. **Identify problems**:
   - Same word used for different concepts (ambiguity)
   - Different words used for the same concept (synonyms)
   - Vague or overloaded terms
3. **Propose a canonical glossary** with opinionated term choices; put each ambiguity to the owner as a question in a grilling round ([grill](../../grill/SKILL.md)) before you settle it
4. **Write the terms to the glossary** in the format of [GLOSSARY-FORMAT.md](GLOSSARY-FORMAT.md). A repo that already keeps a `UBIQUITOUS_LANGUAGE.md` in the working directory keeps it as its glossary home and its table format below
5. **Output a summary** inline in the conversation, using the format below

## Output format

Write a `UBIQUITOUS_LANGUAGE.md` file with this structure only where the repo keeps one. Otherwise the summary uses it. It was once the whole file; now the terms go to the glossary, and the relationships, the example dialogue and the flagged ambiguities stay in the conversation, because the glossary holds terms and nothing else:

```md
# Ubiquitous Language

## Order lifecycle

| Term        | Definition                                              | Aliases to avoid      |
| ----------- | ------------------------------------------------------- | --------------------- |
| **Order**   | A customer's request to purchase one or more items      | Purchase, transaction |
| **Invoice** | A request for payment sent to a customer after delivery | Bill, payment request |

## People

| Term         | Definition                                  | Aliases to avoid       |
| ------------ | ------------------------------------------- | ---------------------- |
| **Customer** | A person or organization that places orders | Client, buyer, account |
| **User**     | An authentication identity in the system    | Login, account         |

## Relationships

- An **Invoice** belongs to exactly one **Customer**
- An **Order** produces one or more **Invoices**

## Example dialogue

> **Dev:** "When a **Customer** places an **Order**, do we create the **Invoice** immediately?"
> **Domain expert:** "No — an **Invoice** is only generated once a **Fulfillment** is confirmed. A single **Order** can produce multiple **Invoices** if items ship in separate **Shipments**."
> **Dev:** "So if a **Shipment** is cancelled before dispatch, no **Invoice** exists for it?"
> **Domain expert:** "Exactly. The **Invoice** lifecycle is tied to the **Fulfillment**, not the **Order**."

## Flagged ambiguities

- "account" was used to mean both **Customer** and **User** — these are distinct concepts: a **Customer** places orders, while a **User** is an authentication identity that may or may not represent a **Customer**.
```

## Rules

The glossary entries also follow the rules in [GLOSSARY-FORMAT.md](GLOSSARY-FORMAT.md), which allow one or two sentences per definition.

- **Be opinionated.** When multiple words exist for the same concept, pick the best one and list the others as aliases to avoid (`_Avoid_` in the glossary).
- **Flag conflicts explicitly.** If a term is used ambiguously in the conversation, call it out in the "Flagged ambiguities" section with a clear recommendation.
- **Only include terms domain experts use.** Skip the names of modules or classes unless they have meaning in the domain language.
- **Keep definitions tight.** One sentence max. Define what it IS, not what it does.
- **Show relationships.** Use bold term names and express cardinality where the domain states it.
- **Only include domain terms.** Skip generic programming concepts (array, function, endpoint) unless they have domain-specific meaning.
- **Group terms into multiple tables** when natural clusters emerge (e.g. by subdomain, lifecycle, or actor). Each group gets its own heading and table. If all terms belong to a single cohesive domain, one table is fine — don't force groupings.
- **Write an example dialogue.** A short conversation (3-5 exchanges) between a dev and a domain expert that demonstrates how the terms interact naturally. The dialogue should clarify boundaries between concepts that are easy to confuse and show terms being used precisely.

<example>

## Example dialogue

> **Dev:** "How do I test the **sync service** without Docker?"

> **Domain expert:** "Provide the **filesystem layer** instead of the **Docker layer**. It implements the same **Sandbox service** interface but uses a local directory as the **sandbox**."

> **Dev:** "So **sync-in** still creates a **bundle** and unpacks it?"

> **Domain expert:** "Exactly. The **sync service** doesn't know which layer it's talking to. It calls `exec` and `copyIn` — the **filesystem layer** just runs those as local shell commands."

</example>

## Re-running

When invoked again in the same conversation:

1. Read the existing glossary (or `UBIQUITOUS_LANGUAGE.md`, where the repo keeps one)
2. Incorporate any new terms from subsequent discussion
3. Update definitions if understanding has evolved
4. Re-flag any new ambiguities
5. Rewrite the example dialogue to incorporate new terms
