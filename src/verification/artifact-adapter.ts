import { IntermediateModelBuilder } from '../dsl/intermediate-model-builder';
import { MetadataExtractor } from '../extractor/metadata-extractor';
import { MermaidParser } from '../parser/mermaid-parser';
import { parseFlowXmlText } from '../reverse/xml-parser';
import { FlowDSL } from '../types/flow-dsl';
import { FlowArtifact } from './types';

export function artifactName(artifact: FlowArtifact): string {
  const name = (artifact.name || 'Flow')
    .replace(/\.flow-meta\.xml$/i, '')
    .replace(/\.mmd$/i, '')
    .replace(/\.flow\.json$/i, '')
    .replace(/[^A-Za-z0-9_]/g, '_');
  return /^[A-Za-z]/.test(name) ? name : `Flow_${name}`;
}

export function parseArtifact(artifact: FlowArtifact): FlowDSL {
  const name = artifactName(artifact);
  switch (artifact.format) {
    case 'salesforce_flow_xml':
      return parseFlowXmlText(artifact.content, name);
    case 'mermaid': {
      const graph = new MermaidParser().parse(artifact.content);
      const extractor = new MetadataExtractor();
      const metadata = new Map(graph.nodes.map((node) => [node.id, extractor.extract(node)]));
      return new IntermediateModelBuilder().build(graph, metadata, name, name.replace(/_/g, ' '));
    }
    case 'flowir_v2': {
      const raw: unknown = JSON.parse(artifact.content);
      if (
        !raw ||
        typeof raw !== 'object' ||
        Array.isArray(raw) ||
        !('version' in raw) ||
        raw.version !== 2
      ) {
        throw new Error('Expected FlowIR version 2');
      }
      // Do not discard unknown keys before the schema validation and fidelity audit.
      return raw as FlowDSL;
    }
    default:
      throw new Error('Unsupported artifact format');
  }
}
