const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const source = fs.readFileSync(path.join(__dirname, "../public/js/modules/overview.js"), "utf8");

async function fixture(role, unavailable = false) {
    const calls = [];
    const requests = [];
    const buttons = [];
    const container = {
        innerHTML: "",
        querySelectorAll(selector) {
            assert.equal(selector, "[data-dashboard-route]");
            const pattern = /<button\b[^>]*data-dashboard-route="([^"]+)"[^>]*data-dashboard-subview="([^"]+)"[^>]*>([\s\S]*?)<\/button>/g;
            for (const [, route, subview, label] of this.innerHTML.matchAll(pattern)) {
                const button = { label, dataset: { dashboardRoute: route, dashboardSubview: subview }, addEventListener(event, fn) { if (event === "click") this.click = fn; } };
                buttons.push(button);
            }
            return buttons;
        }
    };
    const context = vm.createContext({
        Intl, Date,
        window: {
            appNavigate: (...args) => calls.push(args),
            isWorkspaceRouteAllowed: (route, subview) => {
                const permissions = {
                    "add-goods": ["Admin", "Manager"],
                    "stock-transactions": ["Admin"],
                    "analytic-reports": ["Admin"],
                    "user-list": ["Admin"],
                    "add-user": ["Admin"],
                    "add-supplier": ["Admin"],
                    "supplier-rating": ["Admin"]
                };
                const routes = {
                    overview: "overview", "view-goods": "goods", "add-goods": "goods", "edit-goods": "goods",
                    "warehouse-layout": "warehouse", "user-list": "users", "add-user": "users", "my-profile": "users",
                    "supplier-list": "suppliers", "add-supplier": "suppliers", "supplier-rating": "suppliers",
                    "stock-transactions": "transactions", "analytic-reports": "transactions", "feedback-list": "feedback"
                };
                return routes[subview] === route && (permissions[subview] || ["Admin", "Manager", "Staff"]).includes(role);
            }
        },
        getCachedUser: () => ({ role, username: "tester" }),
        escapeHtml: value => String(value ?? ""),
        api: { get: async url => {
            requests.push(url);
            if (unavailable && url === "/api/snapshot") throw new Error("offline");
            if (url === "/api/snapshot") return { goods: [{ id: "G008", name: "Oil", qty: 5, unit: "pcs" }] };
            return url === "/api/suppliers" ? { data: [] } : [];
        } }
    });
    vm.runInContext(source.replace(/^import .*;\r?$/gm, "").replace(/^export /gm, ""), context);
    await context.renderOverview(container);
    return { container, buttons, calls, requests };
}

for (const role of ["Admin", "Manager", "Staff"]) {
    test(`${role}: Goods Location goes directly to Warehouse Layout`, async () => {
        const f = await fixture(role);
        const matches = f.buttons.filter(button => button.label.startsWith("<span>Goods Location<small"));
        assert.equal(matches.length, 1);
        assert.doesNotMatch(f.container.innerHTML, /class="module-actions"/);
        assert.match(f.container.innerHTML, /<div class="overview-shortcuts">[\s\S]*?Goods Location<small/);
        assert.equal(f.buttons.filter(button => button.dataset.dashboardSubview === "warehouse-layout").length, 1);
        const addButtons = f.buttons.filter(button => button.dataset.dashboardSubview === "add-goods");
        assert.equal(addButtons.length, 1);
        assert.equal(addButtons[0].hidden, role === "Staff");
        const visibleSubviews = [...new Set(f.buttons.filter(button => !button.hidden).map(button => button.dataset.dashboardSubview))].sort();
        const expectedSubviews = {
            Admin: ["add-goods", "add-supplier", "stock-transactions", "user-list", "view-goods", "warehouse-layout"],
            Manager: ["add-goods", "feedback-list", "my-profile", "view-goods", "warehouse-layout"],
            Staff: ["feedback-list", "my-profile", "view-goods", "warehouse-layout"]
        }[role].sort();
        assert.deepEqual(visibleSubviews, expectedSubviews);
        if (role !== "Staff") {
            assert.match(addButtons[0].label, /^<span>Add goods<small/);
            addButtons[0].click();
            assert.deepEqual(f.calls.pop(), ["goods", "add-goods"]);
        }
        matches[0].click();
        assert.deepEqual(f.calls, [["warehouse", "warehouse-layout"]]);
        assert.doesNotMatch(f.container.innerHTML, /overview-goods-query|overview-location-results|data-locate-goods|overview-locator/);
        assert.match(f.container.innerHTML, /Stock needing attention/);
        assert.equal(f.requests.length, 2 + Number(role === "Admin"));
    });
}

test("Shortcut remains usable when inventory summary is unavailable", async () => {
    const f = await fixture("Staff", true);
    f.buttons.find(button => button.label.startsWith("<span>Goods Location<small")).click();
    assert.deepEqual(f.calls, [["warehouse", "warehouse-layout"]]);
});
