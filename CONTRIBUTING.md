# Contributing

The most valuable contributions are **evidence**:

- **A trap the catalog is missing** — open an issue with a real example (a public incident,
  a CVE, or a snippet an agent produced) and what the fix looks like.
- **A future-deck card** — an event that happened to your app in its first two years and
  that the deck doesn't cover.
- **A scanner false positive or miss** — the smallest snippet that reproduces it. Every
  scanner change needs a case in `skills/futuredeck/scripts/futuredeck-scan.test.mjs`
  (`node --test skills/futuredeck/scripts/futuredeck-scan.test.mjs`).

Keep the skill lean: SKILL.md stays under ~300 lines, references are read on demand, and the
scanner stays a single dependency-free file that runs on Node 18+.
