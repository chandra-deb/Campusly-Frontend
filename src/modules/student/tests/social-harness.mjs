import { readFileSync, existsSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve, dirname } from 'node:path';
import ts from 'typescript';
import { parse, compileScript } from '@vue/compiler-sfc';
import * as Vue from 'vue';
import { renderToString } from '@vue/server-renderer';
const require = createRequire(import.meta.url);
const root = resolve(import.meta.dirname, '../../..');
export function harness(overrides = {}) {
    const cache = new Map(), hooks = {};
    function load(path, setupOnly = false) {
        let file = path.startsWith('@/') ? resolve(root, path.slice(2)) : resolve(root, path);
        if (!existsSync(file)) file += '.ts';
        if (statSync(file).isDirectory()) file = resolve(file, 'index.ts');
        const key = file + (setupOnly ? ':setup' : '');
        if (cache.has(key)) return cache.get(key);
        // Modules may read Vite env vars; keep them evaluable outside Vite,
        // matching the volunteer harness used by the rest of the suite.
        let source = readFileSync(file, 'utf8').replaceAll('import.meta.env', '({})');
        if (file.endsWith('.vue')) {
            const { descriptor } = parse(source, { filename: file });
            source = compileScript(descriptor, { id: file, inlineTemplate: !setupOnly, templateOptions: { compilerOptions: { isCustomElement: tag => ['view', 'text', 'scroll-view', 'image'].includes(tag) } } }).content;
        }
        const module = { exports: {} }; cache.set(key, module.exports);
        const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
        new Function('require', 'module', 'exports', js)(dep => {
            if (dep in overrides) return overrides[dep];
            if (dep === 'vue') return Vue;
            if (dep === '@dcloudio/uni-app') return new Proxy({}, { get: (_, key) => fn => (hooks[key] ??= []).push(fn) });
            if (dep.startsWith('@/')) return load(dep);
            if (dep.startsWith('.')) return load(resolve(dirname(file), dep));
            return require(dep);
        }, module, module.exports);
        cache.set(key, module.exports); return module.exports;
    }
    const render = (path, props) => {
        const app = Vue.createSSRApp({ render: () => Vue.h(load(path).default, props) });
        app.component('scroll-view', { setup: (_, { slots }) => () => Vue.h('scroll-view', null, slots.default?.()) });
        app.component('SessionRetryBanner', { setup: () => () => null });
        return renderToString(app);
    };
    const setup = (path, props = {}) => load(path, true).default.setup(Vue.reactive(props), { expose() {}, emit() {} });
    return { load, render, hooks, setup };
}
