import { readFileSync } from 'fs';
import { join } from 'path';
import { FlowXmlGenerator } from '../generators/flow-xml-generator';
import { MermaidGenerator } from '../generators/mermaid-generator';
import { parseFlowXmlText } from '../reverse/xml-parser';
import { FlowDSL } from '../types/flow-dsl';
import { compareFlowArtifacts, FlowArtifact, verifyFlowArtifact } from '../verification';
import { verifyArtifactWithModel } from '../verification/verify-flow-artifact';

const name = 'Formula_Rich';
const source: FlowArtifact = {
  name,
  format: 'salesforce_flow_xml',
  content: readFileSync(
    join(__dirname, '../../test/fixtures/formulas/Formula_Rich.flow-meta.xml'),
    'utf8',
  ),
};
const model = parseFlowXmlText(source.content, name);
const generator = new FlowXmlGenerator();
const native = (dsl: FlowDSL): FlowArtifact => ({
  name,
  format: 'flowir_v2',
  content: JSON.stringify(dsl),
});
const xml = (dsl: FlowDSL): FlowArtifact => ({
  name,
  format: 'salesforce_flow_xml',
  content: generator.generate(dsl),
});

describe('static formula resource fidelity', () => {
  it('preserves independent formula names, optional result types, scale, and exact expression text', () => {
    expect(model.formulas).toEqual([
      {
        name: 'Score',
        dataType: 'Number',
        scale: 2,
        expression: 'IF({!Amount} > 1000, {!Amount} * 0.1, 0)',
      },
      {
        name: 'Classification',
        dataType: 'String',
        expression: ' IF({!Score} > 100,\n  "High & priority | [A]", "Low < 100") ',
      },
      { name: 'DefaultNumber', expression: '1 + 2' },
    ]);
    const mermaid: FlowArtifact = {
      name,
      format: 'mermaid',
      content: new MermaidGenerator().generate(model),
    };
    const generated = verifyArtifactWithModel(mermaid);
    expect(generated.model?.formulas).toEqual(model.formulas);
    for (const artifact of [source, mermaid, native(model), xml(generated.model!)]) {
      const result = verifyFlowArtifact(artifact);
      expect(result.validity.status).toBe('valid');
      expect(result.fidelity.status).toBe('complete_within_scope');
      expect(compareFlowArtifacts(source, artifact).status).toBe('equivalent_within_scope');
    }
  });

  it('compares by resource name and detects expression, scale, type, additions and removals', () => {
    const formulas = model.formulas!;
    const changed = {
      ...model,
      formulas: formulas.map((f) =>
        f.name === 'Score'
          ? { ...f, expression: '42', scale: 0, dataType: 'Currency' as const }
          : f,
      ),
    };
    expect(compareFlowArtifacts(source, xml(changed)).changes).toEqual([
      { path: '/formulas/Score/dataType', kind: 'changed' },
      { path: '/formulas/Score/expression', kind: 'changed' },
      { path: '/formulas/Score/scale', kind: 'changed' },
    ]);
    const added = xml({ ...model, formulas: [...formulas, { name: 'Extra', expression: '1' }] });
    expect(compareFlowArtifacts(source, added).changes).toEqual([
      { path: '/formulas/Extra', kind: 'added' },
    ]);
    expect(compareFlowArtifacts(added, source).changes).toEqual([
      { path: '/formulas/Extra', kind: 'removed' },
    ]);
    expect(
      compareFlowArtifacts(source, xml({ ...model, formulas: [...formulas].reverse() })).status,
    ).toBe('equivalent_within_scope');
  });

  it('preserves XML character references as text without recursively decoding literal entities', () => {
    const encoded = source.content.replace('1 + 2', '&quot;A&#10;B&#x26;&amp;#10;&quot;');
    const parsed = parseFlowXmlText(encoded, name);
    expect(parsed.formulas?.find((f) => f.name === 'DefaultNumber')?.expression).toBe(
      '"A\nB&&#10;"',
    );
    expect(parseFlowXmlText(generator.generate(parsed), name).formulas).toEqual(parsed.formulas);
  });

  it.each([
    { name: 'Broken', expression: ' ' },
    { name: 'Score', expression: '1' },
    { name: 'Result', expression: '1' },
    { name: 'Broken', expression: '1', dataType: 'String', scale: 2 },
    { name: 'Broken', expression: '1', scale: -1 },
  ])('does not validate malformed resource metadata: $name', (formula) => {
    const invalid = { ...model, formulas: [...model.formulas!, formula] } as FlowDSL;
    expect(verifyFlowArtifact(native(invalid)).validity.status).toBe('invalid');
  });

  it('keeps expression evaluation out of scope and fails closed on unsupported nested metadata', () => {
    const opaque = {
      ...model,
      formulas: [...model.formulas!, { name: 'Opaque', expression: 'UNKNOWN_FUNCTION(!)' }],
    };
    expect(verifyFlowArtifact(native(opaque)).validity.status).toBe('valid');
    const extra = {
      ...source,
      content: source.content.replace(
        '<scale>2</scale>',
        '<scale>2</scale><description>secret value</description>',
      ),
    };
    const report = verifyFlowArtifact(extra);
    expect(report.fidelity.status).toBe('partial');
    expect(report.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: '/Flow/formulas[1]/description[1]' }),
      ]),
    );
    expect(JSON.stringify(report.diagnostics)).not.toContain('secret value');
    expect(compareFlowArtifacts(source, extra).status).toBe('inconclusive');
  });
});
