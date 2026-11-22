import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { parse, compileScript } from '@vue/compiler-sfc';
import { createSSRApp, h } from 'vue';
import { renderToString } from '@vue/server-renderer';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const filename = 'discussion-message.vue';
const source = readFileSync(new URL(`./${filename}`, import.meta.url), 'utf8');
const { descriptor } = parse(source, { filename });
const script = compileScript(descriptor, {
  id: 'discussion-message',
  inlineTemplate: true,
  templateOptions: { compilerOptions: { isCustomElement: tag => tag === 'view' || tag === 'text' } },
});
const compiled = ts.transpileModule(script.content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const module = { exports: {} };
new Function('require', 'module', 'exports', compiled)((name) => {
  if (name === 'vue') return require('vue');
  throw new Error(`Unexpected dependency: ${name}`);
}, module, module.exports);
const Component = module.exports.default;

const message = (overrides = {}) => ({
  id: '8b1f4e5a-2b7d-4a90-9f31-0d6e5b7c1a22',
  roomId: '8b1f4e5a-2b7d-4a90-9f31-0d6e5b7c1a22',
  senderId: 2,
  senderName: null,
  presidentPost: false,
  clientMessageId: '3f1c6f0e-9a44-4d6a-8a15-2bb1a4f1f000',
  sequence: 3,
  kind: 'text',
  body: 'Hello',
  visibility: 'public',
  replyToMessageId: null,
  createdAt: '2026-11-21T02:01:43+00:00',
  ...overrides,
});

const render = props => renderToString(createSSRApp({ render: () => h(Component, props) }));

test('discussion message shows the sender name instead of Member #id', async () => {
  const html = await render({ message: message({ senderName: 'Alice Student' }), mine: false });
  assert.ok(html.includes('Alice Student'));
  assert.ok(!html.includes('Member #2'));
});

test('discussion message falls back to Member #id when the sender name is unavailable', async () => {
  const html = await render({ message: message(), mine: false });
  assert.ok(html.includes('Member #2'));
});

test('discussion message keeps You and President ahead of the sender name', async () => {
  const mine = await render({ message: message({ senderName: 'Alice Student' }), mine: true });
  assert.ok(mine.includes('You'));
  assert.ok(!mine.includes('Alice Student'));

  const president = await render({ message: message({ senderName: 'Alice Student', presidentPost: true }), mine: false });
  assert.ok(president.includes('President'));
  assert.ok(!president.includes('Alice Student'));
});
