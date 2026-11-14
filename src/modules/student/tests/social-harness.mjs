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
    function load(path) {
        let file = path.startsWith('@/') ? resolve(root, path.slice(2)) : resolve(root, path);
        if (!existsSync(file)) file += '.ts';
        if (statSync(file).isDirectory()) file = resolve(file, 'index.ts');
        if (cache.has(file)) return cache.get(file);
        let source = readFileSync(file, 'utf8');
        if (file.endsWith('.vue')) {
            const { descriptor } = parse(source, { filename: file });
            source = compileScript(descriptor, { id: file, inlineTemplate: true, templateOptions: { compilerOptions: { isCustomElement: tag => ['view', 'text', 'scroll-view', 'image'].includes(tag) } } }).content;
        }
        const module = { exports: {} }; cache.set(file, module.exports);
        const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
        new Function('require', 'module', 'exports', js)(dep => {
            if (dep in overrides) return overrides[dep];
            if (dep === 'vue') return Vue;
            if (dep === '@dcloudio/uni-app') return new Proxy({}, { get: (_, key) => fn => (hooks[key] ??= []).push(fn) });
            if (dep.startsWith('@/')) return load(dep);
            if (dep.startsWith('.')) return load(resolve(dirname(file), dep));
            return require(dep);
        }, module, module.exports);
        cache.set(file, module.exports); return module.exports;
    }
    const render = (path, props) => renderToString(Vue.createSSRApp({ render: () => Vue.h(load(path).default, props) }));
    return { load, render, hooks };
}
