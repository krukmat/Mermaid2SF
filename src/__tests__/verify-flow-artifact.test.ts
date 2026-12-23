import { readFileSync } from 'fs';
import { join } from 'path';
import { FlowXmlGenerator } from '../generators/flow-xml-generator';
import { MermaidGenerator } from '../generators/mermaid-generator';
import { parseFlowXmlText } from '../reverse/xml-parser';
import { FlowDSL } from '../types/flow-dsl';
import { FlowArtifact, verifyFlowArtifact } from '../verification';
import { verifyArtifactWithModel } from '../verification/verify-flow-artifact';

const simple: FlowDSL = {
  version: 2,
  flowApiName: 'Demo',
  label: 'Demo',
  flowKind: 'Autolaunched',
  processType: 'Autolaunched',
  apiVersion: '67.0',
  status: 'Draft',
  startElement: 'Start',
  elements: [
    { id: 'Start', apiName: 'Start', type: 'Start', next: 'End' },
    { id: 'End', apiName: 'End', type: 'End' },
  ],
};
const xml = new FlowXmlGenerator().generate(simple);
const mermaid = new MermaidGenerator().generate(simple);
const json = JSON.stringify(parseFlowXmlText(xml, 'Demo'));
const artifact = (format: FlowArtifact['format'], content: string): FlowArtifact => ({
  format,
  content,
  name: 'Demo',
});

function checkDiagnostic(
  report: ReturnType<typeof verifyFlowArtifact>,
  code: string,
  path: string,
): void {
  expect(report.diagnostics).toEqual(
    expect.arrayContaining([expect.objectContaining({ code, path, source: report.source })]),
  );
}

