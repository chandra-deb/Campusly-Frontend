import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { createRequire } from 'node:module';
import ts from 'typescript';
import { parse, compileScript, compileTemplate } from '@vue/compiler-sfc';
import * as Vue from 'vue';
import { renderToString } from '@vue/server-renderer';

const require = createRequire(import.meta.url);
const root = resolve(import.meta.dirname, '../../../..');
export class ApiError extends Error {
    constructor(message, statusCode, data) { super(message); this.statusCode = statusCode; this.data = data; }
}
export const deferred = () => {
    let resolve, reject;
    const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
    return { promise, resolve, reject };
};
export async function flush() {
    for (let i = 0; i < 30; i++) await Promise.resolve();
    await Vue.nextTick();
}

// Execute the actual SFC setup with real Vue refs/watchers and controlled I/O.
// Timers are local to each evaluated module, never patched on the Node global.
export function pageHarness(path, overrides = {}, initialProps = {}) {
    const hooks = {}, timers = new Map(), cache = new Map();
    let timerId = 0;
    const addTimer = (fn, ms) => { timers.set(++timerId, { fn, ms }); return timerId; };
    const vue = { ...Vue, onMounted: fn => (hooks.mount ??= []).push(fn), onUnmounted: fn => (hooks.unmount ??= []).push(fn) };
    const uni = { navigateTo() {}, navigateBack() {}, showToast() {}, stopPullDownRefresh() {}, showModal() {}, ...overrides.uni };
    function evaluate(source, file) {
        const module = { exports: {} };
        const js = ts.transpileModule(source.replaceAll('import.meta.env', '({})'), {
            compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
        }).outputText;
        new Function('require', 'module', 'exports', 'uni', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', js)(
            dep => {
                if (dep in overrides) return overrides[dep];
                if (dep === '@/app/data/api/http.client') return { ApiError };
                if (dep === 'vue') return vue;
                if (dep === '@dcloudio/uni-app') return new Proxy({}, { get: (_, key) => fn => (hooks[key] ??= []).push(fn) });
                if (dep.startsWith('@/')) return load(resolve(root, 'src', dep.slice(2)));
                if (dep.startsWith('.')) return load(resolve(dirname(file), dep));
                return require(dep);
            }, module, module.exports, uni, addTimer, id => timers.delete(id), addTimer, id => timers.delete(id),
        );
        return module.exports;
    }
    function load(file) {
        if (!existsSync(file)) file += '.ts';
        if (!cache.has(file)) cache.set(file, evaluate(readFileSync(file, 'utf8'), file));
        return cache.get(file);
    }
    const file = resolve(root, path);
    const { descriptor } = parse(readFileSync(file, 'utf8'), { filename: file });
    const component = evaluate(compileScript(descriptor, { id: file }).content, file).default;
    const state = component.setup(Vue.reactive(initialProps), { expose() {}, emit() {} });
    const template = compileTemplate({ source: descriptor.template.content, filename: file, id: file,
        compilerOptions: { isCustomElement: tag => ['view', 'text', 'scroll-view', 'image', 'input', 'button'].includes(tag) } });
    if (template.errors.length) throw template.errors[0];
    const render = evaluate(template.code, file).render;
    return { state, hooks, timers, uni, load, async fire(name, arg) { for (const fn of hooks[name] ?? []) await fn(arg); await flush(); },
        async html(extraComponents = {}) {
            const ctx = Vue.proxyRefs(state);
            const app = Vue.createSSRApp({ render: () => render(ctx, []) });
            app.config.warnHandler = () => {};
            for (const [name, component] of Object.entries(extraComponents)) app.component(name, component);
            app.component('up-button', { setup: (_, { slots }) => () => Vue.h('button', slots.default?.()) });
            app.component('up-icon', {
                props: ['name', 'size', 'color'],
                setup: props => () => Vue.h('span', { class: 'up-icon', 'data-name': props.name }),
            });
            app.component('up-popup', {
                props: ['show', 'zIndex'],
                setup: (props, { slots }) => () => (props.show ? Vue.h('div', { class: 'stub-popup', 'data-z-index': props.zIndex }, slots.default?.()) : null),
            });
            app.component('up-loading-icon', { setup: () => () => Vue.h('span', { class: 'stub-loading' }) });
            app.component('up-input', {
                props: ['modelValue'],
                setup: props => () => Vue.h('input', { value: props.modelValue ?? '' }),
            });
            app.component('SessionRetryBanner', { setup: () => () => null });
            return renderToString(app);
        } };
}
