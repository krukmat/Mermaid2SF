import { isDeepStrictEqual } from 'util';
import { FlowXmlGenerator } from '../generators/flow-xml-generator';
import { MermaidGenerator } from '../generators/mermaid-generator';
import { parseFlowXmlText } from '../reverse/xml-parser';
import { FlowDSL } from '../types/flow-dsl';
import { xmlFidelityDifferences } from '../utils/xml-fidelity';
import {
  ArtifactIdentity,
  FidelityEvidence,
  FlowArtifact,
  SourceFidelity,
  VerificationDiagnostic,
} from './types';

interface FidelityAudit {
  fidelity: SourceFidelity;
  diagnostics: VerificationDiagnostic[];
}

type Difference = { path: string; kind: 'missing' | 'added' | 'changed' };

// Only an optional terminal newline is tolerated for exact reconstruction.
// This fail-closed check avoids certifying data that a permissive parser skipped.
function exactText(source: string, generated: string): boolean {
  return source === generated || source === `${generated}\n`;
}

function jsonPointerSegment(key: string): string {
  return key.replace(/~/g, '~0').replace(/\//g, '~1');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

// Structural comparison only: deliberately no order normalization or behavioral claim.
function jsonDifferences(before: unknown, after: unknown, path = ''): Difference[] {
  if (isDeepStrictEqual(before, after)) return [];
  if (Array.isArray(before) && Array.isArray(after)) {
    const result: Difference[] = [];
    for (let i = 0; i < Math.max(before.length, after.length); i++) {
      const elementPath = `${path}/${i}`;
      if (i >= before.length) result.push({ path: elementPath, kind: 'added' });
      else if (i >= after.length) result.push({ path: elementPath, kind: 'missing' });
      else result.push(...jsonDifferences(before[i], after[i], elementPath));
    }
    return result;
  }
  if (isRecord(before) && isRecord(after)) {
    const result: Difference[] = [];
    for (const key of [...new Set([...Object.keys(before), ...Object.keys(after)])].sort()) {
      const propertyPath = `${path}/${jsonPointerSegment(key)}`;
      if (!Object.prototype.hasOwnProperty.call(before, key))
        result.push({ path: propertyPath, kind: 'added' });
      else if (!Object.prototype.hasOwnProperty.call(after, key))
        result.push({ path: propertyPath, kind: 'missing' });
      else result.push(...jsonDifferences(before[key], after[key], propertyPath));
    }
    return result;
  }
  return [{ path: path || '/', kind: 'changed' }];
}

function isPresentation(format: FlowArtifact['format'], path: string): boolean {
  // Only explicit node coordinates are known presentation metadata. Never
  // suppress an identically named field within a business value or screen.
  if (format === 'salesforce_flow_xml') {
    return /^\/Flow\/(?:start|assignments|decisions|screens|recordLookups|recordCreates|recordUpdates|subflows)\[\d+\]\/location[XY]\[1\]$/.test(
      path,
    );
  }
  return format === 'flowir_v2' && /^\/elements\/\d+\/layout(?:\/[xy])?$/.test(path);
}

// Use only in conjunction with the structural audit. Markup discarded by the
// permissive XML parser must still differ lexically and prevent certification.
function normalizedXmlText(xml: string): string {
  return (
    xml
      .replace(/(<location[XY]>)-?\d+(<\/location[XY]>)/g, '$1#COORD$2')
      .replace(/>[ \t\r\n]+</g, '><')
      // A Start connector is a single named property. The existing fixtures
      // place it either before or after trigger metadata. Relocate its exact
      // token sequence, never remove it; the structural audit must also match.
      .replace(/<start>([\s\S]*?)<\/start>/g, (start, body: string) => {
        const connectors = body.match(
          /<connector><targetReference>[^<]+<\/targetReference><\/connector>/g,
        );
        if (connectors?.length !== 1) return start;
        return `<start>${body.replace(connectors[0], '')}${connectors[0]}</start>`;
      })
      .trim()
  );
}

function normalizedIr(raw: unknown): unknown {
  if (!isRecord(raw)) return raw;
  const result = { ...raw };
  for (const [collection, identity] of [
    ['elements', 'id'],
    ['variables', 'name'],
    ['choices', 'name'],
    ['formulas', 'name'],
  ]) {
    const items = result[collection];
    if (
      !Array.isArray(items) ||
      !items.every((item) => isRecord(item) && typeof item[identity] === 'string')
    )
      continue;
    result[collection] = items
      .map((item) => {
        if (collection !== 'elements') return item;
        const presentationFree = { ...item };
        delete presentationFree.layout;
        return presentationFree;
      })
      .sort((a, b) => String(a[identity]).localeCompare(String(b[identity])));
  }
  return result;
}

function firstDifferentLine(before: string, after: string): string {
  const original = before.split('\n');
  const generated = after.split('\n');
  let line = 0;
  while (line < original.length && line < generated.length && original[line] === generated[line])
    line++;
  return `/lines/${line + 1}`;
}

export function auditSourceFidelity(
  artifact: FlowArtifact,
  source: ArtifactIdentity,
  flowIR: FlowDSL,
): FidelityAudit {
  const diagnostics: VerificationDiagnostic[] = [];
  const evidence: FidelityEvidence[] = [];
  let exact = false;
  let possibleLoss = false;
  let experimental = false;
  const emit = (
    code: string,
    severity: VerificationDiagnostic['severity'],
    message: string,
    path?: string,
    elementId?: string,
  ): void => {
    diagnostics.push({
      code,
      severity,
      stage: 'fidelity',
      source,
      message,
      ...(path && { path }),
      ...(elementId && { elementId }),
    });
  };
  const recordDifferences = (differences: Difference[]): void => {
    for (const difference of differences) {
      const presentation = isPresentation(artifact.format, difference.path);
      if (!presentation) possibleLoss = true;
      emit(
        presentation ? 'M2SF-FIDELITY-PRESENTATION' : 'M2SF-FIDELITY-DISCREPANCY',
        presentation ? 'info' : 'warning',
        `${presentation ? 'Presentation' : 'Potential source fidelity'} discrepancy (${difference.kind}) after reconstruction.`,
        difference.path,
      );
    }
  };

  // These types are explicitly outside the existing fidelity contract. Exact
  // text reproduction alone cannot promote experiments to verified support.
  flowIR.elements.forEach((element, index) => {
    if (['Loop', 'Wait', 'Fault'].includes(element.type)) {
      experimental = true;
      emit(
        'M2SF-FIDELITY-UNSUPPORTED',
        'warning',
        `Fidelity of ${element.type} is outside the documented subset.`,
        `/elements/${index}`,
        element.id,
      );
    }
  });

  try {
    switch (artifact.format) {
      case 'salesforce_flow_xml': {
        const generated = new FlowXmlGenerator().generate(flowIR);
        recordDifferences(xmlFidelityDifferences(artifact.content, generated));
        evidence.push('xml_reconstruction_audit');
        exact = exactText(artifact.content, generated);
        if (exact) evidence.push('xml_reconstruction_exact');
        else if (
          !possibleLoss &&
          normalizedXmlText(artifact.content) === normalizedXmlText(generated)
        ) {
          exact = true;
          evidence.push('xml_reconstruction_normalized');
        }
        break;
      }
      case 'mermaid': {
        const generated = new MermaidGenerator().generate(flowIR);
        exact = exactText(artifact.content, generated);
        if (exact) evidence.push('mermaid_reconstruction_exact');
        else
          emit(
            'M2SF-FIDELITY-MERMAID-UNVERIFIED',
            'warning',
            'Mermaid source differs from canonical reconstruction; unrepresented constructs or formatting may be present.',
            firstDifferentLine(artifact.content, generated),
          );
        break;
      }
      case 'flowir_v2': {
        // Round-trip the native model through the platform adapter. Retain all
        // JSON fields for comparison, including keys the old schema permits but
        // the adapter does not represent. Do not use the semantic comparator yet.
        const before: unknown = JSON.parse(artifact.content);
        const generated = new FlowXmlGenerator().generate(flowIR);
        const after: unknown = JSON.parse(
          JSON.stringify(parseFlowXmlText(generated, flowIR.flowApiName)),
        );
        const differences = jsonDifferences(before, after);
        const canonical =
          exactText(artifact.content, JSON.stringify(before)) ||
          exactText(artifact.content, JSON.stringify(before, null, 2));
        exact = canonical && differences.length === 0;
        if (exact) evidence.push('flowir_xml_roundtrip_exact');
        else if (canonical && isDeepStrictEqual(normalizedIr(before), normalizedIr(after))) {
          exact = true;
          evidence.push('flowir_xml_roundtrip_normalized');
          emit(
            'M2SF-FIDELITY-PRESENTATION',
            'info',
            'Only layout or independent named-collection order differs.',
          );
        } else recordDifferences(differences);
        break;
      }
    }
  } catch {
    emit(
      'M2SF-FIDELITY-AUDIT-UNVERIFIED',
      'warning',
      'Source reconstruction audit could not be completed.',
    );
    return {
      fidelity: {
        status: possibleLoss ? 'partial' : 'unverified',
        scope: 'source_reconstruction',
        evidence,
      },
      diagnostics,
    };
  }
  const status = possibleLoss
    ? 'partial'
    : exact && !experimental
      ? 'complete_within_scope'
      : 'unverified';
  if (status === 'unverified')
    emit(
      'M2SF-FIDELITY-UNVERIFIED',
      'warning',
      'Exact source preservation within the documented scope has not been established.',
    );
  return { fidelity: { status, scope: 'source_reconstruction', evidence }, diagnostics };
}
