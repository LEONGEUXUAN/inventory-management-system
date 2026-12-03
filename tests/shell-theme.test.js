const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = p => fs.readFileSync(path.join(__dirname, '../public', p), 'utf8');
function shell(saved, hasButton=true) {
  const store = new Map([['stockroom-theme',saved]]);
  const root = {dataset:{}};
  const events = {}, domEvents = {}, label = {}, icon = {setAttribute(k,v){this[k]=v;}};
  const button = {querySelector(q){return q==='span'?label:icon;},setAttribute(k,v){this[k]=v;},addEventListener(k,v){this[k]=v;}};
  let ready = false;
  vm.runInNewContext(read('js/core/theme.js'), {
    console, document:{documentElement:root,getElementById(){return ready&&hasButton?button:null;},addEventListener(k,v){domEvents[k]=v;}},
    window:{addEventListener(k,v){events[k]=v;}},
    localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)}
  });
  ready=true; domEvents.DOMContentLoaded();
  return {store,root,events,button,label,icon};
}
test('Shell restores saved theme and toggles the shared Stockroom preference',()=>{
  const s=shell('dark');
  assert.equal(s.root.dataset.theme,'dark'); assert.equal(s.label.textContent,'Light mode'); assert.match(s.icon.href,/#sun$/);
  s.button.click(); assert.equal(s.root.dataset.theme,'light'); assert.equal(s.store.get('stockroom-theme'),'light'); assert.match(s.icon.href,/#moon$/);
  s.button.click(); assert.equal(s.store.get('stockroom-theme'),'dark'); assert.equal(s.button['aria-pressed'],'true');
});
test('Theme changes in a same-origin embedded page update the outer shell',()=>{
  const s=shell('light'); s.store.set('stockroom-theme','dark'); s.events.storage({key:'stockroom-theme',newValue:'dark'});
  assert.equal(s.root.dataset.theme,'dark'); assert.equal(s.label.textContent,'Light mode');
  s.store.clear(); s.events.storage({key:null,newValue:null}); assert.equal(s.root.dataset.theme,'light');
});
test('Login applies saved preference without a toggle',()=>{
  assert.equal(shell('dark',false).root.dataset.theme,'dark'); assert.match(read('login.html'),/js\/core\/theme\.js/);
});
test('Shell sidebar and iframe background use theme variables',()=>{
  assert.match(read('index.html'),/id="shell-theme-toggle"/);
  assert.match(read('css/base.css'),/\.sidebar\s*\{\s*background: var\(--sidebar-bg\)/);
  assert.match(read('css/variables.css'),/:root\[data-theme="dark"\][\s\S]*--sidebar-bg: #202826/);
  assert.match(read('css/pages/stockroom-integration.css'),/background: var\(--embed-bg\)/);
});
