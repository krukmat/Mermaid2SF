# Mermaid2SF — Project Plan

## Status

**Compiler-correctness hardening plan: COMPLETE.**

The implementation now has a canonical FlowIR v2, Salesforce semantic validation, deterministic Salesforce XML generation, normalized golden fixtures, semantic round-trip gates, and an XML-tree reverse adapter for the guaranteed subset.

The project remains a **correctness-hardened demo/PoC** with feature-scoped Salesforce verification. Wave 1 Autolaunched, Wave 2A Record-Triggered After Save, Wave 2B Record-Triggered Before Save, Wave 3 Schedule-Triggered, Wave 4 Record-Triggered Before Delete, Wave 5 Platform Event-Triggered, and Wave 6 Screen Flow canonical fixtures have passed authenticated Salesforce Metadata API dry-runs; broader metadata remains explicitly scoped.

Canonical architecture:

```text
Mermaid / Salesforce XML / Web UI
            ↓
      Canonical FlowIR v2
            ↓
 Salesforce Semantic Validator
            ↓
 Salesforce Metadata Adapter
            ↓
       Flow Metadata XML
            ↓
 Golden + semantic round-trip gates
            ↓
 authenticated Salesforce Metadata API dry-run
```

Detailed execution record: `docs/planning/compiler-correctness-execution.md`.

## Milestones

### M0 — Repository baseline — ✅ Complete

- Canonical validator selected and legacy facade isolated.
- Duplicate production copies removed.
- README and fidelity contract aligned with actual behavior.
- MIT license normalized at the package/repository level.
- Blanket lossless/deployability claims removed.

### M1 — Salesforce correctness baseline — ✅ Complete

- API baseline centralized at `67.0` and overrideable.
- Internal `FlowKind` separated from Salesforce `processType`.
- Screen, Autolaunched, Record-Triggered, Schedule-Triggered and Platform Event-Triggered Start semantics modeled explicitly.
- End is an authoring/IR terminal and never serializes as a fictitious target.
- Canonical Salesforce golden fixtures exist for every currently guaranteed Wave family/trigger variant.
- Supported serializers are exercised against normalized fixtures.

### M2 — FlowIR v2 — ✅ Complete

- Typed `FlowValue`: String, Boolean, Number, Date, DateTime, Reference and Null.
- Screen resources now include static choices, typed defaults, navigation flags and structured one-condition visibility.
- Structured conditions with typed operands/operators.
- Explicit typed variables/resources.
- Record-trigger, schedule-trigger and platform-event configuration represented explicitly in the canonical model.
- Supported Mermaid and Salesforce XML paths normalize into FlowIR v2.
- Mermaid authoring supports delimiter-safe references through `ref:<resource>`.

### M3 — Salesforce semantic validator — ✅ Complete

- Stable `M2SF-SF-*` errors.
- Required object/subflow/trigger metadata checks.
- Flow-family compatibility checks.
- API-name and resource/reference validation.
- Non-default Decision outcomes require real conditions.
- XML generation fails before serialization on semantic errors.

### M4 — Correctness gates — ✅ Complete

- Normalized XML tree comparison.
- Golden Salesforce metadata tests.
- Canonical FlowIR semantic comparator.
- Semantic round-trip tests for the guaranteed subset.
- Blocking GitHub Actions `compiler-core` gate: tests + TypeScript build.
- Conditional authenticated Salesforce org gate implemented.

Current evidence after Wave 6:

```text
Test suites: 45 / 45 passed
Tests:       354 / 354 passed
TypeScript:  build passed
Golden XML:  passed
Round-trip:  passed for Wave 1 Autolaunched + Wave 2A After Save + Wave 2B Before Save + Wave 3 Schedule-Triggered + Wave 4 Before Delete + Wave 5 Platform Event + Wave 6 Screen guaranteed subsets
Org dry-run: Wave 1 PASS; Wave 2A PASS; Wave 2B PASS; Wave 3 PASS; Wave 4 PASS; Wave 5 PASS; Wave 6 PASS
Tour examples: 5 / 5 compile through the canonical FlowIR pipeline
```

### M5 — Reverse parser and fidelity — ✅ Complete for guaranteed subset

- Regex/string extraction replaced by an XML-tree parser/adapter.
- Salesforce XML maps into FlowIR v2.
- Typed Assignment values, Decision conditions, the documented Wave 6 Screen subset, record operations, Get Records and Subflow metadata are covered by semantic tests.
- Fidelity is feature-scoped; unsupported metadata is not advertised as lossless.

Loop, Wait and Fault remain experimental and are intentionally outside the guaranteed round-trip contract.

### M6 — Product expansion — ✅ Unblocked

The correctness freeze is lifted. Future product work may resume, but every feature must traverse the same compiler contract:

```text
Authoring/Parser
      → FlowIR
      → Semantic Validator
      → Salesforce Adapter
      → Golden / Round-trip tests
      → authenticated org gate when claiming deploy compatibility
```

The current continuation is documented in [M6 fidelity expansion](docs/planning/m6-fidelity-expansion.md).

### M6-P0–P3 — Standalone Flow engineering and verification — P0–P3 review

Mermaid2SF owns the independent, consumer-neutral FlowIR verification and comparison contract. Fenix and other integrations are optional adapters, not requirements or acceptance dependencies. See [`docs/planning/m6-semantic-verifier.md`](docs/planning/m6-semantic-verifier.md) for tasks, boundaries and acceptance criteria. P0 ([#5](https://github.com/krukmat/Mermaid2SF/issues/5)), P1 semantic comparison, and P2 standalone CLI are implemented; P3 direct build and regression validation completed. Direct validation is complete; definitive acceptance remains pending. No CI or Orchestrator required.

### M6-P4 — Source fidelity for the supported fixtures — review

The seven rich source fixtures now meet complete reconstruction fidelity within scope and compare equivalent to their canonical Mermaid representations. Decision rule labels, queried field order, custom Flow labels, and supported XML serialization are preserved. Validation is direct and static; the existing deployment proof scope is unchanged. P6 loops/fault paths remain proposed.

### M6-P5 — Formula resources — review

The approved static formula scope is implemented: names, result data types, opaque expression text, optional decimal scale, and resource references are preserved and compared across XML, FlowIR and Mermaid. Local verification only; no formula execution or new Salesforce org claim.

## Release definition

### What can be claimed now

- deterministic compiler core for the documented subset,
- typed/structured Salesforce semantics,
- normalized golden equivalence,
- semantic round-trip guarantees for the documented subset,
- pre-serialization rejection of known-invalid semantics.

### What must NOT be claimed yet

Do not describe the project as universally **Salesforce-correct**. External verification is feature-scoped to the documented canonical fixtures and guaranteed subsets.

Current verified path:

```text
FlowIR → Flow XML → sf project deploy start --dry-run → SUCCESS
```

## Known residual debt

These items are intentionally outside the completed hardening plan and must remain visible:

- legacy repository lint/format backlog is non-blocking and still red;
- dependency audit currently reports legacy vulnerabilities and requires a separate modernization pass;
- `package-lock.json` still carries stale ISC root-license metadata although `package.json`/`LICENSE` are MIT;
- Loop, Wait, Fault, Screen metadata beyond the Wave 6 contract, Apex Actions, HTTP Callouts, Orchestration, and metadata outside the documented Wave contracts are not guaranteed.
