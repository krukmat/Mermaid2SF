# M6 — Standalone Salesforce Flow engineering and verification

Replanned 2026-12-23. Mermaid2SF is an independent, offline-first Flow-as-Code toolkit. Its canonical model, validation rules, diagnostics, and acceptance criteria must not depend on any particular agent, CI provider, orchestration system, UI, or consuming project. It remains intentionally Salesforce-specific: platform semantics are the domain, not a consumer dependency. Fenix is an optional existing adapter only; no Fenix development or deployment is required to complete M6.

## Product objective and boundary

Enable a human, agent, or CI pipeline to inspect, validate, compare, and convert Salesforce Flow artifacts using the same deterministic core. Preserve the existing bidirectional compiler and its documented supported subset. The original XML is authoritative for what the source contains; FlowIR v2 is canonical for the semantics it actually represents. Mermaid is an authoring and visualization representation, not a substitute for source-fidelity evidence.

Independent use cases:
- Inspect an existing Salesforce XML artifact and generate its human-readable representation, with coverage and unsupported constructs disclosed.
- Validate an XML, constrained Mermaid, or FlowIR v2 artifact offline, before any platform interaction.
- Compare two versions (including mixed formats), showing confirmed changes and limits of the comparison; prevent a false declaration of equivalence when information is missing.
- Generate Salesforce Flow XML from supported authored input using existing compiler/validator rules. Never activate or deploy it automatically.

Non-goals: universal Salesforce metadata coverage, runtime behavior proof, new UI, LLM or network dependency, replacement of Salesforce Code Analyzer or Flow Builder, generic BPMN compiler, mandatory external integration. New element support is justified by domain relevance and independent use cases, not by an external consumer.

## Architecture and result contract

```text
XML / Mermaid / FlowIR v2
          ↓
  Source adapters + coverage audit
          ↓
  FlowIR v2 + source trace
          ↓
  Static validation / semantic comparison / conversion
          ↓
  Typed report (data + diagnostics + scope)
          ↓
  Library API / CLI / optional adapters
```

Separate axes; use these proposed enum names in P0 subject to contract review:
- Static validity: `valid`, `invalid`, `unverified`; a validator's success applies only to the represented subset, not runtime correctness or target-org compatibility.
- Source fidelity: `complete_within_scope`, `partial`, `unverified`, independently for each artifact; state scope and evidence. Do not equate lossless round-trip fixtures with source-specific proof. Unknown/unrepresented fields must be explicit or leave verification inconclusive.
- Comparison: `equivalent_within_scope`, `different`, `inconclusive`. Equivalence requires sufficient fidelity for both inputs and an order-correct comparison. Confirmed differences may be surfaced despite incomplete coverage, explicitly non-exhaustive. Define harmless normalization explicitly rather than ignoring arbitrary metadata or all labels.
- Diagnostics: stable codes, severity, source side, element identity/path, and explanation. Machine-readable result is consumer-neutral; human-readable output derives from the same data. No secrets or org credentials in reports.

## Tasks

