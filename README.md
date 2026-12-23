# Mermaid2SF

[![CI](https://github.com/krukmat/Mermaid2SF/actions/workflows/ci.yml/badge.svg)](https://github.com/krukmat/Mermaid2SF/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

> **Salesforce Flow-as-Code with Mermaid as the human-friendly visual layer.**

Mermaid2SF is a standalone Salesforce Flow-as-Code toolkit for converting, verifying and comparing Flows. It turns constrained Mermaid diagrams into a canonical Flow model, validates the represented Salesforce semantics, generates Flow XML metadata, and can reverse supported Salesforce XML back into Mermaid.

The core contract is:

```text
Salesforce Flow XML ⇄ FlowIR v2 ⇄ Mermaid
```

**FlowIR v2 is the semantic source of truth.** Mermaid is the human-readable authoring/review format; Salesforce XML is the platform adapter.

> [!IMPORTANT]
> Mermaid2SF is a correctness-hardened **PoC with a documented guaranteed subset**, not a universal Salesforce Flow compiler. Exact fidelity boundaries are defined in [SUPPORTED_FEATURES.md](SUPPORTED_FEATURES.md).

## What can you do with it?

- **Author and convert**: turn Mermaid diagrams into Salesforce Flow metadata, or reverse existing Flow XML into a readable diagram.
- **Verify**: check a Flow artifact for static model errors and identify source information that the conversion cannot preserve.
- **Compare**: review changes between Flow versions, even across XML, Mermaid and FlowIR JSON, distinguishing semantic changes from graphical layout changes.

The [standalone verification CLI and library](#standalone-artifact-verification-and-comparison) work with files on your machine, without a Salesforce connection or any external application. They complement, rather than replace, Salesforce deployment and runtime validation.

## What is already working

The compiler now has bidirectional, semantically tested coverage for the most representative Salesforce Flow execution models:

| Flow family | Guaranteed subset |
|---|---|
| Autolaunched | variables, assignments, decisions, Get/Create/Update Records, basic Subflow |
| Record-Triggered After Save | Create / Update / CreateAndUpdate + supported business elements |
| Record-Triggered Before Save | Fast Field Updates with Salesforce-specific restrictions |
| Record-Triggered Before Delete | Delete trigger + supported background operations |
| Schedule-Triggered | Once / Daily / Weekly with optional record context |
| Platform Event-Triggered | event payload through <code>$Record</code> |
| Screen Flow | standard inputs, Display Text, navigation, defaults, static choices, simple visibility |

Every guaranteed family has semantic round-trip tests, a canonical Salesforce fixture, and an authenticated Metadata API dry-run gate.

For the consolidated implementation history, see [Project Compilation](docs/PROJECT_COMPILATION.md).

## How the compiler works

```mermaid
flowchart LR
    M[Mermaid source] --> IR[Canonical FlowIR v2]
    SF[Salesforce Flow XML] --> IR
    UI[Web visualizer] --> IR

    IR --> V[Salesforce semantic validator]
    V --> X[Deterministic XML adapter]
    X --> G[Golden + round-trip tests]
    G --> O[Salesforce Metadata API dry-run]

    IR --> MM[Canonical Mermaid]
```

The important distinction is that Mermaid2SF does not treat Flow XML as arbitrary text generation. Supported metadata is normalized into FlowIR, validated, and only then serialized.

---

# Visual tour

The examples below are intentionally small. Each demonstrates a different Salesforce execution model while using the same compiler pipeline.

The executable source files live under [examples/tour/](examples/tour/), and CI compiles them through the canonical FlowIR path so the README examples cannot silently drift away from the implementation.

## 1. Autolaunched — reusable business logic

A reusable Flow receives data, evaluates it, and performs work without depending on a record trigger or UI.

```mermaid
flowchart LR
    S([Input: score]) --> D{Qualified?}
    D -->|score >= 80| C[Create Account]
    D -->|otherwise| E([End])
    C --> E
```

This maps naturally to a Mermaid2SF Flow with an explicit input variable and a structured Decision.

<details>
<summary>Compiler source</summary>

```mermaid
flowchart TD
    Start([START: Qualify lead\nflow: autolaunched\napi-version: 67.0\nstatus: draft\nvariable: score Number input])
    Check{DECISION: Qualified?}
    Create[CREATE: Create Account\nobject: Account\nfield: Name = Qualified Prospect]
    End([END: Complete])

    Start --> Check
    Check -->|Qualified if ref:score >= 80| Create
    Check -->|Skip default| End
    Create --> End
```

Source: [01-autolaunched-qualification.mmd](examples/tour/01-autolaunched-qualification.mmd)

</details>

## 2. Record-Triggered — react at the correct transaction point

Mermaid2SF models the three important record-triggered contracts separately because they have different Salesforce semantics.

```mermaid
flowchart LR
    R[Record event] --> B[Before Save]
    R --> A[After Save]
    R --> D[Before Delete]

    B --> BF[Fast field update on $Record]
    A --> AF[Create / Update / Subflow work]
    D --> DF[Cleanup / related-record work]
```

A typical **Before Save** Flow can normalize the triggering record without extra DML:

```mermaid
flowchart LR
    S([Account create/update]) --> F{Industry = Technology?}
    F -->|yes| N[Set $Record.Description]
    F -->|no| E([End])
    N --> E
```

<details>
<summary>Compiler source</summary>

```mermaid
flowchart TD
    Start([START: Normalize account\nflow: record-triggered\napi-version: 67.0\nstatus: draft\nobject: Account\ntrigger: before-save\nrecord-trigger: create-and-update\nfilter-logic: and\nfilter: Industry = Technology])
    Normalize[ASSIGNMENT: Normalize description\nset: $Record.Description = Reviewed by Mermaid2SF]
    End([END: Complete])

    Start --> Normalize --> End
```

Source: [02-record-before-save.mmd](examples/tour/02-record-before-save.mmd)

</details>

The same family also has guaranteed subsets for **After Save** and **Before Delete**; their exact restrictions are documented in [SUPPORTED_FEATURES.md](SUPPORTED_FEATURES.md).

## 3. Schedule-Triggered — recurring background maintenance

A schedule becomes Start metadata rather than an ad-hoc timer embedded in the graph.

```mermaid
flowchart LR
    T([02:00 every day]) --> Q[Accounts: Industry = Technology]
    Q --> U[Mark account reviewed]
    U --> E([End])
```

<details>
<summary>Compiler source</summary>

```mermaid
flowchart TD
    Start([START: Nightly account hygiene\nflow: schedule-triggered\napi-version: 67.0\nstatus: draft\nfrequency: daily\nstart-date: 2030-01-01\nstart-time: 02:00:00.000Z\nobject: Account\nfilter-logic: and\nfilter: Industry = Technology])
    Update[UPDATE: Mark reviewed\nobject: Account\nfilter: Id = ref:$Record.Id\nfield: Description = Nightly review]
    End([END: Complete])

    Start --> Update --> End
```

Source: [03-scheduled-maintenance.mmd](examples/tour/03-scheduled-maintenance.mmd)

</details>

Supported schedule frequencies in the guaranteed subset are **Once, Daily and Weekly**.

## 4. Platform Event — event-driven integration

A Platform Event payload is represented as the Flow's <code>$Record</code> context.

```mermaid
sequenceDiagram
    participant Producer
    participant PE as Order_Status__e
    participant Flow as Mermaid2SF Flow
    participant Account

    Producer->>PE: publish event
    PE->>Flow: $Record payload
    Flow->>Account: update using event fields
```

<details>
<summary>Compiler source</summary>

```mermaid
flowchart TD
    Start([START: Handle order event\nflow: platform-event-triggered\napi-version: 67.0\nstatus: draft\nevent: Order_Status__e])
    Update[UPDATE: Sync account\nobject: Account\nfilter: Id = ref:$Record.Account_Id__c\nfield: Description = ref:$Record.Message__c]
    End([END: Complete])

    Start --> Update --> End
```

Source: [04-platform-event-sync.mmd](examples/tour/04-platform-event-sync.mmd)

</details>

Offline validation checks the Flow semantics and event API-name shape; Salesforce remains the authority for whether a particular event and payload schema exist in the target org.

## 5. Screen Flow — human interaction as source

Screen metadata is represented in FlowIR rather than being flattened into visual-only labels.

```mermaid
flowchart LR
    S([Start]) --> C[Collect details]
    C --> P{Priority}
    P -->|High| H[Show review hint]
    P -->|Low| N[Continue]
    H --> F[Confirmation]
    N --> F
    F --> E([Finish])
```

The Wave 6 contract preserves standard typed inputs, static choices, Display Text, navigation, defaults and one-condition visibility.

<details>
<summary>Compiler source</summary>

```mermaid
flowchart TD
    Start([START: Guided intake\nflow: screen\napi-version: 67.0\nstatus: draft\nchoice: HighPriority #40;String#41; = High | High Priority\nchoice: LowPriority #40;String#41; = Low | Low Priority])
    Collect[SCREEN: Collect details\nallow-back: true\nallow-finish: true\nallow-pause: false\nshow-footer: true\nshow-header: true\ninput: CustomerName #40;String#41; #91;InputField#93; | Customer Name\nrequired: true\ninput: Priority #40;String#41; #91;DropdownBox#93; | Priority\nchoices: HighPriority,LowPriority\nrequired: true\ndisplay: Hint | High priority requests are reviewed first.\nvisible-if: ref:Priority = High]
    Confirm[SCREEN: Confirm\nallow-back: true\nallow-finish: true\nallow-pause: false\nshow-footer: true\nshow-header: true\ndisplay: Message | Request captured.]
    End([END: Complete])

    Start --> Collect --> Confirm --> End
```

Source: [05-screen-intake.mmd](examples/tour/05-screen-intake.mmd)

</details>

---

## The round-trip guarantee

For a guaranteed feature, success means more than "the XML parser did not crash".

```mermaid
flowchart LR
    A[Salesforce XML] --> B[FlowIR A]
    B --> C[Mermaid]
    C --> D[FlowIR B]
    D --> E[Salesforce XML]
    E --> F[FlowIR C]

    B -. semanticDiff = 0 .-> D
    B -. semanticDiff = 0 .-> F
```

Formatting, irrelevant XML ordering, and the synthetic authoring <code>End</code> representation are normalized. The comparison is semantic rather than byte-for-byte.

## Quick start

Requirements: Node.js 20+.

```bash
npm install
npm run build

npm run cli -- compile \
  --input examples/tour/01-autolaunched-qualification.mmd \
  --out-flow output/flows \
  --out-json output/dsl
```

Flow family, trigger configuration, API version and status belong in the **START metadata** of the Mermaid source. They are not separate <code>--flow-kind</code> CLI switches.

Useful commands:

```bash
# Validate authoring semantics
npm run cli -- lint --input examples/tour/01-autolaunched-qualification.mmd

# Explain a Flow
npm run cli -- explain --input examples/tour/01-autolaunched-qualification.mmd

# Reverse Salesforce XML
npm run cli -- decompile --input force-app/main/default/flows/MyFlow.flow-meta.xml

# Run tests
npm test

# TypeScript build
npm run build
```

## Authoring model

A Flow starts with an explicit execution contract:

```text
START: Normalize account
flow: record-triggered
api-version: 67.0
status: draft
object: Account
trigger: before-save
record-trigger: create-and-update
filter: Industry = Technology
```

Business elements carry the Salesforce metadata required to make them meaningful:

```text
ASSIGNMENT: Normalize description
set: $Record.Description = Reviewed by Mermaid2SF
```

```text
UPDATE: Mark reviewed
object: Account
filter: Id = ref:$Record.Id
field: Description = Nightly review
```

References use the canonical <code>ref:&lt;resource&gt;</code> form when ambiguity matters.

## Validation model

Compilation is gated in layers:

```mermaid
flowchart LR
    P[Parse Mermaid] --> G[Graph validation]
    G --> S[Salesforce semantic validation]
    S --> X[Generate Flow XML]
    X --> T[Golden + semantic tests]
    T --> O[Salesforce dry-run]
```

Validation covers:

- required Flow family / trigger metadata,
- API names and references,
- structured Decision conditions,
- Salesforce-specific Before Save / Before Delete constraints,
- Screen component constraints,
- family-specific <code>$Record</code> semantics,
- deterministic XML generation.

Stable Salesforce diagnostics use the <code>M2SF-SF-*</code> namespace so CI and agents can react deterministically.

## Reverse engineering

<code>decompile</code> uses an XML-tree adapter rather than regex-based XML extraction.

For the documented subset:

```text
Salesforce XML
   ↓
FlowIR
   ↓
canonical Mermaid
```

This makes the same semantic representation available to humans, source control, documentation tooling and agents.

## Web visualizer

The repository also includes a local visualizer with Mermaid/XML previews.

```bash
npm run build
node web/server/index.js
# http://localhost:4000
```

![Flow Visualizer](docs/assets/web-visualizer-viewport.png)

The UI is an authoring/view surface; compiler correctness still lives in FlowIR, validation and the Salesforce adapter.

## Proof and documentation

Start here depending on what you need:

- [Project compilation](docs/PROJECT_COMPILATION.md) — consolidated view of what was built and why.
- [Supported features](SUPPORTED_FEATURES.md) — exact fidelity contract and boundaries.
- [Project plan](PROJECT_PLAN.md) — milestone state and residual debt.
- [Wave 1 proof](docs/WAVE1_AUTOLAUNCHED_PROOF.md)
- [Wave 2A proof](docs/WAVE2A_RECORD_TRIGGERED_AFTER_SAVE_PROOF.md)
- [Wave 2B proof](docs/WAVE2B_RECORD_TRIGGERED_BEFORE_SAVE_PROOF.md)
- [Wave 3 proof](docs/WAVE3_SCHEDULE_TRIGGERED_PROOF.md)
- [Wave 4 proof](docs/WAVE4_RECORD_TRIGGERED_BEFORE_DELETE_PROOF.md)
- [Wave 5 proof](docs/WAVE5_PLATFORM_EVENT_TRIGGERED_PROOF.md)
- [Wave 6 proof](docs/WAVE6_SCREEN_FLOW_PROOF.md)

## Standalone artifact verification and comparison

Use `verify` to determine whether an artifact can be represented faithfully and passes the static checks. Use `compare` before accepting a revised Flow to identify changes to represented behavior, even when the file formats differ.

```mermaid
flowchart LR
    A["Original Flow"] --> V["Verify both inputs"]
    B["Revised Flow"] --> V
    V --> D["Compare FlowIR semantics"]
    D --> R["Equivalent, different, or inconclusive"]
```

The TypeScript verification core runs offline and independently of consumers, agents, CI providers, and web adapters. It accepts Salesforce Flow XML, constrained Mermaid, and FlowIR v2 JSON. Build once, then call the core directly:

```js
const { readFileSync } = require('fs');
const { verifyFlowArtifact } = require('./dist/verification');
const result = verifyFlowArtifact({
  format: 'salesforce_flow_xml',
  name: 'Golden_Autolaunched_Rich',
  content: readFileSync('test/fixtures/Golden_Autolaunched_Rich.flow-meta.xml', 'utf8'),
});
console.log(JSON.stringify(result, null, 2));
```

The versioned report separates two independent axes:

- `validity.status`: `valid`, `invalid`, or `unverified` for the represented FlowIR static checks. A valid model can still have lost source information.
- `fidelity.status`: `complete_within_scope`, `partial`, or `unverified` for source reconstruction. Exact canonical reconstruction is a narrow representation-level claim, not proof of Flow execution, business behavior, or Salesforce-org deploy compatibility. XML structural discrepancies are reported with paths; known node coordinates are reported as presentation-only discrepancies. XML whitespace between tags, layout coordinates, and the placement of the identical Start connector relative to trigger metadata may be normalized when structural reconstruction otherwise matches. Mermaid that differs from canonical reconstruction remains unverified. FlowIR is checked through reconstruction and preserves unknown keys for discrepancy detection. Unrecognized or experimental features (such as Loop, Wait and Fault) cannot receive complete fidelity merely because reconstruction matches. Noncanonical formatting can also make evidence inconclusive.

Diagnostics identify source, stage, severity, code, and path or model element when available. They do not include original field values in reconstruction discrepancies; the raw model is not embedded in the verification report. Existing web/consumer adapters do not yet use this independent result contract; do not infer their fidelity from this API.

Use the standalone CLI after `npm run build`:

```bash
node dist/cli/index.js verify --input MyFlow.flow-meta.xml --json
node dist/cli/index.js compare --before original.flow-meta.xml --after revised.flow-meta.xml --name MyFlow --json
```

For a reproducible check on a fixture included in the repository:

```bash
node dist/cli/index.js verify --input test/fixtures/Golden_Autolaunched_Rich.flow-meta.xml
```

Observed result: static validity is `valid` and source fidelity is `complete_within_scope` (exit 0). All seven existing rich XML fixtures now achieve this result and compare equivalent within scope against their canonical Mermaid representations. The check still returns partial or unverified when reconstruction cannot preserve source information; it does not validate deployment or runtime behavior.

Files ending in `.xml`, `.mmd` / `.mermaid`, and `.json` are detected automatically; override with `--format` (verify) or `--before-format` / `--after-format` (compare) using `salesforce_flow_xml`, `mermaid` or `flowir_v2`. Supply a shared logical name for renamed or cross-format files. Omit `--json` for concise human-readable results. The library also exposes `compareFlowArtifacts(before, after)` from `dist/verification`.

The canonical Mermaid representation stores a custom Flow label in the Start node (`flow-label: My%20Flow`) and a Decision rule display label separately from its API name (`outcome-label: Has_Account = Has%20Account` in the Decision node). Values use URI component encoding so punctuation and spaces survive conversion. These properties are optional; existing Mermaid sources remain valid. Get Records field declarations retain their source order.

Comparison reports paths of added, removed and changed semantic properties. Independent named element/variable/choice ordering and graphical coordinates are not semantic changes; decision rule and assignment order are preserved. Results are `equivalent_within_scope`, `different`, or `inconclusive`. A confirmed difference can be reported with incomplete source fidelity, in which case `exhaustiveWithinScope` is false. Matching representations with unverified source information are inconclusive, not equivalent.

| Exit code | Verify | Compare |
| --- | --- | --- |
| 0 | Valid with complete fidelity within scope | Equivalent within scope |
| 1 | Invalid | Different |
| 2 | Partial/unverified | Inconclusive |
| 3 | Input or operational error | Input or operational error |

Malformed command-line options are handled separately by Commander. No Salesforce credentials, runtime, orchestrator, CI service, or external consumer are needed for these static checks.

### Formula resources (P5)

Formula resources are preserved in XML, FlowIR v2 JSON and canonical Mermaid as opaque expression text, including optional return type and decimal scale. In a Mermaid Start node, use:

```text
formula: Score Number scale=2 = 1%20%2B%202
formula: DefaultNumber - = 1%20%2B%202
```

The expression is URI-component encoded, preserving spaces, newlines, quotes, delimiters and special characters without interpreting the formula. `-` preserves an omitted data type (Salesforce defaults it to Number). Formula names can be referenced by existing FlowIR reference values, for example `ref:Score` in an Assignment. Comparisons use formula names, and report added, removed or altered expressions, result types and scale.

Run the included formula fixture:

```bash
node dist/cli/index.js verify --input test/fixtures/formulas/Formula_Rich.flow-meta.xml --json
```

Only formula resource metadata is supported; inherited extra metadata (for example a description), inline/trigger formulas and other unmodeled properties remain outside this fidelity subset. The verifier checks resource structure, not formula syntax, result types at runtime, function availability or Salesforce deployment. Noncanonical XML encodings or ordering may still make source verification inconclusive.

## Current boundaries

The following remain outside the guaranteed round-trip contract:

- Loop, Wait and Fault-path fidelity,
- Apex Actions,
- HTTP Callouts,
- Orchestration,
- advanced Screen components and responsive layout,
- Dynamic / Record Choice Sets,
- multi-condition Screen visibility,
- metadata not represented by the documented FlowIR subset.

Unsupported metadata is not described as lossless simply because part of it can be parsed.

## Project structure

```text
src/
├── parser/       Mermaid parsing
├── extractor/    authoring metadata extraction
├── dsl/          FlowIR construction
├── types/        canonical FlowIR / typed values
├── validator/    graph + Salesforce semantic validation
├── generators/   Salesforce XML / Mermaid / docs
├── reverse/      Salesforce XML import
├── cli/          compile / decompile / lint / explain / verify / compare
├── verification/ independent verification and comparison API
└── utils/        semantic comparison and shared helpers

examples/
├── tour/         README examples, compiler-checked
├── v1/           legacy/example authoring flows
└── salesforce-canonical/

test/
├── fixtures/                  rich semantic fixtures
└── salesforce-project/        org-safe Salesforce validation fixtures
```

## Contributing

Read [AGENTS.md](AGENTS.md) and [CLAUDE.md](CLAUDE.md) before changing compiler semantics.

A new Salesforce feature should traverse the complete contract:

```text
Authoring / import
      → FlowIR
      → semantic validation
      → Salesforce adapter
      → golden / round-trip tests
      → authenticated org gate when deploy compatibility is claimed
```

## License

MIT — see [LICENSE](LICENSE).
