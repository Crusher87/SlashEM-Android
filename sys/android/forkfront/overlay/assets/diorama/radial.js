// The action wheel: hold a finger on the board to get the actions that fit
// what is there (you, a monster, your pet, an object or a map feature).
//
// An action's keys use the command panel's syntax (M-x for meta, ^x for
// control, \n for Enter) plus these tokens, which the app fills in:
//   {d}   the direction from you to the square
//   {p}   pick the square (answers "Pick an object" and similar prompts)
//   {t}   travel to the square
//   {go}  step onto the square if it is next to you, otherwise travel there
//   {D}   answer the game's next direction question with the way to the square
//         (for fire, throw and zap, which ask for an item first)
//   {n10} a count of 10, typed the way the number_pad option expects
import NAMES from './names.js';

// Every command the wheel knows. "dir" marks commands that then ask for a direction.
export const CATALOG = [
  { id: 'inv', label: 'Inventory', icon: '🎒', keys: 'i' },
  { id: 'lookhere', label: 'Look here', icon: '👁️', keys: ':' },
  { id: 'pickup', label: 'Pick up', icon: '✋', keys: ',' },
  { id: 'search', label: 'Search', icon: '🔍', keys: 's' },
  { id: 'rest', label: 'Wait a turn', icon: '⏳', keys: '.' },
  { id: 'eat', label: 'Eat', icon: '🍖', keys: 'e' },
  { id: 'quaff', label: 'Drink', icon: '🧪', keys: 'q' },
  { id: 'read', label: 'Read', icon: '📜', keys: 'r' },
  { id: 'apply', label: 'Apply', icon: '🔧', keys: 'a' },
  { id: 'zap', label: 'Zap wand', icon: '🪄', keys: 'z', dirLater: true },
  { id: 'cast', label: 'Cast spell', icon: '✨', keys: 'Z' },
  { id: 'pray', label: 'Pray', icon: '🙏', keys: 'M-p' },
  { id: 'wield', label: 'Wield', icon: '🗡️', keys: 'w' },
  { id: 'wear', label: 'Wear', icon: '🛡️', keys: 'W' },
  { id: 'takeoff', label: 'Take off', icon: '🧥', keys: 'T' },
  { id: 'puton', label: 'Put on', icon: '💍', keys: 'P' },
  { id: 'remove', label: 'Remove', icon: '📿', keys: 'R' },
  { id: 'drop', label: 'Drop', icon: '⬇️', keys: 'd' },
  { id: 'dropmany', label: 'Drop many', icon: '📦', keys: 'D' },
  { id: 'throw', label: 'Throw', icon: '🤾', keys: 't', dirLater: true },
  { id: 'fire', label: 'Fire', icon: '🏹', keys: 'f', dirLater: true },
  { id: 'fight', label: 'Fight', icon: '⚔️', keys: 'F', dir: true },
  { id: 'kick', label: 'Kick', icon: '🦶', keys: '^d', dir: true },
  { id: 'open', label: 'Open', icon: '🚪', keys: 'o', dir: true },
  { id: 'close', label: 'Close', icon: '🔒', keys: 'c', dir: true },
  { id: 'chat', label: 'Chat', icon: '💬', keys: 'M-c', dir: true },
  { id: 'untrap', label: 'Disarm', icon: '🪤', keys: 'M-u', dir: true },
  { id: 'look', label: 'Look', icon: '🔎', keys: ';' },
  { id: 'name', label: 'Name it', icon: '🏷️', keys: 'C' },
  { id: 'up', label: 'Go up', icon: '⬆️', keys: '<' },
  { id: 'down', label: 'Go down', icon: '⬇️', keys: '>' },
  { id: 'offer', label: 'Offer', icon: '🕯️', keys: 'M-o' },
  { id: 'dip', label: 'Dip', icon: '💧', keys: 'M-d' },
  { id: 'sit', label: 'Sit', icon: '🪑', keys: 'M-s' },
  { id: 'loot', label: 'Loot', icon: '🧰', keys: 'M-l' },
  { id: 'force', label: 'Force lock', icon: '🔨', keys: 'M-f' },
  { id: 'engrave', label: 'Engrave', icon: '✍️', keys: 'E' },
  { id: 'jump', label: 'Jump', icon: '🦘', keys: 'M-j' },
  { id: 'turn', label: 'Turn undead', icon: '☀️', keys: 'M-t' },
  { id: 'rub', label: 'Rub', icon: '🫳', keys: 'M-r' },
  { id: 'invoke', label: 'Invoke', icon: '🔮', keys: 'M-i' },
  { id: 'monster', label: 'Monster power', icon: '🐉', keys: 'M-m' },
  { id: 'enhance', label: 'Enhance skills', icon: '📈', keys: 'M-e' },
  { id: 'pay', label: 'Pay', icon: '💰', keys: 'p' },
  { id: 'spells', label: 'Spell list', icon: '📖', keys: '+' },
  { id: 'equip', label: 'Equipment', icon: '🧾', keys: '*' },
  { id: 'disco', label: 'Discoveries', icon: '🗒️', keys: '\\' },
  { id: 'msgs', label: 'Old messages', icon: '💭', keys: '^p' },
  { id: 'travel', label: 'Travel', icon: '🧭', keys: '_' },
];
const GROUPS = {
  'Items': ['inv', 'pickup', 'drop', 'dropmany', 'eat', 'quaff', 'read', 'apply', 'loot', 'force', 'dip', 'name'],
  'Gear': ['wield', 'wear', 'takeoff', 'puton', 'remove', 'equip'],
  'Fighting': ['fight', 'fire', 'throw', 'zap', 'kick', 'engrave'],
  'Magic and gods': ['cast', 'spells', 'pray', 'offer', 'turn', 'invoke', 'rub', 'monster'],
  'Moving around': ['travel', 'search', 'search10', 'rest', 'up', 'down', 'jump', 'sit', 'open', 'close', 'untrap'],
  'Looking and talking': ['lookhere', 'look', 'chat', 'pay', 'disco', 'msgs', 'enhance'],
};
CATALOG.push({ id: 'search10', label: 'Search ×10', icon: '🔍', keys: '{n10}s' });
const BY_ID = Object.fromEntries(CATALOG.map(a => [a.id, a]));
const KINDS = { self: 'you', monster: 'monsters', pet: 'your pet', object: 'objects', feature: 'the map' };
const MG_PET = 0x08, MG_OBJPILE = 0x20;
const TO = 1175;