describe('standalone source verification contract', () => {
  it.each([
    ['salesforce_flow_xml', xml, 'xml_reconstruction_exact'],
    ['mermaid', mermaid, 'mermaid_reconstruction_exact'],
    ['flowir_v2', json, 'flowir_xml_roundtrip_exact'],
  ] as const)(
    'certifies exact %s reconstruction only within scope',
    (format, content, evidence) => {
      const source = artifact(format, content);
      const report = verifyFlowArtifact(source);
      expect(report.contractVersion).toBe(1);
      expect(report.validity).toEqual({
        status: 'valid',
        scope: 'represented_flowir_static_checks',
      });
      expect(report.fidelity.status).toBe('complete_within_scope');
      expect(report.fidelity.scope).toBe('source_reconstruction');
      expect(report.fidelity.evidence).toContain(evidence);
      expect(verifyArtifactWithModel(source).model?.version).toBe(2);
      expect(report).not.toHaveProperty('flowIR');
      expect(verifyFlowArtifact(source)).toEqual(report);
    },
  );

  it('distinguishes model validation from source loss, without exposing constant values', () => {
    const source = artifact(
      'salesforce_flow_xml',
      xml.replace(
        '</Flow>',
        '<constants><name>Test</name><dataType>Number</dataType><value><numberValue>987654321</numberValue></value></constants></Flow>',
      ),
    );
    const report = verifyFlowArtifact(source);
    expect(report.validity.status).toBe('valid');
    expect(report.fidelity.status).toBe('partial');
    expect(report.fidelity.evidence).not.toContain('xml_reconstruction_exact');
    checkDiagnostic(report, 'M2SF-FIDELITY-DISCREPANCY', '/Flow/constants[1]');
    expect(JSON.stringify(report.diagnostics)).not.toContain('987654321');
    expect(verifyArtifactWithModel(source).model).toEqual(
      verifyArtifactWithModel(artifact('salesforce_flow_xml', xml)).model,
    );
  });

  it('detects an ignored nested assignment operator in XML', () => {
    const rich = readFileSync(
      join(__dirname, '../../test/fixtures/Golden_Autolaunched_Rich.flow-meta.xml'),
      'utf8',
    );
    const report = verifyFlowArtifact(
      artifact(
        'salesforce_flow_xml',
        rich.replace('<operator>Assign</operator>', '<operator>Add</operator>'),
      ),
    );
    expect(report.validity.status).toBe('valid');
    expect(report.fidelity.status).toBe('partial');
    checkDiagnostic(
      report,
      'M2SF-FIDELITY-DISCREPANCY',
      '/Flow/assignments[1]/assignmentItems[1]/operator[1]',
    );
  });

  it('distinguishes coordinate-only normalization from potential functional loss', () => {
    const source = artifact(
      'salesforce_flow_xml',
      xml.replace('<locationY>0</locationY>', '<locationY>10</locationY>'),
    );
    const report = verifyFlowArtifact(source);
    expect(report.validity.status).toBe('valid');
    expect(report.fidelity.status).toBe('complete_within_scope');
    expect(report.fidelity.evidence).toContain('xml_reconstruction_normalized');
    checkDiagnostic(report, 'M2SF-FIDELITY-PRESENTATION', '/Flow/start[1]/locationY[1]');
    expect(report.diagnostics.some((d) => d.code === 'M2SF-FIDELITY-DISCREPANCY')).toBe(false);
  });

  it('does not certify XML merely because the permissive tree comparison matches', () => {
    const source = artifact('salesforce_flow_xml', `${xml}<!-- unrepresented XML comment -->`);
    const report = verifyFlowArtifact(source);
    expect(report.validity.status).toBe('valid');
    expect(report.fidelity.status).toBe('unverified');
    expect(report.fidelity.evidence).not.toContain('xml_reconstruction_exact');
  });

  it('reports an unknown Mermaid property as unverified, even when parsed model is valid', () => {
    const source = artifact(
      'mermaid',
      mermaid.replace('START: Start', 'START: Start\\nunknown: abc'),
    );
    expect(source.content).not.toBe(mermaid);
    const report = verifyFlowArtifact(source);
    expect(report.validity.status).toBe('valid');
    expect(report.fidelity.status).toBe('unverified');
    checkDiagnostic(report, 'M2SF-FIDELITY-MERMAID-UNVERIFIED', '/lines/2');
  });

  it('reports a permissively accepted but unrepresented FlowIR element property at its path', () => {
    const data = JSON.parse(json);
    data.elements[0]['unknown/property~'] = 'secret-value';
    const report = verifyFlowArtifact(artifact('flowir_v2', JSON.stringify(data)));
    expect(report.validity.status).toBe('valid');
    expect(report.fidelity.status).toBe('partial');
    checkDiagnostic(report, 'M2SF-FIDELITY-DISCREPANCY', '/elements/0/unknown~1property~0');
    expect(JSON.stringify(report)).not.toContain('secret-value');
  });

  it('does not certify native JSON containing silently discarded duplicate keys', () => {
    const content = json.replace('"version":2', '"version":1,"version":2');
    const report = verifyFlowArtifact(artifact('flowir_v2', content));
    expect(report.validity.status).toBe('valid');
    expect(report.fidelity.status).toBe('unverified');
  });

  it('does not certify experimental elements even with an exact reconstruction', () => {
    const loop: FlowDSL = {
      ...simple,
      variables: [
        { name: 'records', dataType: 'String', isCollection: true, isInput: true, isOutput: false },
      ],
      elements: [
        { ...simple.elements[0], next: 'Loop' },
        { id: 'Loop', apiName: 'Loop', type: 'Loop', collection: 'records', next: 'End' },
        simple.elements[1],
      ],
    };
    const source = artifact('mermaid', new MermaidGenerator().generate(loop));
    const report = verifyFlowArtifact(source);
    expect(report.validity.status).toBe('valid');
    expect(report.fidelity.status).toBe('unverified');
    expect(report.fidelity.evidence).toContain('mermaid_reconstruction_exact');
    checkDiagnostic(report, 'M2SF-FIDELITY-UNSUPPORTED', '/elements/1');
  });

  it('normalizes artifact names and fails closed at the runtime format boundary', () => {
    expect(verifyFlowArtifact({ format: 'salesforce_flow_xml', content: xml }).source.name).toBe(
      'Flow',
    );
    expect(
      verifyFlowArtifact({ format: 'salesforce_flow_xml', content: xml, name: '123.flow-meta.xml' })
        .source.name,
    ).toBe('Flow_123');
    const unsupported = verifyFlowArtifact({
      format: 'other' as FlowArtifact['format'],
      content: 'abc',
    });
    expect(unsupported.fidelity.status).toBe('unverified');
    expect(unsupported.diagnostics[0].code).toBe('M2SF-ARTIFACT-PARSE');
    for (const content of ['null', '[]', '{}', '42']) {
      expect(verifyFlowArtifact(artifact('flowir_v2', content)).fidelity.status).toBe('unverified');
    }
  });

  it('handles invalid and unparseable inputs without a false guarantee', () => {
    expect(verifyFlowArtifact(artifact('mermaid', '  ')).validity.status).toBe('invalid');
    for (const source of [
      artifact('salesforce_flow_xml', '<Flow>'),
      artifact('mermaid', 'not a diagram'),
      artifact('flowir_v2', '{'),
      artifact('flowir_v2', '{"version":1}'),
    ]) {
      const report = verifyFlowArtifact(source);
      expect(report.validity.status).toBe('unverified');
      expect(report.fidelity.status).toBe('unverified');
      expect(report).not.toHaveProperty('flowIR');
      expect(report.diagnostics[0].code).toBe('M2SF-ARTIFACT-PARSE');
    }
    const invalidModel = { ...simple, startElement: 'MissingStart' };
    const invalid = verifyFlowArtifact(artifact('flowir_v2', JSON.stringify(invalidModel)));
    expect(invalid.validity.status).toBe('invalid');
    expect(invalid.fidelity.status).toBe('unverified');
    expect(invalid).not.toHaveProperty('flowIR');
    expect(invalid.diagnostics.some((d) => d.code === 'INVALID_START_REFERENCE')).toBe(true);
  });

  it('does not throw when a permissive schema allows an incomplete nested element', () => {
    const invalid = JSON.stringify({
      ...simple,
      elements: [
        { ...simple.elements[0], next: 'Decision' },
        { id: 'Decision', type: 'Decision', apiName: 'Decision' },
        simple.elements[1],
      ],
    });
    const report = verifyFlowArtifact(artifact('flowir_v2', invalid));
    expect(report.validity.status).not.toBe('valid');
    expect(report.fidelity.status).toBe('unverified');
    expect(report).not.toHaveProperty('flowIR');
  });
});
