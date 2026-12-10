const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const script = file => read(file).replace(/^import .*;\r?$/gm, '').replace(/^export /gm, '');

test('Database configuration accepts DB_NAME without changing the pool limit', () => {
  for (const database of ['ims_db', 'ims_integration', 'ims_review']) {
    let options;
    vm.runInNewContext(read('server/config/db.js'), {
      process: { env: { DB_NAME: database } }, module: { exports: {} },
      require() { return { createPool(config) { options = config; return {}; } }; }
    });
    assert.equal(options.database, database);
    assert.equal(options.connectionLimit, 10);
  }
});

function usersFixture() {
  const row = { UserID: 'U001', Username: 'admin01', Role: 'Admin', Status: 'Active', transactionCount: 0 };
  const writes = [];
  const pool = {
    async execute(sql, values) {
      if (sql.startsWith('SELECT u.UserID')) return [[{ ...row }]];
      if (sql.startsWith('SELECT UserID FROM Users WHERE LOWER')) return [[]];
      if (sql.startsWith('UPDATE Users SET')) {
        writes.push({ sql, values });
        const fields = sql.match(/SET (.+) WHERE/)[1].split(', ');
        fields.forEach((field, i) => { row[field.split(' = ')[0]] = values[i]; });
        return [{ affectedRows: 1 }];
      }
      throw new Error('Unexpected SQL: ' + sql);
    }
  };
  const controller = {};
  vm.runInNewContext(read('server/controllers/users.controller.js'), {
    exports: controller, Buffer,
    require(name) {
      if (name === '../config/db') return pool;
      if (name === 'bcryptjs') return { hash: async value => 'hashed:' + value };
      throw new Error(name);
    }
  });
  async function call(method, body, actor = { id: 'U001', role: 'Admin' }) {
    const req = { params: { id: 'U001' }, body, session: { user: { ...actor } } };
    const res = { code: 200, status(code) { this.code = code; return this; }, json(data) { this.data = data; return this; } };
    await controller[method](req, res, error => { throw error; });
    return { req, res };
  }
  return { row, writes, call };
}

test('Admin can rename their own profile and the session receives the new username', async () => {
  const f = usersFixture();
  const { req, res } = await f.call('updateUser', { username: 'Updated Admin' });
  assert.equal(res.code, 200);
  assert.equal(req.session.user.username, 'Updated Admin');
  assert.equal(res.data.data.role, 'Admin');
  assert.equal(res.data.data.status, 'Active');
  assert.doesNotMatch(f.writes[0].sql, /Role =|Status =/);
});

test('Admin password updates are hashed; invalid password lengths never write', async () => {
  const f = usersFixture();
  assert.equal((await f.call('updateUser', { password: 'NewPassword123' })).res.code, 200);
  assert.equal(f.row.PasswordHash, 'hashed:NewPassword123');
  for (const password of ['short', 'x'.repeat(73), '界'.repeat(25)]) {
    const invalid = usersFixture();
    assert.equal((await invalid.call('updateUser', { password })).res.code, 400);
    assert.equal(invalid.writes.length, 0);
  }
});

test('Admin access fields, promotion, deletion and additional Admin creation remain blocked', async () => {
  for (const body of [{ role: 'Staff' }, { Role: 'Manager' }, { status: 'Inactive' }, { Status: 'Active' }, { userId: 'U002' }]) {
    const f = usersFixture();
    assert.equal((await f.call('updateUser', body)).res.code, 400);
    assert.equal(f.writes.length, 0);
  }
  const f = usersFixture();
  assert.equal((await f.call('deactivateUser', {})).res.code, 403);
  assert.equal((await f.call('createUser', { username: 'extra', password: 'Password123', role: 'Admin', status: 'Active' })).res.code, 400);
  f.row.Role = 'Staff';
  assert.equal((await f.call('updateUser', { role: 'Admin' })).res.code, 400);
  assert.equal(f.writes.length, 0);
});

test('Staff and Manager cannot modify the protected Admin profile', async () => {
  for (const role of ['Staff', 'Manager']) {
    const f = usersFixture();
    assert.equal((await f.call('updateUser', { username: 'Hijacked' }, { id: 'U002', role })).res.code, 403);
    assert.equal(f.writes.length, 0);
  }
});

test('Admin self-edit sends only profile fields and returns to My Profile', async () => {
  const user = { id: 'U001', username: 'admin01', role: 'Admin', status: 'Active' };
  const elements = new Map();
  let submit, payload, cached, profileRenders = 0;
  const form = { reportValidity: () => true, querySelector: () => ({}), addEventListener(_event, fn) { submit = fn; } };
  const context = vm.createContext({
    window: {}, TextEncoder,
    document: { getElementById(id) {
      if (!elements.has(id)) elements.set(id, { addEventListener() {} });
      return elements.get(id);
    } },
    FormData: class { get(key) { return { username: 'New Admin', password: 'NewPassword123' }[key] ?? null; } },
    getCachedUser: () => user, escapeHtml: String, setInlineError() {}, showToast() {},
    setSessionUser(value) { cached = value; },
    api: { get: async () => ({ data: user }), put: async (_url, body) => { payload = body; return { data: { ...user, username: body.username } }; } }
  });
  vm.runInContext(script('public/js/modules/users.js'), context);
  context.renderUserProfile = () => { profileRenders++; };
  context.renderUsers = () => { throw new Error('Self-edit must return to My Profile'); };
  const container = { innerHTML: '', querySelector: () => form };
  await context.renderEditUser(container, 'U001');
  await submit({ preventDefault() {}, currentTarget: form });
  assert.deepEqual(JSON.parse(JSON.stringify(payload)), { username: 'New Admin', password: 'NewPassword123' });
  assert.equal(cached.username, 'New Admin');
  assert.equal(elements.get('current-user-info').textContent, 'New Admin');
  assert.equal(profileRenders, 1);
  assert.equal(context.passwordError('界'.repeat(24)), '');
  assert.match(context.passwordError('界'.repeat(25)), /72 UTF-8 bytes/);
});

