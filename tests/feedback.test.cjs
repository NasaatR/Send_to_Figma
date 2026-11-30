const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{JSDOM}=require('jsdom');
test('capture feedback accepts only extension messages and clears before screenshot selection',()=>{
 const dom=new JSDOM('<!doctype html><html><body></body></html>',{url:'https://example.com/',runScripts:'outside-only'}),w=dom.window;
 let receive;
 w.chrome={runtime:{id:'own-extension',onMessage:{addListener:fn=>receive=fn}}};
 try{
  w.eval(fs.readFileSync(path.join(__dirname,'../extension/content.js'),'utf8'));
  receive({type:'capture-feedback',message:'Foreign'},{id:'other'},()=>{});
  assert.equal(w.document.querySelector('[data-stf-feedback]'),null);
  receive({type:'capture-feedback',message:'Preparing'},{id:'own-extension'},()=>{});
  assert.ok(w.document.querySelector('[data-stf-feedback]'));
  receive({type:'capture-feedback',message:''},{id:'own-extension'},()=>{});
  assert.equal(w.document.querySelector('[data-stf-feedback]'),null);
 }finally{w.close()}
});

test('contextmenu pierces transparent overlays to capture sibling img and skips interactive buttons', () => {
 const dom = new JSDOM(
  '<!doctype html><html><body><div id="card"><img id="photo" src="https://cdn.example/pic.jpg" alt="Studio Shot"><div id="overlay"></div></div><button id="btn">Save</button></body></html>',
  { url: 'https://example.com/', runScripts: 'outside-only' },
 );
 const w = dom.window;
 const sent = [];
 w.chrome = {
  runtime: {
   id: 'own-extension',
   onMessage: { addListener: () => {} },
   sendMessage: async (m) => { sent.push(m); },
  },
 };
 const photo = w.document.getElementById('photo');
 const overlay = w.document.getElementById('overlay');
 const btn = w.document.getElementById('btn');
 photo.getBoundingClientRect = () => ({ x: 10, y: 20, width: 320, height: 240 });
 overlay.getBoundingClientRect = () => ({ x: 10, y: 20, width: 320, height: 240 });
 btn.getBoundingClientRect = () => ({ x: 20, y: 30, width: 80, height: 30 });
 w.document.elementsFromPoint = (x) => (x < 200 ? [overlay, photo, w.document.body] : [btn, photo, w.document.body]);
 try {
  w.eval(fs.readFileSync(path.join(__dirname, '../extension/content.js'), 'utf8'));
  const ev = new w.MouseEvent('contextmenu', { bubbles: true, clientX: 50, clientY: 50 });
  overlay.dispatchEvent(ev);
  assert.equal(sent.at(-1).target.source, 'https://cdn.example/pic.jpg');
  assert.equal(sent.at(-1).target.title, 'Studio Shot');
  assert.equal(sent.at(-1).target.kind, 'image');

  const btnEv = new w.MouseEvent('contextmenu', { bubbles: true, clientX: 250, clientY: 40 });
  btn.dispatchEvent(btnEv);
  assert.equal(sent.at(-1).target.source, '');
  assert.equal(sent.at(-1).target.kind, 'area');
 } finally {
  w.close();
 }
});

test('chooseArea supports stationary Alt key snap preview and Alt+Click overlay-piercing capture', async () => {
 const dom = new JSDOM(
  '<!doctype html><html><body><img id="hero" src="https://cdn.example/hero.png"><div id="veil-shield"></div></body></html>',
  { url: 'https://example.com/', runScripts: 'outside-only' },
 );
 const w = dom.window;
 let receive, capturedShadow;
 const origAttach = w.Element.prototype.attachShadow;
 w.Element.prototype.attachShadow = function (init) {
  capturedShadow = origAttach.call(this, init);
  return capturedShadow;
 };
 w.chrome = { runtime: { id: 'own-extension', onMessage: { addListener: (fn) => (receive = fn) } } };
 w.requestAnimationFrame = (fn) => { fn(); return 1; };
 w.cancelAnimationFrame = () => {};
 const hero = w.document.getElementById('hero');
 const shield = w.document.getElementById('veil-shield');
 hero.getBoundingClientRect = () => ({ x: 12, y: 24, width: 400, height: 300 });
 shield.getBoundingClientRect = () => ({ x: 0, y: 0, width: 600, height: 600 });
 w.document.elementsFromPoint = () => [shield, hero, w.document.body];
 try {
  w.eval(fs.readFileSync(path.join(__dirname, '../extension/content.js'), 'utf8'));
  let result;
  receive({ type: 'choose-area' }, { id: 'own-extension' }, (r) => (result = r));
  const veil = capturedShadow.querySelector('.veil');
  const box = capturedShadow.querySelector('.box');
  assert.equal(veil.getAttribute('role'), 'dialog');
  assert.equal(veil.getAttribute('aria-modal'), 'true');
  veil.dispatchEvent(new w.MouseEvent('pointermove', { bubbles: true, clientX: 50, clientY: 50 }));
  assert.notEqual(box.style.display, 'block');
  assert.equal(w.getComputedStyle(box).display, 'none');

  // Pressing Alt while cursor is stationary immediately snaps to underlying img (piercing shield)
  w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Alt', bubbles: true }));
  assert.equal(box.style.display, 'block');
  assert.equal(box.dataset.size, 'Элемент · 400 × 300');

  // Window blur clears snap preview even if keyup was missed (Alt+Tab)
  w.dispatchEvent(new w.Event('blur'));
  assert.equal(box.style.display, 'none');

  // Re-trigger Alt and release via keyup
  w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Alt', bubbles: true }));
  assert.equal(box.style.display, 'block');
  w.document.dispatchEvent(new w.KeyboardEvent('keyup', { key: 'Alt', bubbles: true }));
  assert.equal(box.style.display, 'none');

  // Alt+Click snaps directly to underlying hero image bounds
  veil.dispatchEvent(new w.MouseEvent('pointerdown', { bubbles: true, button: 0, altKey: true, clientX: 50, clientY: 50 }));
  await new Promise((r) => setImmediate(r));
  assert.equal(result.ok, true);
  assert.deepEqual({ ...result.rect }, { x: 12, y: 24, width: 400, height: 300 });
  assert.equal(w.document.querySelector('[data-stf-area]'), null);
 } finally {
  w.close();
 }
});
