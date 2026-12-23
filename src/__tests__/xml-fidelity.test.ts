import { xmlFidelityDifferences } from '../utils/xml-fidelity';

describe('XML fidelity audit', () => {
  it('finds discarded metadata including a complete unsupported formula', () => {
    expect(
      xmlFidelityDifferences(
        '<Flow><formulas><name>Score</name><expression>1</expression></formulas></Flow>',
        '<Flow/>',
      ),
    ).toEqual([{ path: '/Flow/formulas[1]', kind: 'missing' }]);
  });

  it('locates nested changed, added and missing data without emitting values', () => {
    expect(
      xmlFidelityDifferences(
        '<Flow><assignments><assignmentItems><operator>Add</operator><value> x </value><extra/></assignmentItems></assignments></Flow>',
        '<Flow><assignments><assignmentItems><operator>Assign</operator><value>x</value><other/></assignmentItems></assignments></Flow>',
      ),
    ).toEqual([
      { path: '/Flow/assignments[1]/assignmentItems[1]/operator[1]', kind: 'changed' },
      { path: '/Flow/assignments[1]/assignmentItems[1]/value[1]', kind: 'changed' },
      { path: '/Flow/assignments[1]/assignmentItems[1]/extra[1]', kind: 'missing' },
      { path: '/Flow/assignments[1]/assignmentItems[1]/other[1]', kind: 'added' },
    ]);
  });

  it('disregards indentation without sorting repeated siblings', () => {
    expect(
      xmlFidelityDifferences('<Flow>\n  <name>A</name>\n</Flow>', '<Flow><name>A</name></Flow>'),
    ).toEqual([]);
    expect(
      xmlFidelityDifferences(
        '<Flow><rules>A</rules><rules>B</rules></Flow>',
        '<Flow><rules>B</rules><rules>A</rules></Flow>',
      ),
    ).toEqual([
      { path: '/Flow/rules[1]', kind: 'changed' },
      { path: '/Flow/rules[2]', kind: 'changed' },
    ]);
  });

  it('reports attribute and root changes and rejects malformed XML', () => {
    expect(xmlFidelityDifferences('<Flow mode="old"/>', '<Other mode="new"/>')).toEqual([
      { path: '/Flow', kind: 'changed' },
      { path: '/Flow/@mode', kind: 'changed' },
    ]);
    expect(() => xmlFidelityDifferences('<Flow>', '<Flow/>')).toThrow();
  });
});
