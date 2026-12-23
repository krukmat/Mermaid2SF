# M6 continuation — Fidelity before new features (proposal)

Status: P4 approved, implemented and directly validated; definitive acceptance remains pending. P5/P6 remain proposed. The standalone verification and comparison CLI is published at `06380d6`. P0–P3 are implemented and directly validated; definitive acceptance remains pending.

## Objective

Use the verifier to improve real conversion fidelity, without weakening its conservative decision contract, adding infrastructure, or depending on any consuming application.

Current direct verification of the seven existing rich XML fixtures: seven statically valid, six partial and one unverified. None currently earns complete source fidelity. Five fixtures lose a Decision rule label: `DecisionOutcome` lacks a separate label and XML serialization uses its name as label. Two fixtures reorder queried fields: import preserves their order but the XML generator sorts them. The Screen fixture has no reported structural discrepancy but source reconstruction is not established; investigate rather than declare equivalence.

## P4 — Recover supported source information

| Task | Owner | Dependency | Acceptance |
|---|---|---|---|
| P4.1 Preserve Decision outcome label independently of API name | ChatGPT, direct | Existing FlowIR, parser, generator and verifier | Preserve both values through XML/FlowIR/Mermaid round-trip; no decision priority change; five known label discrepancies resolved. |
| P4.2 Preserve queried field order in source reconstruction | ChatGPT, direct | Existing Get Records model | Retain source field order in XML; two known field-order discrepancies resolved; preserve existing semantic comparisons. |
| P4.3 Inspect remaining Screen reconstruction mismatch | ChatGPT, direct | Existing Screen fixture and source audit | Establish exact cause; repair supported metadata or document proven harmless normalization; if evidence is insufficient, keep unverified. |
| P4.4 Close regression validation | ChatGPT, direct | P4.1–P4.3 | Existing test suite and build pass; report actual outcome of all seven fixtures; target seven complete within scope. If any remains partial/unverified, state why and do not claim full acceptance. |

P4.1 and P4.2 have specific reproducible causes in existing source and deterministic local regression criteria. P4.3 implementation is not authorized by confidence until the cause is established; do not inflate confidence or relax verifier checks. No change to deployment/runtime claims.

## Following phases (scope proposed, not approved for implementation)

- P5: formula resources — retain names, data types and expression text through supported XML/FlowIR/Mermaid conversion; detect an altered or omitted formula. Do not execute formulas or claim runtime equivalence.
- P6a: Loop semantics — explicitly represent iteration and completion connectors; preserve supported round-trips before claiming fidelity.
- P6b: Fault paths — independently represent and preserve supported error connectors. Prioritize after P5, and only expand on specific evidence and readiness.

## Decision and trade-offs

Strength: existing compiler and verifier provide a direct correctness feedback mechanism. Weakness: source fidelity is deliberately narrower than static model validity. Opportunity: improve real XML conversion and mixed-format review without a new stack. Threat: hiding differences by over-broad normalization or extending scope faster than the model can represent it.

GO to P4 was approved and implementation is in review. Do not undertake P5/P6 until P4 is accepted and their concrete scope is evaluated. Execute directly in cloud, no CI, local agents, new GitHub issues, new dependencies or external integration. Preserve explicit uncertainty and the existing documented Salesforce deploy scope. Publish to main with an approved commit message and skip CI.


## P4 implementation evidence — 2026-12-23

- Fixed named Decision rule display labels separately from API names through XML, FlowIR and Mermaid. Queried field order is preserved in both XML and Mermaid.
- Aligned independent XML definition ordering and Choice placement with the existing rich fixtures. Default connector serialization does not change the order of named rules. Normalized only the placement of the identical Start connector after checking source structure; metadata loss is still reported.
- Fixed a further mixed-format discrepancy: canonical Mermaid now preserves a custom Flow label through Start metadata rather than relying solely on the filename/API name.
- Direct execution of the built verifier: **7/7 rich XML artifacts complete within scope; 7/7 equivalent to their Mermaid representations** (previously 0/7 complete). No deployment/runtime claim. No CI or Orchestrator.

- Final direct build PASS; 50/50 suites and 391/391 tests PASS, including nine regressions (baseline 382 tests). Existing Jest gate remains nonzero: branch coverage increased from 72.56% to 72.88%, below the legacy 80% target, and the historical `each` configuration remains malformed. ESLint legacy findings decreased from 659 to 657; new tests and verification code pass focused lint.
- Proposed commit: `fix: preserve source fidelity across supported flow conversions`. Commit message approved; publication is directly to main with CI omitted.