test('Host session setter uses module scope and preserves the Transactions Admin guard', () => {
  for (const moduleName of ['feedback', 'transactions']) {
    const context = vm.createContext({ window: { location: { search: '?module=' + moduleName } }, URLSearchParams });
    vm.runInContext(script('public/views/host.js').split('start().catch(')[0], context);
    const admin = { role: 'Admin', username: 'admin01' };
    context.window.setSessionUser(admin);
    assert.equal(context.window.currentUser, admin);
    const staff = { role: 'Staff', username: 'staff01' };
    if (moduleName === 'transactions') assert.throws(() => context.window.setSessionUser(staff), /Administrator/);
    else { context.window.setSessionUser(staff); assert.equal(context.window.currentUser, staff); }
  }
});

test('Goods message reaches the Warehouse iframe URL; invalid IDs and foreign frames are ignored', () => {
  const events = {};
  const frame = { contentWindow: {}, addEventListener() {} };
  const container = { innerHTML: '', querySelector: () => frame };
  const node = { dataset: {}, addEventListener() {} };
  const window = { location: { origin: 'http://localhost:3000', hash: '' }, history: { replaceState() {} }, addEventListener(name, fn) { events[name] = fn; } };
  const context = vm.createContext({
    window, URLSearchParams,
    document: { getElementById: id => id === 'view-container' ? container : node, querySelector: s => s === '.main' ? node : frame, querySelectorAll: () => [] },
    renderOverview() {}, renderUserSubView() {}, renderSupplierSubView() {}
  });
  vm.runInContext(script('public/js/utils.js'), context);
  context.getSessionUser = () => new Promise(() => {});
  vm.runInContext(script('public/js/router.js'), context);
  vm.runInContext('sessionUser = { role: "Staff" };', context);
  const message = { origin: window.location.origin, source: frame.contentWindow, data: { type: 'ims-module-navigation', route: 'warehouse', locateGoodsId: 'G007' } };
  events.message(message);
  assert.match(container.innerHTML, /\/stockroom\/\?embed=warehouse&amp;locate=G007/);
  container.innerHTML = '';
  events.message({ ...message, source: {} });
  events.message({ ...message, origin: 'https://example.invalid' });
  events.message({ ...message, data: { ...message.data, locateGoodsId: '<invalid>' } });
  assert.equal(container.innerHTML, '');
});

function locatorFixture(remote = false) {
  const nodes = new Map();
  const rackNode = { dataset: { id: 'R01' }, classes: new Set(), classList: { toggle(key, value) { if (value) rackNode.classes.add(key); else rackNode.classes.delete(key); } }, setAttribute() {}, scrollIntoView() {}, focus() { this.focused = true; } };
  const allocation = { goodsId: 'G007', rackId: remote ? 'R02' : 'R01', level: 1, qty: 5, warehouseId: remote ? 2 : 1 };
  const context = vm.createContext({
    StockroomClassification: { TYPES: [] },
    currentPage: 'planning', layoutEditing: false, selectedWarehouseId: 1,
    goodsList: [{ id: 'G007', name: 'Laptop', qty: 5, unit: 'Unit' }],
    warehouseLayout: { warehouseId: 1, zones: [{ id: 'Z1' }], racks: [{ id: 'R01', zoneId: 'Z1', locationType: 'Rack' }] },
    warehouses: [{ id: 1, name: 'Main' }, { id: 2, name: 'Second' }],
    allocationsFor: () => [allocation], unitText: () => 'Unit', unassignedQuantity: () => 0, getZone: () => 'Zone A',
    closeDrawer() {}, closeRackAssignment() {},
    get(id) {
      if (!nodes.has(id)) nodes.set(id, { value: '', hidden: false, scrollIntoView() {}, replaceChildren() {}, appendChild() {}, querySelectorAll: () => [rackNode] });
      return nodes.get(id);
    },
    document: { createElement: () => ({ dataset: {}, setAttribute() {} }) }
  });
  vm.runInContext(read('public/stockroom/modules/warehouse/warehouse.js'), context);
  context.setRibbonTab = () => {};
  context.refreshMapGoodsChoices = () => {};
  context.refreshRack = () => context.updateMapLocator();
  let destination;
  context.switchWarehouse = (...args) => { destination = args; };
  return { context, rackNode, nodes, destination: () => destination };
}

test('Warehouse locator selects, highlights and focuses the matching rack', () => {
  const f = locatorFixture();
  f.context.locateGoodsOnMap('G007');
  assert.equal(vm.runInContext('activeRack', f.context), 'R01');
  assert.equal(f.rackNode.classes.has('located-rack'), true);
  assert.equal(f.rackNode.focused, true);
  assert.equal(f.nodes.get('mapGoodsSelect').value, 'G007');
});

test('Warehouse locator switches to the owning warehouse and carries the goods ID', () => {
  const f = locatorFixture(true);
  f.context.locateGoodsOnMap('G007');
  assert.deepEqual(f.destination(), [2, 'G007']);
});
