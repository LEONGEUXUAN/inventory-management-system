const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'../public/stockroom');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const source=read('shared/navigation.js');
function setup(saved='light') {
    let dark=false;
    const store=new Map([['stockroom-theme',saved]]);
    const label={}; const glyph={setAttribute(k,v){this[k]=v;}};
    const top={querySelector:s=>s==='span'?label:glyph,setAttribute(k,v){this[k]=v;}};
    const sideLabel={}; const check={};
    const elements={topTheme:top,themeButton:{querySelector:()=>sideLabel},darkCheck:check};
    const context=vm.createContext({console,document:{readyState:'loading',addEventListener(){},body:{classList:{toggle(k,v){dark=v;},contains(){return dark;}}},getElementById:id=>elements[id]},localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)}});
    vm.runInContext(source,context);
    return {context,store,label,glyph,top,check,sideLabel,isDark:()=>dark};
}
test('Theme toggles, saves the preference and updates button text and icon',()=>{
    const t=setup(); t.context.changeTheme();
    assert.equal(t.isDark(),true); assert.equal(t.store.get('stockroom-theme'),'dark');
    assert.equal(t.label.textContent,'Light mode'); assert.match(t.glyph.href,/#sun$/); assert.equal(t.check.checked,true);
    t.context.changeTheme(); assert.equal(t.isDark(),false); assert.equal(t.store.get('stockroom-theme'),'light');
    assert.equal(t.label.textContent,'Dark mode'); assert.match(t.glyph.href,/#moon$/);
});
test('Saved dark preference is applied with both embedded module entry points',()=>{
    for(const embed of ['goods','warehouse']){
        const t=setup('dark'); t.context.location={search:'?embed='+embed};
        const init=source.match(/try\s*\{\s*applyTheme\(localStorage\.getItem\('stockroom-theme'\)\s*===\s*'dark'\);\s*\}/);
        assert.ok(init); vm.runInContext(init[0]+' catch(e){applyTheme(false);}',t.context);
        assert.equal(t.isDark(),true);
    }
});
test('Embedded header is hidden while theme controls remain mounted for synchronization',()=>{
    const css=read('shared/embed.css'); const html=read('index.html'); const sprite=read('assets/icons.svg');
    assert.match(css,/body\.stockroom-embedded\s*>\s*main\s*>\s*header\s*\{\s*display:\s*none\s*!important/);
    assert.doesNotMatch(css,/#topTheme\s*\{\s*display:\s*inline-flex/);
    assert.match(css,/background: var\(--background\)/);
    assert.match(html,/id="topTheme"/); assert.match(sprite,/id="sun"/); assert.match(sprite,/id="moon"/);
});
