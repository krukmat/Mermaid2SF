import { isDeepStrictEqual } from 'util';
import { flowSemanticSnapshot } from '../utils/flow-semantic';
import { verifyArtifactWithModel } from './verify-flow-artifact';
import { ComparisonReport, FlowArtifact, SemanticChange } from './types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function childPath(path: string, key: string): string {
  return `${path}/${key.replace(/~/g, '~0').replace(/\//g, '~1')}`;
}

function indexByIdentity(values: unknown[], key: string): Map<string, unknown> {
  const indexed = new Map<string, unknown>();
  for (const value of values) {
    if (!isRecord(value) || typeof value[key] !== 'string' || indexed.has(value[key])) {
      throw new Error('Named collection has ambiguous identities');
    }
    indexed.set(value[key], value);
  }
  return indexed;
}

function compareNamed(
  before: unknown[],
  after: unknown[],
  path: string,
  changes: SemanticChange[],
): void {
  const identity = path === '/elements' ? 'id' : 'name';
  const left = indexByIdentity(before, identity);
  const right = indexByIdentity(after, identity);
  for (const name of [...new Set([...left.keys(), ...right.keys()])].sort()) {
    const location = childPath(path, name);
    if (!left.has(name)) changes.push({ path: location, kind: 'added' });
    else if (!right.has(name)) changes.push({ path: location, kind: 'removed' });
    else compareValues(left.get(name), right.get(name), location, changes);
  }
}

function compareValues(
  before: unknown,
  after: unknown,
  path: string,
  changes: SemanticChange[],
): void {
  // Check identity uniqueness even in identical collections.
  if (
    Array.isArray(before) &&
    Array.isArray(after) &&
    ['/elements', '/variables', '/choices', '/formulas'].includes(path)
  ) {
    compareNamed(before, after, path, changes);
    return;
  }
  if (isRecord(before) && isRecord(after)) {
    for (const key of [...new Set([...Object.keys(before), ...Object.keys(after)])].sort()) {
      const location = childPath(path, key);
      if (!Object.prototype.hasOwnProperty.call(before, key))
        changes.push({ path: location, kind: 'added' });
      else if (!Object.prototype.hasOwnProperty.call(after, key))
        changes.push({ path: location, kind: 'removed' });
      else compareValues(before[key], after[key], location, changes);
    }
    return;
  }
  if (isDeepStrictEqual(before, after)) return;
  if (Array.isArray(before) && Array.isArray(after)) {
    // These are ordered semantic sequences, such as Decision rules, assignments,
    // condition expressions or screen fields; never sort them to force equality.
    for (let i = 0; i < Math.max(before.length, after.length); i++) {
      const location = `${path}/${i}`;
      if (i >= before.length) changes.push({ path: location, kind: 'added' });
      else if (i >= after.length) changes.push({ path: location, kind: 'removed' });
      else compareValues(before[i], after[i], location, changes);
    }
    return;
  }
  changes.push({ path: path || '/', kind: 'changed' });
}

/** Compare represented FlowIR semantics, not execution behavior or unknown metadata. */
export function compareFlowArtifacts(before: FlowArtifact, after: FlowArtifact): ComparisonReport {
  const left = verifyArtifactWithModel(before);
  const right = verifyArtifactWithModel(after);
  const report: ComparisonReport = {
    contractVersion: 1,
    scope: 'represented_flowir_semantics',
    status: 'inconclusive',
    exhaustiveWithinScope: false,
    before: left.report,
    after: right.report,
    changes: [],
  };
  if (!left.model || !right.model) {
    report.reason = 'invalid_or_unparseable_model';
    return report;
  }
  try {
    compareValues(
      flowSemanticSnapshot(left.model),
      flowSemanticSnapshot(right.model),
      '',
      report.changes,
    );
  } catch {
    report.changes = [];
    report.reason = 'comparison_unverified';
    return report;
  }
  report.exhaustiveWithinScope = [left.report, right.report].every(
    (source) => source.fidelity.status === 'complete_within_scope',
  );
  if (!report.exhaustiveWithinScope) report.reason = 'incomplete_source_fidelity';
  if (report.changes.length > 0) report.status = 'different';
  else if (report.exhaustiveWithinScope) report.status = 'equivalent_within_scope';
  return report;
}
