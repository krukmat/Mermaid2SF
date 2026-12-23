import { FlowXmlGenerator } from '../generators/flow-xml-generator';
import { MermaidGenerator } from '../generators/mermaid-generator';
import { parseFlowXmlText } from '../reverse/xml-parser';
import { DecisionElement, FlowDSL, reference } from '../types/flow-dsl';
import { compareFlowArtifacts, FlowArtifact } from '../verification';
import { verifyArtifactWithModel } from '../verification/verify-flow-artifact';

const simple: FlowDSL = {
  version: 2,
  flowApiName: 'Demo',
  label: 'Demo',
  processType: 'Autolaunched',
  flowKind: 'Autolaunched',
  apiVersion: '67.0',
  status: 'Draft',
  startElement: 'Start',
  elements: [
    { id: 'Start', apiName: 'Start', type: 'Start', next: 'End' },
    { id: 'End', apiName: 'End', type: 'End' },
  ],
};
const xml = (model: FlowDSL): FlowArtifact => ({
  format: 'salesforce_flow_xml',
  name: 'Demo',
  content: new FlowXmlGenerator().generate(model),
});
const mermaid = (model: FlowDSL): FlowArtifact => ({
  format: 'mermaid',
  name: 'Demo',
  content: new MermaidGenerator().generate(model),
});
const ir = (model: FlowDSL): FlowArtifact => ({
  format: 'flowir_v2',
  name: 'Demo',
  content: JSON.stringify(model),
});
const numberVariable = (name: string) => ({
  name,
  dataType: 'Number',
  isCollection: false,
  isInput: true,
  isOutput: false,
});

const decision: DecisionElement = {
  id: 'Choose',
  type: 'Decision',
  apiName: 'Choose',
  outcomes: [
    {
      name: 'Z_High',
      next: 'High',
      conditions: [
        {
          left: reference('score'),
          operator: 'GreaterThanOrEqualTo',
          right: { kind: 'number', value: 10 },
        },
      ],
    },
    {
      name: 'A_Low',
      next: 'Low',
      conditions: [
        {
          left: reference('score'),
          operator: 'GreaterThanOrEqualTo',
          right: { kind: 'number', value: 5 },
        },
      ],
    },
    { name: 'Default', next: 'End', isDefault: true },
  ],
};
const complex: FlowDSL = {
  ...simple,
  variables: [numberVariable('score'), numberVariable('result'), numberVariable('scratch')],
  elements: [
    { ...simple.elements[0], next: 'Choose' },
    decision,
    {
      id: 'High',
      apiName: 'High',
      type: 'Assignment',
      next: 'End',
      assignments: [
        { variable: 'scratch', value: reference('score') },
        { variable: 'result', value: reference('scratch') },
      ],
    },
    {
      id: 'Low',
      apiName: 'Low',
      type: 'Assignment',
      next: 'End',
      assignments: [{ variable: 'result', value: { kind: 'number', value: 1 } }],
    },
    simple.elements[1],
  ],
};

function outcomes(model: FlowDSL | undefined): string[] | undefined {
  const element = model?.elements.find((item) => item.type === 'Decision');
  return element?.type === 'Decision' ? element.outcomes.map((item) => item.name) : undefined;
}

