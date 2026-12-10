const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '../public');
const source = fs.readFileSync(path.join(root, 'js/theme.js'), 'utf8');

function setup(store, withToggle = true) {
    const dataset = {};
    const events = {};
    const label = {};
    const icon = { setAttribute(key, value) { this[key] = value; } };
    const button = {
        querySelector(selector) { return selector === 'use' ? icon : label; },
        setAttribute(key, value) { this[key] = value; },
        addEventListener(event, fn) { events[event] = fn; }
    };
    let dark = false;
    const document = {
        documentElement: { dataset },
        body: { classList: { toggle(key, value) { dark = value; } } },
        readyState: 'complete',
        querySelectorAll() { return withToggle ? [button] : []; }
    };
    vm.runInNewContext(source, {
        document, console,
        localStorage: { getItem: key => store.get(key), setItem: (key, value) => store.set(key, value) },
        window: { addEventListener(event, fn) { events[event] = fn; } }
    });
    return { dataset, events, button, label, icon, isDark: () => dark };
}

test('Global theme uses existing preference and toggles all local controls', () => {
    const store = new Map([['stockroom-theme', 'dark']]);
    const shell = setup(store);
    assert.equal(shell.dataset.theme, 'dark');
    assert.equal(shell.label.textContent, 'Light mode');
    assert.equal(shell.button['aria-pressed'], 'true');
    assert.match(shell.icon.href, /#sun$/);
    shell.events.click();
    assert.equal(store.get('stockroom-theme'), 'light');
    assert.equal(shell.isDark(), false);
    assert.equal(shell.label.textContent, 'Dark mode');
});

test('Embedded teammate pages and main shell respond to storage events', () => {
    const store = new Map();
    const shell = setup(store);
    const frame = setup(store, false);
    shell.events.click();
    frame.events.storage({ key: 'stockroom-theme' });
    assert.equal(frame.isDark(), true);
    store.set('stockroom-theme', 'light');
    shell.events.storage({ key: 'stockroom-theme' });
    assert.equal(shell.isDark(), false);
    assert.equal(shell.label.textContent, 'Dark mode');
});

test('All shell entry pages load shared theme resources', () => {
    for (const name of ['index.html', 'login.html', 'logout.html', 'views/host.html']) {
        const html = fs.readFileSync(path.join(root, name), 'utf8');
        assert.match(html, /\/js\/theme\.js/);
        assert.match(html, /\/css\/theme\.css/);
    }
});
