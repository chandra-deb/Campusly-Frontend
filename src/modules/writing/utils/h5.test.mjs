import test from 'node:test';
import assert from 'node:assert/strict';
import { h5Element } from './h5.ts';
test('H5 measurement resolves uni component instances to elements and rejects non-elements', () => {
    const element = { nodeType: 1, scrollHeight: 200, clientHeight: 100 };
    assert.equal(h5Element({ $el: element }), element);
    assert.equal(h5Element(element), element);
    assert.equal(h5Element({}), null); assert.equal(h5Element(null), null);
});
