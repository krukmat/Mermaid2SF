import { Command } from 'commander';
import { readFileSync } from 'fs';
import { basename } from 'path';
import {
  ArtifactFormat,
  ComparisonReport,
  FlowArtifact,
  VerificationReport,
  compareFlowArtifacts,
  verifyFlowArtifact,
} from '../../verification';

function formatForFile(file: string, explicit?: string): ArtifactFormat {
  if (explicit) {
    if (explicit === 'salesforce_flow_xml' || explicit === 'mermaid' || explicit === 'flowir_v2')
      return explicit;
    throw new Error('Format must be salesforce_flow_xml, mermaid, or flowir_v2');
  }
  if (/\.xml$/i.test(file)) return 'salesforce_flow_xml';
  if (/\.(mmd|mermaid)$/i.test(file)) return 'mermaid';
  if (/\.json$/i.test(file)) return 'flowir_v2';
  throw new Error('Cannot infer artifact format; specify it explicitly');
}

function loadArtifact(file: string, format?: string, name?: string): FlowArtifact {
  return {
    format: formatForFile(file, format),
    content: readFileSync(file, 'utf8'),
    name:
      name || basename(file).replace(/\.(flow-meta\.xml|flow\.json|xml|json|mmd|mermaid)$/i, ''),
  };
}

function showVerification(report: VerificationReport): void {
  process.stdout.write(
    `${report.source.name} (${report.source.format}): validity=${report.validity.status}; fidelity=${report.fidelity.status}\n`,
  );
  for (const diagnostic of report.diagnostics) {
    process.stdout.write(
      `  ${diagnostic.severity}: ${diagnostic.code}${diagnostic.path ? ` ${diagnostic.path}` : ''} — ${diagnostic.message}\n`,
    );
  }
}

function showComparison(report: ComparisonReport): void {
  process.stdout.write(
    `Comparison: ${report.status}; exhaustive within scope: ${report.exhaustiveWithinScope ? 'yes' : 'no'}\n`,
  );
  if (report.reason) process.stdout.write(`Reason: ${report.reason}\n`);
  for (const change of report.changes) process.stdout.write(`  ${change.kind}: ${change.path}\n`);
  showVerification(report.before);
  showVerification(report.after);
}

function printError(error: unknown): void {
  process.stderr.write(
    `Verification input error: ${error instanceof Error ? error.message : 'unknown error'}\n`,
  );
  process.exitCode = 3;
}

export function createVerifyCommand(): Command {
  return new Command('verify')
    .description('Verify static validity and source reconstruction fidelity')
    .requiredOption('--input <path>', 'Flow XML, Mermaid, or FlowIR JSON file')
    .option('--format <format>', 'Explicit artifact format')
    .option('--name <name>', 'Logical Flow API name')
    .option('--json', 'Output deterministic JSON report')
    .action((options: { input: string; format?: string; name?: string; json?: boolean }) => {
      try {
        const report = verifyFlowArtifact(
          loadArtifact(options.input, options.format, options.name),
        );
        if (options.json) process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
        else showVerification(report);
        process.exitCode =
          report.validity.status === 'invalid'
            ? 1
            : report.validity.status === 'valid' &&
                report.fidelity.status === 'complete_within_scope'
              ? 0
              : 2;
      } catch (error) {
        printError(error);
      }
    });
}

export function createCompareCommand(): Command {
  return new Command('compare')
    .description('Compare represented Flow semantics between two artifacts')
    .requiredOption('--before <path>', 'Original artifact')
    .requiredOption('--after <path>', 'Proposed artifact')
    .option('--before-format <format>', 'Explicit original format')
    .option('--after-format <format>', 'Explicit proposed format')
    .option('--name <name>', 'Shared logical Flow API name')
    .option('--json', 'Output deterministic JSON report')
    .action(
      (options: {
        before: string;
        after: string;
        beforeFormat?: string;
        afterFormat?: string;
        name?: string;
        json?: boolean;
      }) => {
        try {
          const report = compareFlowArtifacts(
            loadArtifact(options.before, options.beforeFormat, options.name),
            loadArtifact(options.after, options.afterFormat, options.name),
          );
          if (options.json) process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
          else showComparison(report);
          process.exitCode =
            report.status === 'equivalent_within_scope' ? 0 : report.status === 'different' ? 1 : 2;
        } catch (error) {
          printError(error);
        }
      },
    );
}
