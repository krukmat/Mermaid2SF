import { mkdtempSync, writeFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { FlowXmlGenerator } from '../../generators/flow-xml-generator';
import { createVerifyCommand, createCompareCommand } from '../../cli/commands/verification';
import { FlowDSL } from '../../types/flow-dsl';

const model: FlowDSL = {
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
const dir = mkdtempSync(join(tmpdir(), 'mermaid2sf-verification-'));
const original = join(dir, 'original.flow-meta.xml');
const identical = join(dir, 'identical.flow-meta.xml');
const different = join(dir, 'different.flow-meta.xml');
const incomplete = join(dir, 'incomplete.flow-meta.xml');
const generator = new FlowXmlGenerator();
const xml = generator.generate(model);
writeFileSync(original, xml);
writeFileSync(identical, xml);
writeFileSync(different, generator.generate({ ...model, status: 'Active' }));
writeFileSync(
  incomplete,
  xml.replace(
    '</Flow>',
    '<constants><name>Test</name><dataType>Number</dataType><value><numberValue>1</numberValue></value></constants></Flow>',
  ),
);

afterAll(() => rmSync(dir, { recursive: true, force: true }));

function run(
  command: 'verify' | 'compare',
  args: string[],
): { stdout: string; stderr: string; exitCode: number } {
  const previousExit = process.exitCode;
  let stdout = '';
  let stderr = '';
  const out = jest.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
    stdout += String(chunk);
    return true;
  });
  const err = jest.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
    stderr += String(chunk);
    return true;
  });
  try {
    // Fresh Commander instances for each invocation, with real filesystem inputs.
    (command === 'verify' ? createVerifyCommand() : createCompareCommand()).parse(args, {
      from: 'user',
    });
    return { stdout, stderr, exitCode: Number(process.exitCode) };
  } finally {
    out.mockRestore();
    err.mockRestore();
    process.exitCode = previousExit;
  }
}

describe('verification CLI', () => {
  it('verify outputs machine-readable results with distinct proven and unverified exit codes', () => {
    const valid = run('verify', ['--input', original, '--json']);
    expect(valid.exitCode).toBe(0);
    expect(JSON.parse(valid.stdout).fidelity.status).toBe('complete_within_scope');
    const partial = run('verify', ['--input', incomplete]);
    expect(partial.exitCode).toBe(2);
    expect(partial.stdout).toContain('fidelity=partial');
    expect(partial.stdout).toContain('/Flow/constants[1]');
  });

  it('compare returns 0 for equivalent, 1 for differences, 2 for inconclusive', () => {
    for (const [file, exit, expected] of [
      [identical, 0, 'equivalent_within_scope'],
      [different, 1, 'different'],
      [incomplete, 2, 'inconclusive'],
    ] as const) {
      const result = run('compare', [
        '--before',
        original,
        '--after',
        file,
        '--name',
        'Demo',
        '--json',
      ]);
      expect(result.exitCode).toBe(exit);
      expect(JSON.parse(result.stdout).status).toBe(expected);
    }
    expect(
      run('compare', ['--before', original, '--after', different, '--name', 'Demo']).stdout,
    ).toContain('changed: /status');
  });

  it('returns an operational error for unsupported formats or missing files', () => {
    const missing = run('verify', ['--input', join(dir, 'absent.xml')]);
    expect(missing.exitCode).toBe(3);
    expect(missing.stderr).toContain('Verification input error');
    expect(run('verify', ['--input', original, '--format', 'unknown']).exitCode).toBe(3);
    expect(run('verify', ['--input', join(dir, 'unknown.txt')]).exitCode).toBe(3);
  });
});
