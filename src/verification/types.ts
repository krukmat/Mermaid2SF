export type ArtifactFormat = 'salesforce_flow_xml' | 'mermaid' | 'flowir_v2';

export interface ArtifactIdentity {
  format: ArtifactFormat;
  name: string;
}

export interface FlowArtifact {
  format: ArtifactFormat;
  content: string;
  name?: string;
}

export interface VerificationDiagnostic {
  code: string;
  severity: 'error' | 'warning' | 'info';
  stage: 'parse' | 'validate' | 'fidelity';
  source: ArtifactIdentity;
  message: string;
  path?: string;
  elementId?: string;
}

export interface StaticValidity {
  status: 'valid' | 'invalid' | 'unverified';
  scope: 'represented_flowir_static_checks';
}

export type FidelityStatus = 'complete_within_scope' | 'partial' | 'unverified';
export type FidelityEvidence =
  | 'xml_reconstruction_exact'
  | 'xml_reconstruction_normalized'
  | 'xml_reconstruction_audit'
  | 'mermaid_reconstruction_exact'
  | 'flowir_xml_roundtrip_exact'
  | 'flowir_xml_roundtrip_normalized';

export interface SourceFidelity {
  status: FidelityStatus;
  // Reconstructing the artifact is evidence of representation preservation,
  // not proof of Salesforce runtime behavior or deployment compatibility.
  scope: 'source_reconstruction';
  evidence: FidelityEvidence[];
}

export interface VerificationReport {
  contractVersion: 1;
  source: ArtifactIdentity;
  validity: StaticValidity;
  fidelity: SourceFidelity;
  diagnostics: VerificationDiagnostic[];
}

export interface SemanticChange {
  path: string;
  kind: 'added' | 'removed' | 'changed';
}

export interface ComparisonReport {
  contractVersion: 1;
  scope: 'represented_flowir_semantics';
  status: 'equivalent_within_scope' | 'different' | 'inconclusive';
  exhaustiveWithinScope: boolean;
  before: VerificationReport;
  after: VerificationReport;
  changes: SemanticChange[];
  reason?: 'invalid_or_unparseable_model' | 'incomplete_source_fidelity' | 'comparison_unverified';
}
