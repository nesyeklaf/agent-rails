# Changelog

## Unreleased

## 1.5.0

- Fixed: `parseLedger()` reads ledgers saved with Windows line endings; categories no longer end in a carriage return.
- Fixed: `monthlyTotals()` names the calendar month; it said 2026-00 for January.
- `formatCents()` groups thousands with commas: 1,234,567.89.
- `topCategories()` puts categories with equal totals in alphabetical order.
- Removed `parseLegacyLine()`, unused since the semicolon format went away in 1.2.0.

## 1.4.0

- `summary()` lists the top categories, three by default.
- `parseLedger()` skips blank lines.

## 1.3.0

- Amounts may be negative: refunds and corrections.
