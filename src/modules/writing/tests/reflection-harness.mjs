import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { parse, compileScript } from '@vue/compiler-sfc';
import ts from 'typescript';
import * as Vue from 'vue';
const require = createRequire(import.meta.url);

export function harness(api = {}) {
    const hooks = { show: [], hide: [], mounted: [], unmounted: [], load: [] };
    const cache = new Map();
    const utils = {};
    const routes = { APP_ROUTES: new Proxy({}, { get: (_, key) => String(key) }), toPageUrl: route => '/' + route };
    const vue = { ...Vue, onMounted: fn => hooks.mounted.push(fn), onUnmounted: fn => hooks.unmounted.push(fn) };
    const uni = { onShow: fn => hooks.show.push(fn), onHide: fn => hooks.hide.push(fn), onLoad: fn => hooks.load.push(fn) };
    function evaluate(source, name) {
        const output = ts.transpileModule(source, {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}}).outputText;
        const module = {exports: {}};
        new Function('require', 'module', 'exports', output)(dependency => {
            if (dependency === 'vue') return vue;
            if (dependency === '@dcloudio/uni-app') return uni;
            if (dependency === '@/app/data/api/writing') return api;
            if (dependency === '@/modules/writing/utils') return utils;
            if (dependency === '@/app/store/auth.store') return {useAuthStore: () => ({user: Vue.ref({user_type: 'STUDENT'})})};
            if (dependency === '@/app/routes/app-routes') return routes;
            if (dependency === '../utils' || dependency.endsWith('/utils/memory')) return utils;
            if (dependency.endsWith('/utils/controls')) return load('../utils/controls.ts');
            if (dependency.startsWith('../composables/')) return load(dependency + '.ts');
            if (dependency.startsWith('./use-')) return load('../composables/' + dependency.slice(2) + '.ts');
            if (dependency.endsWith('.vue')) return {default: {}};
            return require(dependency);
        }, module, module.exports);
        return module.exports;
    }
    function load(relative) {
        if (cache.has(relative)) return cache.get(relative);
        const url = new URL(relative, import.meta.url);
        let source = readFileSync(url, 'utf8');
        if (relative.endsWith('.vue')) {
            const {descriptor} = parse(source, {filename: url.pathname});
            source = compileScript(descriptor, {id: relative}).content;
        }
        const module = evaluate(source, relative); cache.set(relative, module); return module;
    }
    for (const name of ['memory', 'pagination', 'text', 'time']) Object.assign(utils, load(`../utils/${name}.ts`));
    const emitted = [];
    function component(path, props = {}) {
        return load(path).default.setup(Vue.reactive(props), {expose() {}, emit: (...args) => emitted.push(args)});
    }
    return {hooks, utils, load, component, emitted};
}
export const deferred = () => { let resolve, reject; const promise = new Promise((a,b) => {resolve=a;reject=b;}); return {promise,resolve,reject}; };
export const settle = async () => { for (let i=0;i<12;i++) await Promise.resolve(); };
export const page = (items = [], next_cursor = null) => ({items, next_cursor, has_more: next_cursor !== null});