describe('standalone semantic comparison', () => {
  it('proves equivalence of exact minimal XML, Mermaid and FlowIR inputs', () => {
    const parsed = parseFlowXmlText(xml(simple).content, 'Demo');
    for (const other of [xml(simple), mermaid(simple), ir(parsed)]) {
      const report = compareFlowArtifacts(xml(simple), other);
      expect(report.status).toBe('equivalent_within_scope');
      expect(report.exhaustiveWithinScope).toBe(true);
      expect(report.changes).toEqual([]);
    }
  });

  it('keeps Decision priority in XML and Mermaid, and detects reordering', () => {
    const expected = ['Z_High', 'A_Low', 'Default'];
    expect(outcomes(parseFlowXmlText(xml(complex).content, 'Demo'))).toEqual(expected);
    expect(outcomes(verifyArtifactWithModel(mermaid(complex)).model)).toEqual(expected);
    const reordered = {
      ...complex,
      elements: complex.elements.map((element) =>
        element.type === 'Decision'
          ? {
              ...element,
              outcomes: [element.outcomes[1], element.outcomes[0], element.outcomes[2]],
            }
          : element,
      ),
    };
    for (const build of [xml, mermaid]) {
      const report = compareFlowArtifacts(build(complex), build(reordered));
      expect(report.status).toBe('different');
      expect(
        report.changes.some((change) => change.path.startsWith('/elements/Choose/outcomes/')),
      ).toBe(true);
    }
  });

  it('preserves sequential assignment order in conversion and comparison', () => {
    const model = parseFlowXmlText(xml(complex).content, 'Demo');
    const high = model.elements.find((element) => element.id === 'High');
    expect(high?.type === 'Assignment' && high.assignments.map((item) => item.variable)).toEqual([
      'scratch',
      'result',
    ]);
    const reversed = {
      ...complex,
      elements: complex.elements.map((element) =>
        element.id === 'High' && element.type === 'Assignment'
          ? { ...element, assignments: [...element.assignments].reverse() }
          : element,
      ),
    };
    const report = compareFlowArtifacts(xml(complex), xml(reversed));
    expect(report.status).toBe('different');
    expect(
      report.changes.some((change) => change.path.startsWith('/elements/High/assignments/')),
    ).toBe(true);
  });

  it('ignores node location and independent named collection ordering', () => {
    const original = xml(complex);
    const moved = {
      ...original,
      content: original.content.replace('<locationY>0</locationY>', '<locationY>78</locationY>'),
    };
    expect(compareFlowArtifacts(original, moved).status).toBe('equivalent_within_scope');
    const parsed = parseFlowXmlText(original.content, 'Demo');
    const reordered = {
      ...parsed,
      elements: [...parsed.elements].reverse(),
      variables: [...(parsed.variables || [])].reverse(),
    };
    const report = compareFlowArtifacts(ir(parsed), ir(reordered));
    expect(report.status).toBe('equivalent_within_scope');
    expect(report.changes).toEqual([]);
  });

  it('identifies named additions and removals without spurious positional changes', () => {
    const original = xml(complex);
    const added = xml({
      ...complex,
      variables: [numberVariable('A_First'), ...(complex.variables || [])],
    });
    expect(compareFlowArtifacts(original, added).changes).toEqual([
      { path: '/variables/A_First', kind: 'added' },
    ]);
    expect(compareFlowArtifacts(added, original).changes).toEqual([
      { path: '/variables/A_First', kind: 'removed' },
    ]);
  });

  it('abstains on equal represented snapshots when source fidelity is incomplete', () => {
    const original = xml(simple);
    const extra = {
      ...original,
      content: original.content.replace(
        '</Flow>',
        '<constants><name>Test</name><dataType>Number</dataType><value><numberValue>1</numberValue></value></constants></Flow>',
      ),
    };
    const report = compareFlowArtifacts(extra, original);
    expect(report.status).toBe('inconclusive');
    expect(report.reason).toBe('incomplete_source_fidelity');
    expect(report.changes).toEqual([]);
    expect(report.before.fidelity.status).toBe('partial');
    const changed = compareFlowArtifacts(extra, xml({ ...simple, status: 'Active' }));
    expect(changed.status).toBe('different');
    expect(changed.exhaustiveWithinScope).toBe(false);
    expect(changed.changes).toContainEqual({ path: '/status', kind: 'changed' });
  });

  it('abstains when either input cannot be validated', () => {
    const report = compareFlowArtifacts(xml(simple), { ...xml(simple), content: '<Flow>' });
    expect(report.status).toBe('inconclusive');
    expect(report.reason).toBe('invalid_or_unparseable_model');
  });
});
