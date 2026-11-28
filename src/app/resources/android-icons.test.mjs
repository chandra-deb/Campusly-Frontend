import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../../..');

function loadManifest() {
  // manifest.json uses /* ... */ comments, which JSON.parse cannot read.
  const raw = readFileSync(resolve(root, 'src/manifest.json'), 'utf8');
  return JSON.parse(raw.replace(/\/\*[\s\S]*?\*\//g, ''));
}

function pngSize(file) {
  const bytes = readFileSync(file);
  assert.equal(bytes.subarray(1, 4).toString(), 'PNG', `${file} is not a PNG`);
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

const EXPECTED_SIZES = {
  ldpi: 48,
  mdpi: 48,
  hdpi: 72,
  xhdpi: 96,
  xxhdpi: 144,
  xxxhdpi: 192,
};

test('every Android icon density is configured and points at a real PNG of the right size', () => {
  const icons = loadManifest()['app-plus']?.distribute?.icons?.android ?? {};
  for (const [density, size] of Object.entries(EXPECTED_SIZES)) {
    const relativePath = icons[density];
    assert.ok(relativePath, `${density} icon path is missing from manifest.json`);
    const file = resolve(root, relativePath);
    assert.ok(existsSync(file), `${density} icon file does not exist: ${relativePath}`);
    assert.deepEqual(pngSize(file), { width: size, height: size }, `${density} icon has the wrong dimensions`);
  }
});

test('the largest Android icon is the Campusly icon already used by the PWA', () => {
  const icons = loadManifest()['app-plus']?.distribute?.icons?.android ?? {};
  assert.ok(icons.xxxhdpi, 'xxxhdpi icon path is missing from manifest.json');
  const configured = resolve(root, icons.xxxhdpi);
  const existing = resolve(root, 'src/static/icon-192.png');
  assert.deepEqual(readFileSync(configured), readFileSync(existing));
});
