const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const root=path.join(__dirname,'../public/stockroom');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const html=read('index.html');
const sprite=read('assets/icons.svg');
const source=read('modules/warehouse/warehouse.js');
const symbols=new Set([...sprite.matchAll(/<symbol id="([^"]+)"/g)].map(m=>m[1]));
test('Every generated SVG reference exists in the local sprite',()=>{
    const uses=[...html.matchAll(/<use href="\/stockroom\/assets\/icons\.svg\?v=1#([^"#]+)"/g)];
    assert.ok(uses.length>=33);
    for(const m of uses)assert.ok(symbols.has(m[1]),m[1]);
    for(const name of ['unlock','check','walkway','vehicle','entrance','exit','route','obstacle','loading','restore'])assert.ok(symbols.has(name),name);
});
test('Switching Edit and Lock labels retains the SVG and changes its reference',()=>{
    const context=vm.createContext({StockroomClassification:{TYPES:[]}});vm.runInContext(source,context);
    const label={textContent:'Lock position'};const use={setAttribute(k,v){this[k]=v;}};
    const button={querySelector:s=>s==='use'?use:label};
    context.setWarehouseTool(button,'unlock','Unlock position');
    assert.equal(label.textContent,'Unlock position');assert.match(use.href,/#unlock$/);
    context.setWarehouseTool(button,'check','Done');assert.equal(label.textContent,'Done');assert.match(use.href,/#check$/);
    assert.equal(button.textContent,undefined);
});