export function initRadial(api) {
  // api: { terrain, objAt, monAt, special, player(), kindOf, COLS, ROWS, bridge }
  const css = document.createElement('style');
  css.textContent = `
#wheel { position: fixed; inset: 0; background: rgba(4, 4, 8, .42); z-index: 10; font-family: sans-serif; }
#wheel .item, #wheel .hub { position: absolute; transform: translate(-50%, -50%); display: flex; flex-direction: column; align-items: center; gap: 2px;
  min-width: 64px; padding: 6px 6px 5px; border-radius: 10px; background: rgba(18, 15, 22, .94); border: 2px solid #8a6a3c; color: #f2e6cf; box-shadow: 0 3px 10px rgba(0,0,0,.6); }
#wheel .item .ic { font-size: 22px; line-height: 1; }
#wheel .item .lb { font-size: 13px; line-height: 1.1; white-space: nowrap; }
#wheel .item.custom { border-color: #5f8fd0; }
#wheel .item.hot { background: #4a3417; border-color: #f0a04b; transform: translate(-50%, -50%) scale(1.08); }
#wheel .item.add { border-style: dashed; color: #c9b796; }
#wheel .hub { min-width: 84px; max-width: 150px; text-align: center; font-size: 13px; color: #d9c9ad; border-color: #5a4a35; }
#wheel .hub b { color: #ffd28a; font-size: 14px; font-weight: 600; }
#sheet { position: fixed; left: 8px; right: 8px; bottom: 8px; max-height: 72%; overflow: auto; z-index: 11; background: rgba(18, 15, 22, .97);
  border: 2px solid #8a6a3c; border-radius: 12px; color: #f2e6cf; font-family: sans-serif; padding: 12px; }
#sheet h3 { margin: 4px 0 8px; font-size: 15px; color: #ffd28a; font-weight: 600; }
#sheet .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(118px, 1fr)); gap: 6px; margin-bottom: 12px; }
#sheet button { display: flex; align-items: center; gap: 6px; padding: 8px; font-size: 14px; color: inherit; background: #241d28; border: 1px solid #5a4a35; border-radius: 8px; text-align: left; }
#sheet button.rm { border-color: #a04a3c; }
#sheet .row { display: flex; gap: 6px; margin-bottom: 10px; }
#sheet input { flex: 1; min-width: 0; padding: 8px; font-size: 14px; color: #f2e6cf; background: #0e0c12; border: 1px solid #5a4a35; border-radius: 8px; }
#sheet .note { font-size: 12px; color: #a99a80; margin: 0 0 10px; }
#sheet .done { width: 100%; justify-content: center; background: #4a3417; border-color: #f0a04b; }`;
  document.head.appendChild(css);

  let custom = {};
  try { custom = JSON.parse(localStorage.getItem('wheelCustom') || '{}') || {}; } catch (e) { custom = {}; }
  const save = () => { try { localStorage.setItem('wheelCustom', JSON.stringify(custom)); } catch (e) {} };
  const customFor = k => (custom[k] = custom[k] || []);

  let wheel = null, sheet = null, cur = null, items = [], hot = -1;

  function describe(x, y) {
    const i = y * api.COLS + x, p = api.player();
    const dx = x - p.x, dy = y - p.y, dist = Math.max(Math.abs(dx), Math.abs(dy));
    const ctx = { x, y, dx, dy, adjacent: dist === 1, here: dist === 0, inline: dx === 0 || dy === 0 || Math.abs(dx) === Math.abs(dy), terrain: api.terrain[i] };
    const mon = api.monAt[i], obj = api.objAt[i];
    if (ctx.here) { ctx.kind = 'self'; ctx.title = 'You'; }
    else if (mon >= 0) { ctx.kind = (api.special[i] & MG_PET) ? 'pet' : 'monster'; const nm = NAMES[mon] || 'monster'; ctx.title = (ctx.kind === 'pet' ? 'your ' : '') + nm; ctx.shopkeeper = nm === 'shopkeeper'; ctx.priest = /priest/.test(nm); }
    else if (obj >= 0) { ctx.kind = 'object'; ctx.title = (NAMES[obj] || 'object') + ((api.special[i] & MG_OBJPILE) ? ' and more' : ''); ctx.boulder = api.kindOf(obj) === 'boulder'; ctx.container = /^(large box|chest|ice box|box)$/.test(NAMES[obj] || ''); }
    else { ctx.kind = 'feature'; ctx.title = ctx.terrain >= 0 ? NAMES[ctx.terrain] || 'here' : 'unexplored'; }
    ctx.feature = ctx.terrain >= TO ? ctx.terrain - TO : -1;
    if (ctx.kind === 'self' && ctx.feature > 0 && ![19, 20, 21].includes(ctx.feature)) ctx.title = 'You, on the ' + (NAMES[ctx.terrain] || 'square').replace(/^(staircase|ladder) (up|down)$/, '$1');
    return ctx;
  }
  const A = (id, extra) => Object.assign({}, BY_ID[id], extra || {});
  const go = (label = 'Go there') => ({ id: 'go', label, icon: '👣', keys: '{go}' });

  function builtIn(c) {
    const f = c.feature, out = [];
    if (c.kind === 'self') {
      if (f === 22 || f === 24) out.push(A('up'));
      if (f === 23 || f === 25) out.push(A('down'));
      if (f === 26) out.push(A('offer'));
      if (f === 31 || f === 29) out.push(A('quaff', { label: f === 31 ? 'Drink from it' : 'Drink from sink' }), A('dip'));
      if (f === 28) out.push(A('sit'));
      out.push(A('inv'), A('pickup'), A('lookhere'), A('search10'), A('eat'), A('quaff'), A('read'), A('apply'), A('engrave'), A('cast'), A('pray'));
      return dedupe(out).slice(0, 12);
    }
    if (c.kind === 'monster') {
      if (c.adjacent) out.push(A('fight', { keys: 'F{d}' }), A('chat', { keys: 'M-c{d}' }), A('kick', { keys: '^d{d}' }));
      if (c.shopkeeper) out.push(A('pay'));
      if (c.priest && !c.adjacent) out.push(go('Go to them'));
      if (c.inline) out.push(A('fire', { keys: 'f{D}' }), A('throw', { keys: 't{D}' }), A('zap', { keys: 'z{D}' }));
      if (!c.adjacent && !c.priest) out.push(go('Go to it'));
      out.push(A('look', { keys: ';{p}' }));
      if (!c.shopkeeper && !c.priest) out.push(A('name', { keys: 'C{p}', label: 'Name it' }));
      return out;
    }
    if (c.kind === 'pet') {
      out.push(go(c.adjacent ? 'Swap places' : 'Go to it'));
      if (c.adjacent) out.push(A('chat', { keys: 'M-c{d}' }));
      out.push(A('look', { keys: ';{p}' }), A('name', { keys: 'C{p}', label: 'Name it' }));
      if (c.inline) out.push(A('throw', { label: 'Throw food' }));
      return out;
    }
    if (c.kind === 'object') {
      if (c.boulder) { if (c.adjacent) out.push({ id: 'push', label: 'Push', icon: '🪨', keys: '{d}' }); else out.push(go()); }
      else if (c.container) out.push({ id: 'lootit', label: 'Open it', icon: '🧰', keys: '{go}M-l' }, { id: 'forceit', label: 'Force lock', icon: '🔨', keys: '{go}M-f' }, A('kick', c.adjacent ? { keys: '^d{d}' } : { hidden: true }), { id: 'getit', label: 'Pick up', icon: '✋', keys: '{go},' });
      else out.push({ id: 'getit', label: 'Pick up', icon: '✋', keys: '{go},' }, go(), A('kick', c.adjacent ? { keys: '^d{d}' } : { hidden: true }));
      out.push(A('look', { keys: ';{p}' }));
      return out.filter(a => !a.hidden);
    }
    // a map feature or plain floor
    if (f >= 15 && f <= 16) { if (c.adjacent) out.push(A('open', { keys: 'o{d}' }), A('kick', { keys: '^d{d}' }), A('untrap', { keys: 'M-u{d}', label: 'Check for traps' })); else out.push(go()); }
    else if (f >= 13 && f <= 14) { out.push(go()); if (c.adjacent) out.push(A('close', { keys: 'c{d}' })); }
    else if (f === 22 || f === 24) out.push(go(), { id: 'goup', label: 'Go up there', icon: '⬆️', keys: '{t}<' });
    else if (f === 23 || f === 25) out.push(go(), { id: 'godown', label: 'Go down there', icon: '⬇️', keys: '{t}>' });
    else if (f >= 42 && f <= 63) { if (c.adjacent) out.push(A('untrap', { keys: 'M-u{d}' })); out.push(go('Step on it')); }
    else if (f === 26) out.push(go(), { id: 'offerthere', label: 'Go and pray', icon: '🙏', keys: '{t}M-p' });
    else if (f === 31) out.push(go(), { id: 'drinkthere', label: 'Go and drink', icon: '🧪', keys: '{t}q' });
    else if (f === 28) out.push(go(), { id: 'sitthere', label: 'Go and sit', icon: '🪑', keys: '{t}M-s' });
    else if (c.terrain >= 0 && api.kindOf(c.terrain) !== 'wall') { out.push(go()); if (c.adjacent) out.push(A('kick', { keys: '^d{d}' })); }
    if (c.adjacent && api.kindOf(c.terrain) === 'wall') out.push(A('search10', { label: 'Search walls' }));
    out.push(A('look', { keys: ';{p}' }));
    return out;
  }
  function dedupe(list) { const seen = new Set(); return list.filter(a => (seen.has(a.id) ? false : seen.add(a.id))); }
  // a catalog command used on a target: commands that ask for a direction get it filled in
  function asCustom(id, c) {
    const a = id.startsWith('keys:') ? JSON.parse(id.slice(5)) : BY_ID[id];
    if (!a) return null;
    let keys = a.keys;
    if (a.dir && c.kind !== 'self' && c.adjacent) keys += '{d}';
    if (a.dirLater && c.kind !== 'self' && c.inline) keys += '{D}';
    return Object.assign({}, a, { id, keys, custom: true });
  }

  function open(x, y, sx, sy, tracking) {
    close();
    cur = describe(x, y); cur.sx = sx; cur.sy = sy; cur.tracking = tracking;
    render();
  }
  function render() {
    if (wheel) wheel.remove();
    const c = cur;
    items = builtIn(c);
    for (const id of customFor(c.kind)) { const a = asCustom(id, c); if (a && !items.some(b => b.id === id)) items.push(a); }
    items.push({ id: 'more', label: 'More', icon: '☰', more: true }, { id: '+', label: 'Add', icon: '＋', add: true });
    wheel = document.createElement('div'); wheel.id = 'wheel';
    const W = window.innerWidth, H = window.innerHeight, n = items.length;
    // an oval that grows with the number of actions and stays on screen
    const rx = Math.min(W / 2 - 50, Math.max(104, n * 14)), ry = Math.min(H / 2 - 34, Math.max(98, n * 17));
    const cx = Math.min(W - rx - 48, Math.max(rx + 48, c.sx)), cy = Math.min(H - ry - 28, Math.max(ry + 28, c.sy));
    const hub = document.createElement('div'); hub.className = 'hub';
    hub.innerHTML = '<b></b>'; hub.querySelector('b').textContent = c.title;
    hub.style.left = cx + 'px'; hub.style.top = cy + 'px'; wheel.appendChild(hub);
    // spread the actions evenly along the oval
    const pts = [], len = [0];
    for (let k = 0; k <= 720; k++) { const t = -Math.PI / 2 + k / 720 * Math.PI * 2; pts.push([Math.cos(t) * rx, Math.sin(t) * ry]); if (k) len.push(len[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1])); }
    const at = d => { let k = 0; while (k < 720 && len[k + 1] < d) k++; return pts[k]; };
    items.forEach((a, k) => {
      const [ox, oy] = at(k / n * len[720]);
      const b = document.createElement('div');
      b.className = 'item' + (a.custom ? ' custom' : '') + (a.add ? ' add' : '');
      b.innerHTML = '<span class="ic"></span><span class="lb"></span>';
      b.querySelector('.ic').textContent = a.icon || '•'; b.querySelector('.lb').textContent = a.label;
      b.style.left = (cx + ox) + 'px'; b.style.top = (cy + oy) + 'px';
      b.dataset.k = k; a.el = b;
      wheel.appendChild(b);
    });
    wheel.addEventListener('pointerup', e => {
      const k = itemAt(e.clientX, e.clientY);
      if (k >= 0) choose(k); else if (!hub.contains(e.target)) close();
    });
    document.body.appendChild(wheel);
  }
  function itemAt(x, y) {
    for (let k = 0; k < items.length; k++) { const r = items[k].el.getBoundingClientRect(); if (x >= r.left - 6 && x <= r.right + 6 && y >= r.top - 6 && y <= r.bottom + 6) return k; }
    return -1;
  }
  function choose(k) {
    const a = items[k], c = cur;
    if (a.add) { openSheet(); return; }
    if (a.more) { openMore(); return; }
    close();
    api.bridge.action(c.x, c.y, a.keys);
  }
  // while the finger that opened the wheel is still down: slide onto an action and let go to pick it
  function track(x, y, up) {
    if (!wheel || !cur || !cur.tracking) return false;
    const k = itemAt(x, y);
    if (k !== hot) { if (hot >= 0 && items[hot]) items[hot].el.classList.remove('hot'); hot = k; if (k >= 0) items[k].el.classList.add('hot'); }
    if (up) { cur.tracking = false; hot = -1; if (k >= 0) choose(k); }
    return true;
  }
  function close() { if (wheel) wheel.remove(); wheel = null; if (sheet) sheet.remove(); sheet = null; hot = -1; }

  function openMore() {
    if (sheet) sheet.remove();
    const c = cur;
    sheet = document.createElement('div'); sheet.id = 'sheet';
    const h = document.createElement('h3'); h.textContent = 'Every command'; sheet.appendChild(h);
    const n = document.createElement('p'); n.className = 'note'; n.textContent = c.kind === 'self' ? 'Tap one to do it.' : `Tap one to do it. Commands that need a direction aim at the ${c.title}.`; sheet.appendChild(n);
    for (const [g, ids] of Object.entries(GROUPS)) {
      const t = document.createElement('h3'); t.textContent = g; sheet.appendChild(t);
      const grid = document.createElement('div'); grid.className = 'grid'; sheet.appendChild(grid);
      for (const id of ids) {
        const a = asCustom(id, c); if (!a) continue;
        const b = document.createElement('button'); b.textContent = a.icon + ' ' + a.label;
        b.onclick = () => { close(); api.bridge.action(c.x, c.y, a.keys); };
        grid.appendChild(b);
      }
    }
    const extra = document.createElement('div'); extra.className = 'grid'; sheet.appendChild(extra);
    for (const [label, ui] of [['⌨️ Keyboard', 'keyboard'], ['⚙️ Settings and save', 'menu']]) {
      const b = document.createElement('button'); b.textContent = label; b.onclick = () => { close(); api.bridge.ui(ui); }; extra.appendChild(b);
    }
    const done = document.createElement('button'); done.className = 'done'; done.textContent = 'Close'; done.onclick = () => close();
    sheet.appendChild(done);
    document.body.appendChild(sheet);
  }

  function openSheet() {
    if (sheet) sheet.remove();
    const c = cur, kind = c.kind, mine = customFor(kind);
    sheet = document.createElement('div'); sheet.id = 'sheet';
    const h = (t) => { const e = document.createElement('h3'); e.textContent = t; sheet.appendChild(e); };
    const grid = () => { const g = document.createElement('div'); g.className = 'grid'; sheet.appendChild(g); return g; };
    const btn = (g, a, cls, f) => { const b = document.createElement('button'); if (cls) b.className = cls; b.textContent = (a.icon || '•') + ' ' + a.label + (cls === 'rm' ? '  ✕' : ''); b.onclick = f; g.appendChild(b); return b; };
    h(`Your actions for ${KINDS[kind]}`);
    if (mine.length) {
      const g = grid();
      for (const id of mine) { const a = asCustom(id, c); if (a) btn(g, a, 'rm', () => { custom[kind] = mine.filter(v => v !== id); save(); openSheet(); render(); }); }
      const n = document.createElement('p'); n.className = 'note'; n.textContent = 'Tap one of your actions to remove it. The built-in actions always stay.'; sheet.appendChild(n);
    } else { const n = document.createElement('p'); n.className = 'note'; n.textContent = 'None yet. Tap a command below to add it to this wheel.'; sheet.appendChild(n); }
    h('Add a command');
    const g = grid();
    const shown = new Set(builtIn(c).map(a => a.id).concat(mine));
    for (const a of CATALOG) if (!shown.has(a.id)) btn(g, a, '', () => { mine.push(a.id); save(); openSheet(); render(); });
    h('Add your own keys');
    const row = document.createElement('div'); row.className = 'row';
    const lab = document.createElement('input'); lab.placeholder = 'Name, e.g. Ride'; lab.id = 'ckLabel';
    const keys = document.createElement('input'); keys.placeholder = 'Keys, e.g. #ride\\n'; keys.id = 'ckKeys';
    row.append(lab, keys); sheet.appendChild(row);
    const note = document.createElement('p'); note.className = 'note'; note.textContent = 'Keys are typed as on the command bar: M-p for Alt+p, ^d for Ctrl+d, \\n for Enter. {d} is the direction to the square you held.'; sheet.appendChild(note);
    const addKeys = document.createElement('button'); addKeys.textContent = '＋ Add these keys'; addKeys.onclick = () => {
      const k = keys.value.trim(); if (!k) { keys.focus(); return; }
      mine.push('keys:' + JSON.stringify({ label: lab.value.trim() || k, icon: '⌨️', keys: k })); save(); openSheet(); render();
    };
    sheet.appendChild(addKeys);
    const done = document.createElement('button'); done.className = 'done'; done.textContent = 'Done'; done.style.marginTop = '10px'; done.onclick = () => { sheet.remove(); sheet = null; };
    sheet.appendChild(done);
    document.body.appendChild(sheet);
  }

  return { open, close, track, isOpen: () => !!wheel };
}
