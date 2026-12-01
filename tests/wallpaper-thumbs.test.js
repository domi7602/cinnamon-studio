const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const { CACHE_DIR, thumbPathFor } = require('../src/main/wallpaperThumbs');

test('thumbnail cache keys are stable and invalidate on source changes', () => {
  const base = {
    path: '/home/dominik/Pictures/Urlaub 2026/Strand.jpg',
    mtimeMs: 1764500000000,
    size: 4200000,
  };

  const first = thumbPathFor(base);
  assert.equal(path.dirname(first), CACHE_DIR);
  assert.match(path.basename(first), /^[a-f0-9]{24}\.jpg$/);
  assert.equal(first, thumbPathFor({ ...base }));
  assert.notEqual(first, thumbPathFor({ ...base, mtimeMs: base.mtimeMs + 1 }));
  assert.notEqual(first, thumbPathFor({ ...base, size: base.size + 1 }));
});
