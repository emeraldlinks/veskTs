import assert from 'node:assert/strict';
import { scanReactiveBindings } from '../src/language-plugin';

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

console.log('LSP reactive-binding AST scan: PASS');
