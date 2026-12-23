import { FlowDSL } from '../types/flow-dsl';
import { FlowValidator } from '../validator/flow-validator';
import { parseArtifact, artifactName } from './artifact-adapter';
import { auditSourceFidelity } from './source-fidelity';
import { FlowArtifact, VerificationReport, VerificationDiagnostic } from './types';

interface VerifiedModel {
  report: VerificationReport;
  model?: FlowDSL;
}

/** Internal core output for comparison; never serialize the model in a verification report. */
export function verifyArtifactWithModel(artifact: FlowArtifact): VerifiedModel {
  const source = { format: artifact.format, name: artifactName(artifact) };
  const report: VerificationReport = {
    contractVersion: 1,
    source,
    validity: { status: 'unverified', scope: 'represented_flowir_static_checks' },
    fidelity: { status: 'unverified', scope: 'source_reconstruction', evidence: [] },
    diagnostics: [],
  };
  const emit = (
    code: string,
    severity: VerificationDiagnostic['severity'],
    stage: VerificationDiagnostic['stage'],
    message: string,
    elementId?: string,
  ): void => {
    report.diagnostics.push({
      code,
      severity,
      stage,
      source,
      message,
      ...(elementId && { elementId }),
    });
  };
  if (typeof artifact.content !== 'string' || !artifact.content.trim()) {
    report.validity.status = 'invalid';
    emit('M2SF-ARTIFACT-EMPTY', 'error', 'parse', 'Artifact content must be nonempty text.');
    return { report };
  }

  let model: FlowDSL;
  try {
    model = parseArtifact(artifact);
  } catch {
    emit(
      'M2SF-ARTIFACT-PARSE',
      'error',
      'parse',
      'Input could not be parsed into a supported FlowIR v2 model.',
    );
    return { report };
  }

  try {
    const validation = new FlowValidator().validate(model);
    report.validity.status = validation.valid ? 'valid' : 'invalid';
    for (const error of validation.errors)
      emit(error.code, 'error', 'validate', error.message, error.elementId);
    for (const warning of validation.warnings)
      emit(warning.code, 'warning', 'validate', warning.message, warning.elementId);
    if (!validation.valid) return { report };
  } catch {
    emit(
      'M2SF-ARTIFACT-VALIDATION',
      'error',
      'validate',
      'Static model validation could not be completed.',
    );
    return { report };
  }

  const audit = auditSourceFidelity(artifact, source, model);
  report.fidelity = audit.fidelity;
  report.diagnostics.push(...audit.diagnostics);
  return { report, model };
}

/** Offline, deterministic artifact verification. No server, provider, or org dependency. */
export function verifyFlowArtifact(artifact: FlowArtifact): VerificationReport {
  return verifyArtifactWithModel(artifact).report;
}
