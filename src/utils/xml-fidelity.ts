import { parseXmlTree, XmlNode } from './xml-tree';

export interface XmlFidelityDifference {
  path: string;
  kind: 'missing' | 'added' | 'changed';
}

// Keep sibling occurrence order within each tag. Do not infer semantic equivalence
// from structural matches or normalize string values, which may contain whitespace.
function childrenByPath(node: XmlNode): Map<string, XmlNode> {
  const counts = new Map<string, number>();
  const indexed = new Map<string, XmlNode>();
  for (const child of node.children) {
    const count = (counts.get(child.name) || 0) + 1;
    counts.set(child.name, count);
    indexed.set(`${child.name}[${count}]`, child);
  }
  return indexed;
}

function nodeText(node: XmlNode): string {
  return node.children.length > 0 && node.text.trim() === '' ? '' : node.text;
}

function compareNodes(
  original: XmlNode,
  reconstructed: XmlNode,
  path: string,
  differences: XmlFidelityDifference[],
): void {
  if (original.name !== reconstructed.name || nodeText(original) !== nodeText(reconstructed)) {
    differences.push({ path, kind: 'changed' });
  }

  const attributeNames = new Set([
    ...Object.keys(original.attributes),
    ...Object.keys(reconstructed.attributes),
  ]);
  for (const name of attributeNames) {
    if (original.attributes[name] !== reconstructed.attributes[name]) {
      differences.push({ path: `${path}/@${name}`, kind: 'changed' });
    }
  }

  const before = childrenByPath(original);
  const after = childrenByPath(reconstructed);
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const oldNode = before.get(key);
    const newNode = after.get(key);
    const childPath = `${path}/${key}`;
    if (!oldNode) differences.push({ path: childPath, kind: 'added' });
    else if (!newNode) differences.push({ path: childPath, kind: 'missing' });
    else compareNodes(oldNode, newNode, childPath, differences);
  }
}

/** Structural discrepancies after XML → FlowIR → XML; not a semantic proof. */
export function xmlFidelityDifferences(
  originalXml: string,
  reconstructedXml: string,
): XmlFidelityDifference[] {
  const original = parseXmlTree(originalXml);
  const reconstructed = parseXmlTree(reconstructedXml);
  const differences: XmlFidelityDifference[] = [];
  compareNodes(original, reconstructed, `/${original.name}`, differences);
  return differences;
}
