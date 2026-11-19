import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const H5_ASSETS = 'dist/build/h5/assets';

/** Recursively collect every compiled .js file in the H5 output. */
function h5JavaScriptFiles(dir) {
  const files = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      files.push(...h5JavaScriptFiles(full));
    } else if (entry.endsWith('.js')) {
      files.push(full);
    }
  }
  return files;
}

test('manifest declares the cams-tpns native plugin', () => {
  const raw = readFileSync('src/manifest.json', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const manifest = JSON.parse(raw);
  assert.ok(manifest['app-plus'].nativePlugins['cams-tpns']);
});

test('gitignore keeps TPNS secrets out of the repo', () => {
  assert.match(readFileSync('.gitignore', 'utf8'), /hbuilderx\/secrets\//);
});

test('App.vue initializes TPNS and registers the tap handler on launch', () => {
  const src = readFileSync('src/App.vue', 'utf8');
  assert.match(src, /initTpns\(\)/);
  assert.match(src, /setTpnsMessageHandler\(/);
});

test('H5 bundle contains no TPNS bridge code', () => {
  const jsFiles = h5JavaScriptFiles(H5_ASSETS);
  assert.ok(jsFiles.length > 0, 'H5 assets must contain compiled JavaScript');
  const bundle = jsFiles.map((file) => readFileSync(file, 'utf8')).join('\n');
  assert.doesNotMatch(bundle, /cams-tpns/);
  assert.doesNotMatch(bundle, /requireNativePlugin/);
});
