const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = file => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const source = read("public/js/router.js").replace(/^import .*;\r?$/gm, "").replace(/^export /gm, "");

function fixture() {
    const html = read("public/index.html");
    const subviews = [...html.matchAll(/class="nav-subitem[^\"]*"[^>]*data-sub="([^\"]+)"/g)]
        .map(([, sub]) => ({ dataset: { sub }, hidden: false }));
    const groups = [...html.matchAll(/<div class="nav-group" data-route="([^\"]+)">([\s\S]*?)<\/div>\s*<\/div>/g)]
        .map(([, route, contents]) => {
            const groupItems = [...contents.matchAll(/data-sub="([^\"]+)"/g)]
                .map(([, sub]) => subviews.find(item => item.dataset.sub === sub));
            return {
                dataset: { route },
                hidden: false,
                querySelectorAll: () => groupItems
            };
        });
    const elements = new Map();
    const listeners = new Map();
    const window = {
        location: { hash: "", origin: "http://localhost:3000", replace() {} },
        history: { replaceState() {} },
        addEventListener(name, handler) { listeners.set(name, handler); }
    };
    const document = {
        querySelectorAll(selector) {
            if (selector === "#sidebar-nav .nav-subitem[data-sub]") return subviews;
            if (selector === "#sidebar-nav .nav-group") return groups;
            return [];
        },
        getElementById(id) {
            if (!elements.has(id)) elements.set(id, { addEventListener() {}, textContent: "" });
            return elements.get(id);
        }
    };
    const context = vm.createContext({
        window,
        document,
        closeModal() {}, getSessionUser: () => new Promise(() => {}), logout() {},
        renderTeammateModule() {}, renderOverview() {}, renderUserSubView() {}, renderSupplierSubView() {}, showToast() {}
    });
    vm.runInContext(source, context);
    return { context, groups, subviews, listeners, elements };
}

test("Sidebar entries and parent groups follow each subview's router role list", () => {
    const { context, groups, subviews } = fixture();
    const allowedMenus = {
        Admin: new Set(["overview", "view-goods", "add-goods", "edit-goods", "warehouse-layout", "user-list", "add-user", "my-profile", "supplier-list", "add-supplier", "supplier-rating", "stock-transactions", "analytic-reports", "feedback-list"]),
        Manager: new Set(["overview", "view-goods", "add-goods", "edit-goods", "warehouse-layout", "my-profile", "supplier-list", "feedback-list"]),
        Staff: new Set(["overview", "view-goods", "edit-goods", "warehouse-layout", "my-profile", "supplier-list", "feedback-list"])
    };

    for (const [role, allowed] of Object.entries(allowedMenus)) {
        vm.runInContext(`applyNavPermissions({ role: ${JSON.stringify(role)} })`, context);
        for (const item of subviews) {
            assert.equal(item.hidden, !allowed.has(item.dataset.sub), `${role}: ${item.dataset.sub}`);
        }
        for (const group of groups) {
            const hasVisibleItem = group.querySelectorAll().some(item => !item.hidden);
            assert.equal(group.hidden, !hasVisibleItem, `${role}: ${group.dataset.route}`);
        }
        const visibleGroups = groups.filter(group => !group.hidden).map(group => group.dataset.route);
        assert.deepEqual(visibleGroups, role === "Admin"
            ? ["goods", "warehouse", "users", "suppliers", "transactions", "feedback"]
            : ["goods", "warehouse", "users", "suppliers", "feedback"]);
    }
});

test("Shell HTML has no second role policy and hidden items are actually removed from layout", () => {
    assert.doesNotMatch(read("public/index.html"), /data-(?:admin|manager)-only/);
    assert.match(read("public/css/app.css"), /\[hidden\]\s*\{\s*display:\s*none\s*!important\s*;?\s*\}/);
});

test("A session-user change immediately refreshes navigation permissions and account text", () => {
    const { subviews, listeners, elements } = fixture();
    const changeUser = listeners.get("ims-session-user-change");

    changeUser({ detail: { user: { username: "staff01", role: "Staff" } } });
    const addGoods = subviews.find(item => item.dataset.sub === "add-goods");
    assert.equal(addGoods.hidden, true);
    assert.equal(elements.get("current-user-info").textContent, "staff01");

    changeUser({ detail: { user: { username: "manager01", role: "Manager" } } });
    assert.equal(addGoods.hidden, false);
    assert.equal(elements.get("current-user-role").textContent, "Manager");
});

test("setSessionUser dispatches the event that refreshes router permissions", () => {
    const events = [];
    class TestCustomEvent {
        constructor(type, options) { this.type = type; this.detail = options.detail; }
    }
    const context = vm.createContext({
        window: { dispatchEvent: event => events.push(event) },
        CustomEvent: TestCustomEvent
    });
    const utils = read("public/js/utils.js").replace(/^export /gm, "");
    vm.runInContext(utils, context);
    vm.runInContext('setSessionUser({ username: "manager01", role: "Manager" })', context);
    assert.equal(events.length, 1);
    assert.equal(events[0].type, "ims-session-user-change");
    assert.deepEqual({ ...events[0].detail.user }, { username: "manager01", role: "Manager" });
});