| Task | Owner | Dependency | Acceptance | State |
|---|---|---|---|---|
| M6-P0 — Independent verification core and source fidelity ([#5](https://github.com/krukmat/Mermaid2SF/issues/5)) | ChatGPT — cloud direct | M0–M5 | Versioned typed contract in `src/` with no `web/server` dependency; artifact-level validity and fidelity separate; detect dropped XML metadata with source path (formula and nested-change regressions), explicitly handle unverified Mermaid/IR constructs; distinguish incidental differences and uncertainty; standalone unit tests. | Review — implemented, tested |
| M6-P1 — Semantic comparison | ChatGPT — cloud direct | P0 | Compare stable identities where order is irrelevant; retain execution-significant order (Decision rules, sequential assignments, screen layout sequence/field ordering where relevant); report added/removed/changed properties and source identities. Equivalent only when evidence for both inputs is sufficient; otherwise inconclusive or non-exhaustive confirmed differences. | Review — implemented, tested |
| M6-P2 — Standalone interfaces | ChatGPT — cloud direct | P0/P1 | Public TypeScript library interface and CLI `verify`/`compare` operating on files and producing documented stable JSON plus readable output; deterministic codes/exit status independent of any integration. Preserve existing CLI conversion paths. | Review — implemented, tested |
| M6-P3 — Release acceptance | ChatGPT — cloud validation | P0–P2 | Standalone XML/XML, XML/Mermaid, XML/IR and invalid/unsupported regression cases; deterministic results; build, existing tests, coverage and lint evidence; honest fidelity matrix and reproducible README examples. Any Salesforce deployment claim requires authenticated, scoped dry-run; no automatic deploy. Existing optional adapter compatibility is a regression check only, not a design or acceptance dependency on external Fenix. | Review — implemented, tested |

## Execution and QA

All planning, implementation, build, tests, and repository operations are executed directly by ChatGPT in the available cloud execution workspace and GitHub. No user Mac, Ollama model, local agent, Orchestrator, or additional hosting is required. Offline-first describes the product runtime, not a requirement for the user's own infrastructure. Existing Node/TypeScript, FlowIR, parser, validator, comparator and XML adapter are reused. P0 authorized on 2026-12-23; assess each later task against its dependencies, tests, and confidence threshold before implementation. Publish focused changes following repository commit-message approval; close an issue only after definitive acceptance. Historical lint/coverage failures must be recorded and not worsened; no unrelated mass formatting or threshold changes.

## Implementation sequence and measurable gates

| Step | Work | Evidence / gate |
|---|---|---|
| P0.1 | Establish artifact-neutral types and library entry point (no adapter imports); define explicit `validity`, `fidelity`, `diagnostics` and scope. | Typed build; deterministic independent API unit tests. |
| P0.2 | Reuse existing XML/Mermaid/FlowIR parsing and validation from the core. Port the XML reconstruction audit; preserve source paths and classify only explicitly justified normalization. | XML lost formula and nested metadata, missing/unverified content, invalid input, supported examples. No false guarantee for any unverified source. |
| P1.1 | Fix semantic ordering in existing snapshot and identity matching; preserve decision priority, assignment and field order where semantics require. | Same supported artifact with irrelevant ordering change, meaningful changes to decision/assignment order, additions/deletions without spurious positional cascades. |
| P1.2 | Implement comparison result from both source reports and semantic changes. | Equivalent/different/inconclusive, non-exhaustive known changes, mixed formats, source attribution. |
| P2.1 | Expose public TypeScript API; wire two standalone CLI commands `verify` and `compare` with JSON and concise readable output. | Documented arguments, stable result schema and exit codes; repeatable invocation in clean checkout; existing compile/decompile/lint remain compatible. |
| P3.1 | Independent end-to-end verification and publish documentation of exact supported scope; retain compatibility with existing optional adapter. | Regression tests, direct build, existing coverage/lint comparison, run examples; no claim of org compatibility beyond authenticated fixture evidence; no mandatory external integrations. |

Initial readiness: P0.1/P0.2 reuse the working core and tested XML audit (358 tests passed for the previous patch, not acceptance of this revised design). P1 depends on the P0 result contract and ordering fixtures; P2 relies on the existing Commander CLI and accepted P0/P1 outputs; P3 relies on all prior gates. Authorization is not evidence that pending tasks meet the execution threshold: record actual readiness and acceptance at each boundary. No fabricated time, token, or confidence measurements.

## Prior work retained, not accepted under this plan

The earlier adapter-focused P0 patch on branch `m6-semantic-verifier` (base `34d94c9d`) has been superseded. Only its XML audit helper and test rationale were reused; previous web adapter and contract-smoke changes were reverted before the independent implementation. The adapter on `main` remains unchanged; do not infer its fidelity from the new API. The formula loss is a useful general correctness regression, not a Fenix requirement. Existing Fenix adapter remains optional and must not redefine the core contract.

Historical local evidence (previous patch only): 46/46 suites, 358/358 tests passed; build and contract smoke PASS; new XML helper 100% line coverage and 93.75% branch coverage. Baseline/global coverage branches 70.76% vs 70.96% after, functions 78.80% vs 78.95%; malformed `each` threshold remains; ESLint 724 historical errors unchanged. These results do not constitute acceptance of the revised architecture.

## P0 independent implementation — QA review, 2026-12-23

- Implemented `src/verification/{types,artifact-adapter,source-fidelity,verify-flow-artifact,index}.ts`, independent XML audit `src/utils/xml-fidelity.ts`, and standalone regression tests. Public `verifyFlowArtifact` returns structured diagnostics and scope without the raw model; internal model access is available for P1. Three input formats, no server or external service. Exact reconstruction only certifies the representation within its narrow scope, not deployment or runtime behavior. Noncanonical reconstruction or unknown elements may produce an intentionally conservative result.
- Build PASS, 47/47 Jest suites and 372/372 tests PASS (baseline 45/45, 354/354); new files including the core pass focused ESLint. New-module coverage: 95.12–100% lines, 88.57–100% branches (executable modules). Existing compatibility smoke PASS without changing the adapter. Global coverage gate continues to fail its historical thresholds and the `each` configuration: branches 70.76% → 71.93%, functions 78.80% → 79.58%; lint unchanged at 724 pre-existing errors. No new org verification claim.
- P0.1/P0.2 implemented and tested; awaits commit approval and definitive acceptance. Subsequent stages are recorded below. Issue #5 stays open. Proposed commit `feat: add standalone flow artifact verification`.

## P1–P3 implementation and direct validation — 2026-12-23

- Added `compareFlowArtifacts` to the independent API and `verify` / `compare` CLI commands. Reports distinguish equivalent, different, and inconclusive; source fidelity is required for an equivalence claim.
- Fixed execution-significant ordering throughout parsing, FlowIR assembly, XML generation and semantic snapshots: decision rules and sequential assignments retain their declared order; default branches follow named rules. Layout-only changes and independent named collection ordering can be normalized.
- Added real-file CLI and mixed-format semantic regression cases. Build succeeds; 49 suites and 382 tests pass (45 suites and 354 tests at baseline). Branch coverage improved from 70.76% to 72.56%; the pre-existing 80% threshold and malformed `each` coverage configuration still cause a nonzero Jest exit. New files pass focused ESLint; total lint errors decreased from 724 to 659. Executed the built CLI on real files: equivalent (exit 0), changed status (exit 1, `/status`), and unsupported formula (exit 2, inconclusive). No CI, external org, local agent or new issue required. Existing Fenix adapter remains unchanged; its compatibility smoke passed.
- All four stages have completed direct validation and remain in review pending definitive acceptance. The combined change is prepared for direct publication to main without CI.
