import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { APP_ROUTES, isProtectedRoute } from './app-routes.ts';

test('all student writing routes require login, including deep links', () => {
    const routes = Object.values(APP_ROUTES).filter((path) => path.startsWith('modules/writing'));
    assert.equal(routes.length, 9);
    assert.equal(routes.some(route => route.startsWith('modules/writing-admin')), false);
    for (const route of routes) {
        assert.equal(isProtectedRoute(route), true, route);
        assert.equal(isProtectedRoute(`/${route}?id=42`), true, route);
    }
});

test('each protected writing page is registered once and has an implementation', () => {
    const root = new URL('../../', import.meta.url);
    const pages = JSON.parse(readFileSync(new URL('pages.json', root), 'utf8')).pages;
    for (const route of Object.values(APP_ROUTES).filter((path) => path.startsWith('modules/writing'))) {
        assert.equal(pages.filter((page) => page.path === route).length, 1, route);
        assert.equal(existsSync(new URL(`${route}.vue`, root)), true, route);
    }
});
