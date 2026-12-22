// The pocket calculator's parser: precedence, brackets, decimals, and bad input.
import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate } from '../js/pocket.js';

test('precedence and brackets', () => {
  assert.equal(evaluate('2+3*4'), 14);
  assert.equal(evaluate('(2+3)*4'), 20);
  assert.equal(evaluate('10-4-3'), 3);
  assert.equal(evaluate('8/2/2'), 2);
  assert.equal(evaluate('-3+5'), 2);
});

test('the display symbols and decimals', () => {
  assert.equal(evaluate('6×7'), 42);
  assert.equal(evaluate('9÷2'), 4.5);
  assert.equal(evaluate('0.1+0.2') > 0.3 - 1e-9, true);
});

test('bad input is refused, never run', () => {
  assert.throws(() => evaluate('1/0'));
  assert.throws(() => evaluate('alert(1)'));
  assert.throws(() => evaluate('(2+3'));
  assert.throws(() => evaluate(''));
});
