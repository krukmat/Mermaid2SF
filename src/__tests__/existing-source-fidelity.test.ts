import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { FlowXmlGenerator } from '../generators/flow-xml-generator';
import { MermaidGenerator } from '../generators/mermaid-generator';
import { parseFlowXmlText } from '../reverse/xml-parser';
import { compareFlowArtifacts, FlowArtifact, verifyFlowArtifact } from '../verification';
import { verifyArtifactWithModel } from '../verification/verify-flow-artifact';

const fixtures = join(__dirname, '../../test/fixtures');
const files = readdirSync(fixtures).filter((file) => file.endsWith('.flow-meta.xml'));
const xmlGenerator = new FlowXmlGenerator();
const mermaidGenerator = new MermaidGenerator();

function fixture(file: string): FlowArtifact {
  return {
    format: 'salesforce_flow_xml',
    name: file.replace('.flow-meta.xml', ''),
    content: readFileSync(join(fixtures, file), 'utf8'),
  };
}

describe('fidelity of existing supported fixtures', () => {
  it.each(files)('%s preserves source and compares equivalent across XML and Mermaid', (file) => {
    const source = fixture(file);
    const model = parseFlowXmlText(source.content, source.name);
    const verify = verifyFlowArtifact(source);
    expect(verify.validity.status).toBe('valid');
    expect(verify.fidelity.status).toBe('complete_within_scope');

    const mermaid: FlowArtifact = {
      format: 'mermaid',
      name: source.name,
      content: mermaidGenerator.generate(model),
    };
    const generated = verifyArtifactWithModel(mermaid);
    expect(generated.report.fidelity.status).toBe('complete_within_scope');
    expect(compareFlowArtifacts(source, mermaid).status).toBe('equivalent_within_scope');
    expect(generated.model?.label).toBe(model.label);

    for (const element of model.elements) {
      const converted = generated.model?.elements.find((item) => item.id === element.id);
      if (element.type === 'Decision' && converted?.type === 'Decision') {
        expect(converted.outcomes.map((item) => [item.name, item.label])).toEqual(
          element.outcomes.map((item) => [item.name, item.label]),
        );
      }
      if (element.type === 'GetRecords' && converted?.type === 'GetRecords') {
        expect(converted.fields).toEqual(element.fields);
      }
    }

    const regenerated: FlowArtifact = {
      ...source,
      content: xmlGenerator.generate(generated.model!),
    };
    expect(compareFlowArtifacts(source, regenerated).status).toBe('equivalent_within_scope');
  });

  it('detects an actual change to a Decision rule label', () => {
    const source = fixture('Golden_Autolaunched_Rich.flow-meta.xml');
    const changed = {
      ...source,
      content: source.content.replace('<label>Has Account</label>', '<label>Account found</label>'),
    };
    const result = compareFlowArtifacts(source, changed);
    expect(result.status).toBe('different');
    expect(result.exhaustiveWithinScope).toBe(true);
    expect(result.changes).toContainEqual(
      expect.objectContaining({
        kind: 'changed',
        path: expect.stringMatching(/\/outcomes\/\d+\/label$/),
      }),
    );
  });

  it('does not normalize away unknown Start metadata', () => {
    const source = fixture('Golden_RecordTriggered_AfterSave_Rich.flow-meta.xml');
    const altered = {
      ...source,
      content: source.content.replace(
        '</start>',
        '<unknownStartProperty>true</unknownStartProperty></start>',
      ),
    };
    expect(verifyFlowArtifact(altered).fidelity.status).toBe('partial');
    expect(compareFlowArtifacts(source, altered).status).toBe('inconclusive');
  });
});
