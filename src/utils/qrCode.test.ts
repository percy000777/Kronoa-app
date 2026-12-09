import assert from 'node:assert/strict';
import test from 'node:test';
import {generateQrMatrix} from './qrCode';

test('generateQrMatrix builds valid QR dimensions and finder patterns offline', () => {
  const shortRes = generateQrMatrix('https://kronos.pe');
  assert.equal(shortRes.size, 21);
  assert.equal(shortRes.modules.length, shortRes.size);
  assert.equal(shortRes.modules[0].length, shortRes.size);

  const longRes = generateQrMatrix('https://kronos-flotas.onrender.com/?app=kronos');
  assert.ok(longRes.version >= 3 && longRes.version <= 8);
  assert.equal(longRes.size, 17 + longRes.version * 4);

  // Top-left finder pattern 7x7 corners must be dark
  const m = longRes.modules;
  for (const [r, c] of [
    [0, 0],
    [0, 6],
    [6, 0],
    [6, 6],
    [3, 3],
  ]) {
    assert.equal(m[r][c], true, `Expected dark module at (${r},${c})`);
  }
  // White ring inside top-left finder
  assert.equal(m[1][1], false);
  assert.equal(m[5][5], false);

  // Top-right finder pattern dark corners
  const n = longRes.size;
  assert.equal(m[0][n - 7], true);
  assert.equal(m[0][n - 1], true);
  assert.equal(m[6][n - 7], true);
  assert.equal(m[3][n - 4], true);

  // Bottom-left finder pattern dark corners
  assert.equal(m[n - 7][0], true);
  assert.equal(m[n - 1][0], true);
  assert.equal(m[n - 7][6], true);
  assert.equal(m[n - 4][3], true);
});
