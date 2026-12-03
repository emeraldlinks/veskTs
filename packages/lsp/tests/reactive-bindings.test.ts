import assert from 'node:assert/strict';
import { scanComponentUsages, scanReactiveBindings, VeskVirtualCode } from '../src/language-plugin';

const statementMode = `component Statement() {
  const &[count, rawCell] = track(0)
  let &[items, itemsCell] = track([1, 2, 3])
  const text = "const &[fake] = track(0)"
  <p>{count}{items.length}</p>
}`;

const expressionMode = `component Expression() {
  const &[count] = track(0)
  let &[items, itemsCell] = track([1, 2, 3])
  const text = "let &[fake] = track(0)"
  return <p>{count}{items.length}</p>
}`;

assert.deepEqual(scanReactiveBindings(statementMode), ['count', 'rawCell', 'items', 'itemsCell']);
assert.deepEqual(scanReactiveBindings(expressionMode), ['count', 'items', 'itemsCell']);
assert.deepEqual(scanReactiveBindings('component Empty() { <div /> }'), []);
const componentUsages = scanComponentUsages(`
  const example = '<Ghost fake="string" />'
  // <Commented fake="comment" />
  component Caller() { <Card title="real" value={1 + 2} /> }
`);
assert.equal(componentUsages.has('Ghost'), false);
assert.equal(componentUsages.has('Commented'), false);
assert.deepEqual([...componentUsages.get('Card')?.attrs ?? []], ['title', 'value']);
assert.equal(componentUsages.get('Card')?.count, 1);

const styleSource = `component Styled() {
  <style>.panel { color: red }</style>
  <div class="panel" />
}`;
const styleCode = new VeskVirtualCode('/workspace/Styled.vsk', {
  getText: (start, end) => styleSource.slice(start, end),
  getLength: () => styleSource.length,
  getChangeRange: () => undefined,
});
assert.equal(
  styleCode.embeddedCodes[0]?.mappings[0]?.sourceOffsets[0],
  styleSource.indexOf('.panel'),
  'embedded CSS maps from its actual first character',
);

console.log('LSP AST scans and CSS mapping checks: PASS');
