// Diorama map view for Slash'EM on Android.
//
// Draws the 80x21 map as a lit 3D board: walls, floors, doors, stairs, water
// and lava are blocks, and monsters and objects are the game's own tiles
// standing up on it. The look (low-resolution render, ordered dither,
// tilt-shift blur, vignette, grain, flickering firelight) follows Cinderwatch
// by kevintngo (MIT, https://github.com/kevintngo/cinderwatch).
//
// The game side (DioramaView.java) calls:
//   D.full("t,s;t,s;...")      every square, row by row (tile number, special flags)
//   D.put("x,y,t,s;...")       changed squares
//   D.state(px, py, cx, cy, cursorOn, filtersOn)
// and this page calls Android.tap(x, y, longPress) and Android.ready().
import * as THREE from './three.module.min.js';
import { initRadial } from './radial.js';

const COLS = 80, ROWS = 21, N = COLS * ROWS;
const Bridge = window.Android || { ready() {}, tap(x, y, l) { console.log('tap', x, y, l); }, action(x, y, k) { console.log('action', x, y, k); }, ui(n) { console.log('ui', n); }, log(m) { console.log(m); } };

// ---------- tiles ----------
// Tile numbers follow win/share: monsters, then objects, then the map symbols ("other").
const MON_END = 638, OBJ_END = 1175, TO = 1175;
const BOULDER = 1169;
function kindOf(t) {
  if (t < 0) return 'none';
  if (t < MON_END) return 'mon';
  if (t < OBJ_END) return t === BOULDER ? 'boulder' : 'obj';
  const k = t - TO;
  if (k === 0) return 'stone';
  if ((k >= 1 && k <= 11) || (k >= 64 && k <= 67) || k >= 185) return 'wall';
  if (k >= 12 && k <= 16) return 'door';
  if (k >= 42 && k <= 63) return 'trap';
  if (k >= 68 && k <= 184) return 'fx';
  return 'terrain';
}
function wallTheme(t) {
  const k = t - TO;
  if (k >= 185 && k <= 195) return 'mines';
  if (k >= 196 && k <= 206) return 'hell';
  if (k >= 207 && k <= 217) return 'knox';
  if (k >= 218 && k <= 228) return 'soko';
  return 'brick';
}

// What the game has shown on each square.
const terrain = new Int32Array(N).fill(-1); // remembered map feature
const objAt = new Int32Array(N).fill(-1);
const monAt = new Int32Array(N).fill(-1);
const fxAt = new Int32Array(N).fill(-1);
const special = new Int32Array(N);
let player = { x: -1, y: -1 }, cursor = { x: -1, y: -1, on: false }, filters = true;
let terrainDirty = true, spritesDirty = new Set();

function putSquare(i, t, s) {
  special[i] = s;
  const k = kindOf(t);
  if (k === 'mon') { monAt[i] = t; fxAt[i] = -1; }
  else if (k === 'obj' || k === 'boulder') { objAt[i] = t; monAt[i] = -1; fxAt[i] = -1; }
  else if (k === 'fx') { fxAt[i] = t; }
  else {
    const was = terrain[i];
    terrain[i] = (k === 'none' || k === 'stone') ? -1 : t;
    objAt[i] = -1; monAt[i] = -1; fxAt[i] = -1;
    if (was !== terrain[i]) terrainDirty = true;
  }
  spritesDirty.add(i);
}

// ---------- three setup ----------
const canvas = document.getElementById('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x05060b);
const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 300);
const wx = x => x + 0.5 - COLS / 2, wz = y => y + 0.5 - ROWS / 2;
const hash = (x, y, s = 0) => { let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// procedural pixel textures
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function tex(w, h, paint) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); paint(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const px = (g, x, y, r, gg, b) => { g.fillStyle = `rgb(${r | 0},${gg | 0},${b | 0})`; g.fillRect(x, y, 1, 1); };
const brick = tex(32, 24, (g, w, h) => {
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const row = Math.floor(y / 6), off = (row % 2) * 8, bx = Math.floor((x + off) / 16);
    const mortar = y % 6 === 0 || (x + off) % 16 === 0;
    const id = Math.abs(Math.sin(bx * 12.9 + row * 78.2) * 43758.5 % 1);
    let m = mortar ? 58 : 112 + id * 40 + rnd() * 18;
    if (!mortar && y % 6 === 1) m += 14; if (!mortar && y % 6 === 5) m -= 16;
    px(g, x, y, m * .92, m * .9, m);
  }
});
const capTex = tex(16, 16, (g, w, h) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const m = 128 + rnd() * 26 - (x === 0 || y === 0 ? 30 : 0); px(g, x, y, m * .95, m * .93, m); } });
const flag = tex(32, 32, (g, w, h) => {
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const sx = x < 16 ? 0 : 1, sy = y < 16 ? 0 : 1, id = (sx * 3 + sy * 5) % 4;
    const seam = x % 16 === 0 || y % 16 === 0;
    let m = seam ? 52 : 98 + id * 9 + rnd() * 16;
    if (!seam && (x % 16 === 1 || y % 16 === 1)) m += 10;
    px(g, x, y, m * 1.02, m * .96, m * .9);
  }
});
const dirt = tex(16, 16, (g, w, h) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const m = rnd() > .93 ? 120 : 70 + rnd() * 22; px(g, x, y, m * 1.05, m * .9, m * .72); } });
const rockTop = tex(16, 16, (g, w, h) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const m = 44 + rnd() * 22 + (rnd() > .9 ? 18 : 0); px(g, x, y, m * .9, m * .92, m * 1.05); } });
const rockSide = tex(16, 16, (g, w, h) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const m = 34 + rnd() * 16 + Math.sin(y * 1.3) * 5; px(g, x, y, m * .9, m * .9, m * 1.05); } });
const wood = tex(16, 16, (g, w, h) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const m = x % 4 === 0 ? 40 : 96 + Math.sin(y * .9 + x) * 10 + rnd() * 10; px(g, x, y, m * 1.1, m * .78, m * .5); } });
const strata = tex(64, 64, (g, w, h) => {
  const bands = [[70, 58, 48], [96, 84, 66], [54, 46, 44], [120, 104, 80], [62, 54, 58], [44, 38, 40], [80, 70, 62], [36, 32, 36]];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const wob = Math.sin(x * .21 + y * .05) * 2 + Math.sin(x * .07) * 3;
    const b = bands[Math.min(bands.length - 1, Math.max(0, Math.floor((y + wob + 4) / 8.5)))];
    const n = rnd() * 14 - 7; px(g, x, y, b[0] + n, b[1] + n, b[2] + n);
  }
});
const waterTex = tex(32, 32, (g, w, h) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const r = Math.sin(x * .55 + Math.sin(y * .4) * 2) * .5 + .5; const m = r > .86 ? 1 : r > .6 ? .75 : .55; px(g, x, y, 40 * m, 110 * m, 190 * m); } });
const lavaTex = tex(32, 32, (g, w, h) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const r = Math.sin(x * .4 + Math.sin(y * .3) * 3) * Math.sin(y * .5 + x * .1) * .5 + .5 + rnd() * .12; const k = r > .8 ? [255, 236, 140] : r > .55 ? [255, 140, 30] : r > .3 ? [200, 60, 12] : [70, 18, 8]; px(g, x, y, k[0], k[1], k[2]); } });
const flameTex = tex(16, 16, g => { const gr = g.createRadialGradient(8, 8, 0, 8, 8, 8); gr.addColorStop(0, 'rgba(255,240,200,1)'); gr.addColorStop(.35, 'rgba(255,160,60,.9)'); gr.addColorStop(1, 'rgba(255,80,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 16, 16); });
flameTex.magFilter = THREE.LinearFilter;

const lam = (map, extra = {}) => new THREE.MeshLambertMaterial({ map, ...extra });
const M = {
  wallSide: lam(brick), wallTop: lam(capTex), floor: lam(flag), dirt: lam(dirt), cave: lam(dirt, { color: 0x9a948c }),
  rockTop: lam(rockTop, { color: 0x8a8078 }), rockSide: lam(rockSide), wood: lam(wood), stone: lam(capTex),
  ice: lam(flag, { color: 0xbfe0ff, emissive: 0x18283a }), water: lam(waterTex, { transparent: true, opacity: .82, emissive: 0x0a2a5a, emissiveIntensity: .7, depthWrite: false }),
  lava: new THREE.MeshBasicMaterial({ map: lavaTex }), black: new THREE.MeshBasicMaterial({ color: 0x020203 }),
  cloth: lam(null, { color: 0x6b2430 }), candle: lam(null, { color: 0xefe6cf }), gold: lam(capTex, { color: 0xd8b040, emissive: 0x302000 }),
  leaf: lam(rockTop, { color: 0x3f7a3a }), bark: lam(wood, { color: 0x806050 }), iron: lam(capTex, { color: 0x6a7080 }),
};
const WALL_THEMES = {
  brick: [M.wallSide, M.wallSide, M.wallTop, M.wallTop, M.wallSide, M.wallSide],
  mines: [M.rockSide, M.rockSide, M.rockTop, M.rockTop, M.rockSide, M.rockSide],
  hell: (() => { const s = lam(brick, { color: 0xb05040, emissive: 0x200000 }); return [s, s, M.wallTop, M.wallTop, s, s]; })(),
  knox: (() => { const s = lam(brick, { color: 0xe8e0c8 }); return [s, s, M.wallTop, M.wallTop, s, s]; })(),
  soko: (() => { const s = lam(brick, { color: 0x8aa0e0 }); return [s, s, M.wallTop, M.wallTop, s, s]; })(),
};

const unitBox = new THREE.BoxGeometry(1, 1, 1); unitBox.translate(0, 0.5, 0);
const flatPlane = new THREE.PlaneGeometry(1, 1); flatPlane.rotateX(-Math.PI / 2);
const WALL_H = 0.78;
const mats4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e3 = new THREE.Euler(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3(), col = new THREE.Color();

// the board's base, with layered rock on its sides
{
  const side = lam(strata); strata.repeat.set(10, 1);
  const g = new THREE.BoxGeometry(COLS + .4, 3.2, ROWS + .4); g.translate(0, -1.9, 0);
  const s = new THREE.Mesh(g, [side, side, M.rockTop, M.rockTop, side, side]);
  s.receiveShadow = true; scene.add(s);
}

// ---------- lights ----------
scene.add(new THREE.HemisphereLight(0x5a6290, 0x241a14, 0.55));
const moon = new THREE.DirectionalLight(0x8a86b0, 0.55); moon.position.set(-20, 30, -10); scene.add(moon);
const LIGHTS = 8;
const lightPool = [];
for (let i = 0; i < LIGHTS; i++) { const L = new THREE.PointLight(0xff9a48, 0, 8, 1.6); scene.add(L); lightPool.push(L); }
const lamp = new THREE.PointLight(0xffc27a, 2.6, 6.5, 1.5);
lamp.castShadow = true; lamp.shadow.mapSize.set(512, 512); lamp.shadow.bias = -0.004; lamp.shadow.camera.near = .1; lamp.shadow.camera.far = 8;
scene.add(lamp);
const LIGHT_KIND = {
  torch: { color: 0xff9a48, i: 4.2, d: 8, decay: 1.6 },
  fountain: { color: 0x4f8cff, i: 1.4, d: 3.5, decay: 1.5 },
  lava: { color: 0xff6a1a, i: 3.2, d: 6, decay: 1.4 },
  candle: { color: 0xffb060, i: 1.4, d: 3.6, decay: 1.6 },
  stairs: { color: 0xff5a2a, i: 1.2, d: 2.6, decay: 1.4 },
  throne: { color: 0xffd070, i: 1.2, d: 3, decay: 1.5 },
};

// ---------- terrain build ----------
let board = new THREE.Group(); scene.add(board);
let lightSpots = [], flames = [], lavaSpots = [], fountainSpots = [];
function instanced(geo, mat, list) {
  if (!list.length) return;
  const m = new THREE.InstancedMesh(geo, mat, list.length);
  list.forEach((it, i) => {
    q.setFromEuler(e3.set(0, it.ry || 0, 0));
    mats4.compose(v3.set(it.x, it.y, it.z), q, s3.set(it.sx ?? 1, it.sy ?? 1, it.sz ?? 1));
    m.setMatrixAt(i, mats4);
    const k = it.c ?? 1; m.setColorAt(i, col.setRGB(k * (it.r ?? 1), k * (it.g ?? 1), k * (it.b ?? 1)));
  });
  m.castShadow = true; m.receiveShadow = true;
  board.add(m);
}
function mesh(geo, mat, x, y, z, sx = 1, sy = 1, sz = 1, ry = 0) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.y = ry;
  m.castShadow = m.receiveShadow = true; board.add(m); return m;
}
function addFlame(x, y, z, scale) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, blending: THREE.AdditiveBlending, depthWrite: false }));
  s.position.set(x, y, z); s.scale.setScalar(scale); board.add(s);
  flames.push({ s, base: scale, ph: hash(x * 9, z * 7) * 10 });
}
const T = i => terrain[i];
const at = (x, y) => (x < 0 || y < 0 || x >= COLS || y >= ROWS) ? -1 : terrain[y * COLS + x];
const isWallT = t => t >= 0 && kindOf(t) === 'wall';
const isRoomFloor = t => t === TO + 19;

function rebuild() {
  scene.remove(board);
  board.traverse(o => { if (o.isInstancedMesh) o.dispose(); if (o.isSprite) o.material.dispose(); });
  board = new THREE.Group(); scene.add(board);
  lightSpots = []; flames = []; lavaSpots = []; fountainSpots = [];
  const L = { floor: [], corr: [], cave: [], ice: [], rock: [], peb: [], waterBed: [], water: [], lava: [], crust: [] };
  const walls = {}; for (const k in WALL_THEMES) walls[k] = [];
  const caps = [];
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const i = y * COLS + x, X = wx(x), Z = wz(y), j = hash(x, y);
    let t = terrain[i];
    if (t < 0 && (objAt[i] >= 0 || monAt[i] >= 0)) t = TO + 19; // something seen on an unknown square: assume floor
    const k = t - TO;
    if (t < 0) {
      const h = 0.12 + Math.abs(Math.sin(x * .7 + y * 1.3) * .22) + j * .14;
      L.rock.push({ x: X, y: -0.3, z: Z, sy: h + 0.3, c: .7 + j * .35 });
      if (hash(x, y, 3) > .85) L.peb.push({ x: X + (hash(x, y, 4) - .5) * .5, y: h, z: Z + (hash(x, y, 5) - .5) * .5, sx: .18 + j * .2, sy: .12 + j * .14, sz: .16 + j * .2, ry: j * 3, c: .55 });
      continue;
    }
    if (isWallT(t)) {
      walls[wallTheme(t)].push({ x: X, y: -0.25, z: Z, sy: WALL_H + 0.25, c: .88 + j * .18 });
      caps.push({ x: X, y: WALL_H, z: Z, sx: 1.04, sy: 0.07, sz: 1.04, c: .9 + j * .15 });
      // a torch on some walls that face a lit room floor
      if ((x * 3 + y * 5) % 4 === 0) {
        for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) {
          if (isRoomFloor(at(x + dx, y + dy)) && isRoomFloor(at(x + dx * 2, y + dy * 2))) {
            const fx = X + dx * .56, fz = Z + dy * .56;
            mesh(new THREE.BoxGeometry(.06, .22, .06), M.wood, fx, .5, fz).rotation.set(dy * .4, 0, -dx * .4);
            addFlame(fx + dx * .04, .66, fz + dy * .04, .32);
            lightSpots.push({ kind: 'torch', x: fx + dx * .35, y: .75, z: fz + dy * .35, f: flames[flames.length - 1] });
            break;
          }
        }
      }
      continue;
    }
    if (k === 32 || k === 41) { L.waterBed.push({ x: X, y: -0.3, z: Z, sy: 0.08, c: .6 }); L.water.push({ x: X, z: Z }); continue; }
    if (k === 34) { L.lava.push({ x: X, z: Z }); L.crust.push({ x: X, y: -0.3, z: Z, sy: 0.1, c: .5 }); lavaSpots.push({ x: X, z: Z }); if ((x + y * 3) % 5 === 0) lightSpots.push({ kind: 'lava', x: X, y: .4, z: Z }); continue; }
    if (k === 39 || k === 40) { if (k === 40) L.cave.push({ x: X, y: -0.3, z: Z, sy: .3, c: 1.4 }); continue; } // air: nothing; cloud: pale floor
    if (k === 20 || k === 21) {
      L.corr.push({ x: X, y: -0.3, z: Z, sy: 0.27, c: (k === 21 ? 1.1 : .85) + j * .25 });
      if (hash(x, y, 6) > .55) L.peb.push({ x: X + (hash(x, y, 7) - .5) * .7, y: -0.03, z: Z + (hash(x, y, 8) - .5) * .7, sx: .1, sy: .05, sz: .08, ry: j * 3, c: .7 });
      continue;
    }
    if (k === 33) { L.ice.push({ x: X, y: -0.25, z: Z, sy: 0.25, c: 1 }); continue; }
    // everything else stands on a floor square
    L.floor.push({ x: X, y: -0.25 + (j - .5) * .03, z: Z, sy: 0.25, c: .9 + j * .2 });
    if (k >= 12 && k <= 16) addDoor(x, y, k);
    else if (k === 22 || k === 24) addStairs(X, Z, true, k === 24);
    else if (k === 23 || k === 25) { addStairs(X, Z, false, k === 25); lightSpots.push({ kind: 'stairs', x: X, y: .25, z: Z }); }
    else if (k === 26) addAltar(X, Z);
    else if (k === 27) { mesh(unitBox, M.stone, X, 0, Z - .1, .5, .55, .14); mesh(unitBox, M.dirt, X, 0, Z + .15, .5, .05, .5); }
    else if (k === 28) { mesh(unitBox, M.gold, X, 0, Z, .6, .35, .6); mesh(unitBox, M.gold, X, .35, Z - .24, .6, .5, .12); mesh(unitBox, M.cloth, X, .35, Z, .5, .04, .45); lightSpots.push({ kind: 'throne', x: X, y: .9, z: Z }); }
    else if (k === 29 || k === 30) { mesh(unitBox, M.iron, X, 0, Z, .55, .38, .45); mesh(unitBox, M.black, X, .38, Z, .4, .01, .3); }
    else if (k === 31) addFountain(X, Z);
    else if (k === 18) addTree(X, Z, j);
    else if (k === 17) for (let b = -2; b <= 2; b++) mesh(unitBox, M.iron, X + (doorH(x, y) ? b * .2 : 0), 0, Z + (doorH(x, y) ? 0 : b * .2), .05, WALL_H, .05);
    else if (k >= 35 && k <= 38) { L.floor.pop(); L.water.push({ x: X, z: Z }); L.waterBed.push({ x: X, y: -0.3, z: Z, sy: .08, c: .6 }); mesh(unitBox, M.wood, X, k >= 37 ? 0 : -0.02, Z, k >= 37 ? .2 : .96, k >= 37 ? WALL_H : .08, k >= 37 ? .96 : .96); }
  }
  instanced(unitBox, M.floor, L.floor);
  instanced(unitBox, M.dirt, L.corr);
  instanced(unitBox, M.cave, L.cave);
  instanced(unitBox, M.ice, L.ice);
  instanced(unitBox, M.rockTop, L.waterBed);
  instanced(unitBox, M.rockSide, L.crust);
  instanced(unitBox, [M.rockSide, M.rockSide, M.rockTop, M.rockTop, M.rockSide, M.rockSide], L.rock);
  instanced(unitBox, M.rockSide, L.peb);
  for (const k in walls) instanced(unitBox, WALL_THEMES[k], walls[k]);
  instanced(unitBox, M.stone, caps);
  surface(L.water, M.water, -0.1);
  surface(L.lava, M.lava, -0.16);
  for (const s of lightSpots) if (s.kind === 'candle' && !s.f) { addFlame(s.x, s.y - .1, s.z, .14); s.f = flames[flames.length - 1]; }
  pickLights(true);
}
function surface(list, mat, yy) {
  if (!list.length) return;
  const m = new THREE.InstancedMesh(flatPlane, mat, list.length); m.receiveShadow = mat !== M.lava;
  list.forEach((it, i) => { mats4.makeTranslation(it.x, yy, it.z); m.setMatrixAt(i, mats4); });
  board.add(m);
}
function doorH(x, y) { return isWallT(at(x - 1, y)) || isWallT(at(x + 1, y)); }
function addDoor(x, y, k) {
  // 12 doorway, 13 open door (vertical wall), 14 open door (horizontal wall), 15/16 closed
  const X = wx(x), Z = wz(y), horiz = k === 14 || k === 16 || (k === 12 && doorH(x, y));
  mesh(unitBox, M.wallSide, X, 0.6, Z, horiz ? 1 : .9, WALL_H - 0.6, horiz ? .9 : 1);
  mesh(unitBox, M.stone, X, WALL_H, Z, 1.04, .07, 1.04);
  if (k === 12) return;
  const open = k === 13 || k === 14;
  const g = new THREE.Group(); board.add(g);
  const p = new THREE.Mesh(unitBox, M.wood); p.castShadow = p.receiveShadow = true; p.scale.set(.86, .6, .1); p.position.set(.43, 0, 0); g.add(p);
  const ring = new THREE.Mesh(new THREE.BoxGeometry(.06, .06, .14), M.stone); ring.position.set(.72, .3, 0); g.add(ring);
  g.position.set(X - (horiz ? .43 : 0), 0, Z - (horiz ? 0 : .43));
  g.rotation.y = (horiz ? 0 : -Math.PI / 2) + (open ? Math.PI / 2 * .92 : 0);
}
function addStairs(X, Z, up, ladder) {
  if (ladder) {
    for (const dx of [-.22, .22]) mesh(unitBox, M.wood, X + dx, up ? 0 : -0.25, Z, .05, up ? 1.1 : .3, .05);
    for (let i = 0; i < (up ? 5 : 1); i++) mesh(unitBox, M.wood, X, .15 + i * .2, Z, .44, .04, .04);
    if (!up) mesh(new THREE.BoxGeometry(.7, .02, .7), M.black, X, .005, Z);
    return;
  }
  if (up) { for (let i = 0; i < 4; i++) mesh(unitBox, M.stone, X, 0, Z + .3 - i * .2, .8, .12 * (i + 1), .2); return; }
  mesh(new THREE.BoxGeometry(.78, .02, .78), M.black, X, .005, Z);
  for (let i = 0; i < 3; i++) { const k = 1 - i * .3; mesh(new THREE.BoxGeometry(.7, .03, .2), lam(capTex, { color: new THREE.Color(k, k, k) }), X, .01, Z - .25 + i * .2); }
}
function addFountain(X, Z) {
  mesh(new THREE.CylinderGeometry(.42, .46, .22, 10), M.stone, X, .11, Z);
  mesh(new THREE.CylinderGeometry(.36, .36, .02, 10), lam(null, { color: 0x3a7fd0, emissive: 0x1d4fa0, emissiveIntensity: .8 }), X, .21, Z);
  mesh(new THREE.CylinderGeometry(.06, .09, .42, 6), M.stone, X, .3, Z);
  mesh(new THREE.CylinderGeometry(.16, .08, .08, 8), M.stone, X, .52, Z);
  fountainSpots.push({ x: X, z: Z }); lightSpots.push({ kind: 'fountain', x: X, y: .6, z: Z });
}
function addAltar(X, Z) {
  mesh(unitBox, M.stone, X, 0, Z, .82, .42, .56);
  mesh(unitBox, M.cloth, X, .42, Z, .84, .03, .3);
  for (const dx of [-.28, .28]) { mesh(new THREE.CylinderGeometry(.03, .03, .14, 5), M.candle, X + dx, .5, Z); lightSpots.push({ kind: 'candle', x: X + dx, y: .72, z: Z }); }
}
function addTree(X, Z, j) {
  mesh(unitBox, M.bark, X, 0, Z, .14, .5, .14);
  const crown = new THREE.IcosahedronGeometry(.38, 0);
  mesh(crown, M.leaf, X, .7, Z, 1, 1.1, 1, j * 3);
  mesh(crown, M.leaf, X + .12, .95, Z - .05, .7, .8, .7, j * 5);
}

// ---------- lights near the player ----------
let lightTimer = 0;
function pickLights(force) {
  if (!force && lightTimer > 0) return; lightTimer = .3;
  const pxw = player.x >= 0 ? wx(player.x) : 0, pzw = player.y >= 0 ? wz(player.y) : 0;
  const near = lightSpots.map(s => ({ s, d: (s.x - pxw) ** 2 + (s.z - pzw) ** 2 })).filter(a => a.d < 15 * 15).sort((a, b) => a.d - b.d);
  for (let i = 0; i < LIGHTS; i++) {
    const L = lightPool[i], a = near[i];
    if (!a) { L.intensity = 0; L.userData.base = 0; continue; }
    const K = LIGHT_KIND[a.s.kind];
    L.color.setHex(K.color); L.distance = K.d; L.decay = K.decay; L.position.set(a.s.x, a.s.y, a.s.z);
    L.userData.base = K.i; L.userData.ph = hash(i, 3) * 9; L.userData.f = a.s.f;
  }
}

// ---------- sprites: the game's tiles standing on the board ----------
const tileImg = new Image();
tileImg.src = '/tiles.png';
await tileImg.decode().catch(() => Bridge.log('tiles.png did not load'));
const TPR = Math.max(1, Math.floor(tileImg.width / 32)), TROWS = Math.max(1, Math.floor(tileImg.height / 32));
const sheet = document.createElement('canvas'); sheet.width = tileImg.width || 32; sheet.height = tileImg.height || 32;
{
  const g = sheet.getContext('2d'); if (tileImg.width) g.drawImage(tileImg, 0, 0);
  // the tile background colour becomes transparent, so things stand on the board
  try {
    const d = g.getImageData(0, 0, sheet.width, sheet.height), a = d.data;
    for (let i = 0; i < a.length; i += 4) {
      const tile = Math.floor(i / 4 / sheet.width / 32) * TPR + Math.floor((i / 4 % sheet.width) / 32);
      if ((a[i] === 71 && a[i + 1] === 108 && a[i + 2] === 108) || (tile >= TO && a[i] + a[i + 1] + a[i + 2] < 12)) a[i + 3] = 0;
    }
    g.putImageData(d, 0, 0);
  } catch (e) { Bridge.log('tile sheet: ' + e); }
}
const sheetTex = new THREE.CanvasTexture(sheet);
sheetTex.colorSpace = THREE.SRGBColorSpace; sheetTex.magFilter = sheetTex.minFilter = THREE.NearestFilter; sheetTex.generateMipmaps = false;
const geoCache = new Map();
function tileGeo(id, flat) {
  const key = id * 2 + (flat ? 1 : 0);
  if (geoCache.has(key)) return geoCache.get(key);
  const cx = id % TPR, cy = Math.floor(id / TPR);
  const g = new THREE.PlaneGeometry(1, 1); if (!flat) g.translate(0, .5, 0); else g.rotateX(-Math.PI / 2);
  const e = .5 / sheet.width;
  const u0 = cx / TPR + e, u1 = (cx + 1) / TPR - e, v1 = 1 - cy / TROWS - e, v0 = 1 - (cy + 1) / TROWS + e;
  const uv = g.attributes.uv; uv.setXY(0, u0, v1); uv.setXY(1, u1, v1); uv.setXY(2, u0, v0); uv.setXY(3, u1, v0);
  geoCache.set(key, g); return g;
}
const spriteMat = new THREE.MeshLambertMaterial({ map: sheetTex, alphaTest: .5, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: sheetTex, emissiveIntensity: .14 });
const fxMat = new THREE.MeshBasicMaterial({ map: sheetTex, alphaTest: .5, side: THREE.DoubleSide });
const decalMat = new THREE.MeshLambertMaterial({ map: sheetTex, alphaTest: .5 });
const depthMat = new THREE.MeshDepthMaterial({ map: sheetTex, alphaTest: .5, depthPacking: THREE.RGBADepthPacking });
const distMat = new THREE.MeshDistanceMaterial({ map: sheetTex, alphaTest: .5 });
const blobGeo = new THREE.CircleGeometry(.3, 12); blobGeo.rotateX(-Math.PI / 2);
const blobMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .45, depthWrite: false });
const boulderGeo = (() => { const g = new THREE.IcosahedronGeometry(.42, 1); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = .85 + Math.abs(Math.sin(i * 12.3)) * .25; p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * .9, p.getZ(i) * k); } g.computeVertexNormals(); return g; })();
const boulderMat = lam(rockSide, { color: 0xb0aaa0, flatShading: true });

const slots = new Map(); // square -> { mon, obj, fx, trap, blob, pop }
function slot(i) { let s = slots.get(i); if (!s) { s = { pop: 0 }; slots.set(i, s); } return s; }
function setPart(s, key, id, make) {
  const cur = s[key];
  if (id < 0) { if (cur) { scene.remove(cur.m); s[key] = null; } return; }
  if (cur && cur.id === id) return;
  if (cur) scene.remove(cur.m);
  const m = make(id); scene.add(m); s[key] = { id, m }; s.pop = 1;
}
function makeStanding(id) {
  const m = new THREE.Mesh(tileGeo(id), spriteMat); m.rotation.order = 'YXZ';
  m.castShadow = true; m.customDepthMaterial = depthMat; m.customDistanceMaterial = distMat; return m;
}
function updateSprites() {
  for (const i of spritesDirty) {
    const s = slot(i), x = i % COLS, y = (i / COLS) | 0;
    const t = terrain[i], trap = t >= 0 && kindOf(t) === 'trap' ? t : -1;
    setPart(s, 'trap', trap, id => { const m = new THREE.Mesh(tileGeo(id, true), decalMat); m.scale.setScalar(.8); m.receiveShadow = true; return m; });
    const mon = monAt[i], obj = mon >= 0 ? -1 : objAt[i];
    setPart(s, 'mon', mon, makeStanding);
    setPart(s, 'obj', obj, id => id === BOULDER ? (() => { const m = new THREE.Mesh(boulderGeo, boulderMat); m.castShadow = m.receiveShadow = true; return m; })() : makeStanding(id));
    setPart(s, 'fx', fxAt[i], id => new THREE.Mesh(tileGeo(id), fxMat));
    const wantBlob = !!(s.mon || (s.obj && s.obj.id !== BOULDER));
    if (wantBlob && !s.blob) { s.blob = new THREE.Mesh(blobGeo, blobMat); scene.add(s.blob); }
    if (!wantBlob && s.blob) { scene.remove(s.blob); s.blob = null; }
    const X = wx(x), Z = wz(y);
    if (s.trap) s.trap.m.position.set(X, .012, Z);
    if (s.blob) { s.blob.position.set(X, .012, Z); s.blob.scale.setScalar(s.mon ? 1 : .7); }
    if (s.obj) { s.obj.m.position.set(X, s.obj.id === BOULDER ? .34 : 0, Z); if (s.obj.id !== BOULDER) s.obj.m.scale.setScalar(.62); }
    if (s.mon) s.mon.m.position.set(X, .02, Z);
    if (s.fx) s.fx.m.position.set(X, .1, Z);
    if (!s.mon && !s.obj && !s.fx && !s.trap && !s.blob) slots.delete(i);
  }
  spritesDirty.clear();
}

// ---------- particles ----------
const NP = 320;
const pGeo = new THREE.BufferGeometry();
const pPos = new Float32Array(NP * 3), pCol = new Float32Array(NP * 3), pSize = new Float32Array(NP);
pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3)); pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3)); pGeo.setAttribute('size', new THREE.BufferAttribute(pSize, 1));
const pMat = new THREE.ShaderMaterial({
  uniforms: { uScale: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: 'attribute float size; attribute vec3 color; varying vec3 vC; uniform float uScale; void main(){ vC = color; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = max(1.0, size * uScale); }',
  fragmentShader: 'varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.0); }',
});
const points = new THREE.Points(pGeo, pMat); points.frustumCulled = false; scene.add(points);
const parts = [];
function spawnNear(list, make) {
  if (!list.length || parts.length >= NP) return;
  const pxw = wx(Math.max(0, player.x)), pzw = wz(Math.max(0, player.y));
  for (let n = 0; n < 4; n++) { const s = list[(rnd() * list.length) | 0]; if ((s.x - pxw) ** 2 + (s.z - pzw) ** 2 < 14 * 14) { parts.push(make(s)); return; } }
}
function stepParts(dt) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i]; p.t += dt; if (p.t > p.life) { parts.splice(i, 1); continue; }
    p.vy -= (p.grav || 0) * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
  }
  for (let i = 0; i < NP; i++) {
    const p = parts[i];
    if (!p) { pSize[i] = 0; pPos[i * 3 + 1] = -99; continue; }
    const f = Math.sin(Math.PI * Math.min(1, p.t / p.life));
    pPos[i * 3] = p.x; pPos[i * 3 + 1] = p.y; pPos[i * 3 + 2] = p.z;
    pCol[i * 3] = p.r * f; pCol[i * 3 + 1] = p.g * f; pCol[i * 3 + 2] = p.b * f; pSize[i] = p.sz;
  }
  pGeo.attributes.position.needsUpdate = pGeo.attributes.color.needsUpdate = pGeo.attributes.size.needsUpdate = true;
}

// ---------- tap marker and cursor ----------
const ringGeo = new THREE.RingGeometry(.36, .46, 4, 1, Math.PI / 4); ringGeo.rotateX(-Math.PI / 2);
const tapRing = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffd28a, transparent: true, opacity: 0, depthWrite: false }));
tapRing.scale.setScalar(1.35); scene.add(tapRing);
const cursorRing = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0x9fe0ff, transparent: true, opacity: .9, depthWrite: false }));
cursorRing.scale.setScalar(1.35); cursorRing.visible = false; scene.add(cursorRing);
let tapFade = 0;

// ---------- post-processing ----------
let rt = null;
const post = new THREE.ShaderMaterial({
  uniforms: { tColor: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uFocus: { value: .5 }, uTime: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `
precision highp float;
varying vec2 vUv; uniform sampler2D tColor; uniform vec2 uRes; uniform float uFocus; uniform float uTime;
float bayer2(vec2 a){ a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
float bayer4(vec2 a){ return bayer2(0.5 * a) * 0.25 + bayer2(a); }
float bayer8(vec2 a){ return bayer4(0.5 * a) * 0.25 + bayer2(a); }
float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec3 tonemap(vec3 c){ c = max(c, 0.0); vec3 x = c * 1.15; return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
void main(){
  vec2 px = 1.0 / uRes;
  float d = abs(vUv.y - uFocus);
  float r = smoothstep(0.18, 0.62, d) * 3.0;
  vec3 c = texture2D(tColor, vUv).rgb;
  if (r > 0.05) {
    vec3 acc = c; float w = 1.0;
    for (int i = 0; i < 12; i++) {
      float a = float(i) * 2.39996; float rr = r * sqrt((float(i) + 0.5) / 12.0);
      acc += texture2D(tColor, vUv + vec2(cos(a), sin(a)) * rr * px).rgb; w += 1.0;
    }
    c = acc / w;
  }
  c = tonemap(c);
  c = pow(c, vec3(1.0 / 2.2));
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(c * vec3(0.86, 0.94, 1.12), c * vec3(1.08, 1.0, 0.88), smoothstep(0.08, 0.55, l));
  vec2 q = vUv - 0.5; c *= 1.0 - dot(q * vec2(1.1, 1.3), q * vec2(1.1, 1.3)) * 1.0;
  c += (hash(gl_FragCoord.xy + fract(uTime) * 97.0) - 0.5) * 0.03;
  float levels = 22.0;
  c = floor(c * levels + bayer8(gl_FragCoord.xy)) / levels;
  gl_FragColor = vec4(c, 1.0);
}`,
  depthTest: false, depthWrite: false,
});
const fsScene = new THREE.Scene(), fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
{ const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2)); const m = new THREE.Mesh(g, post); m.frustumCulled = false; fsScene.add(m); }

// ---------- camera ----------
let savedYaw = 0.62; try { const v = parseFloat(localStorage.getItem('yaw')); if (isFinite(v)) savedYaw = v; } catch (e) {}
let savedZoom = 6.2; try { const v = parseFloat(localStorage.getItem('zoom')); if (isFinite(v)) savedZoom = v; } catch (e) {}
const view = { yaw: savedYaw, yawT: savedYaw, pitch: 0.72, zoom: savedZoom, zoomT: savedZoom, tx: 0, tz: 0, follow: true };
let cssW = 1, cssH = 1, fxOn = null;
function resize() {
  cssW = Math.max(1, window.innerWidth); cssH = Math.max(1, window.innerHeight);
  fxOn = filters;
  renderer.toneMapping = fxOn ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
  scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => m.needsUpdate = true); });
  if (fxOn) {
    const ih = Math.round(Math.min(560, Math.max(300, cssH * .62))), iw = Math.max(1, Math.round(ih * cssW / cssH));
    renderer.setSize(iw, ih, false);
    if (!rt) rt = new THREE.WebGLRenderTarget(iw, ih, { type: (renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float')) ? THREE.HalfFloatType : THREE.UnsignedByteType, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
    rt.setSize(iw, ih); post.uniforms.uRes.value.set(iw, ih); pMat.uniforms.uScale.value = ih / 420;
    canvas.style.imageRendering = 'pixelated';
  } else {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    renderer.setSize(Math.round(cssW * dpr), Math.round(cssH * dpr), false); pMat.uniforms.uScale.value = cssH * dpr / 420;
    canvas.style.imageRendering = 'auto';
  }
}
window.addEventListener('resize', resize);
const aspectK = () => (cssW / cssH < 1 ? 1.25 : .72);
function placeCamera() {
  const a = cssW / cssH, h = view.zoom * aspectK();
  cam.left = -h * a; cam.right = h * a; cam.top = h; cam.bottom = -h; cam.updateProjectionMatrix();
  const cp = Math.cos(view.pitch), d = 60;
  cam.position.set(view.tx + Math.sin(view.yaw) * cp * d, Math.sin(view.pitch) * d, view.tz + Math.cos(view.yaw) * cp * d);
  cam.lookAt(view.tx, 0, view.tz);
}
const clampZ = z => Math.max(2.6, Math.min(14, z));
function remember() { try { localStorage.setItem('yaw', String(view.yawT)); localStorage.setItem('zoom', String(view.zoomT)); } catch (e) {} }

// ---------- the action wheel ----------
const wheel = initRadial({ terrain, objAt, monAt, special, player: () => player, kindOf, COLS, ROWS, bridge: Bridge });

// ---------- input ----------
const ptrs = new Map(); let drag = null, pinch = null, pressTimer = null;
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
function pickCell(cx, cy) {
  ndc.set(cx / cssW * 2 - 1, -(cy / cssH) * 2 + 1); ray.setFromCamera(ndc, cam);
  if (!ray.ray.intersectPlane(plane, hit)) return null;
  const x = Math.floor(hit.x + COLS / 2), y = Math.floor(hit.z + ROWS / 2);
  return x >= 0 && y >= 0 && x < COLS && y < ROWS ? [x, y] : null;
}
function sendTap(cx, cy, long) {
  const c = pickCell(cx, cy); if (!c) return;
  tapRing.position.set(wx(c[0]), .03, wz(c[1])); tapFade = 1;
  Bridge.tap(c[0], c[1], !!long);
}
canvas.addEventListener('pointerdown', e => {
  canvas.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (ptrs.size === 1) {
    drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false, long: false };
    clearTimeout(pressTimer);
    pressTimer = setTimeout(() => { if (drag && !drag.moved && ptrs.size === 1) { const c = pickCell(drag.sx, drag.sy); if (!c) return; drag.long = true; tapRing.position.set(wx(c[0]), .03, wz(c[1])); tapFade = 1; if (navigator.vibrate) try { navigator.vibrate(12); } catch (e) {} wheel.open(c[0], c[1], drag.sx, drag.sy, true); } }, 420);
  }
  if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: view.zoomT }; drag = null; clearTimeout(pressTimer); }
});
canvas.addEventListener('pointermove', e => {
  if (!ptrs.has(e.pointerId)) return; ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && ptrs.size === 2) { const [a, b] = [...ptrs.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); view.zoomT = view.zoom = clampZ(pinch.z * pinch.d / Math.max(20, d)); return; }
  if (drag && drag.long) { wheel.track(e.clientX, e.clientY, false); return; }
  if (!drag) return;
  if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 10) { drag.moved = true; clearTimeout(pressTimer); }
  if (drag.moved) {
    const k = view.zoom * 2 / cssH * aspectK(), dx = (e.clientX - drag.x) * k, dy = (e.clientY - drag.y) * k / Math.sin(view.pitch);
    const c = Math.cos(view.yaw), s = Math.sin(view.yaw);
    view.tx -= dx * c + dy * s; view.tz -= -dx * s + dy * c; view.follow = false;
    view.tx = Math.max(-COLS / 2, Math.min(COLS / 2, view.tx)); view.tz = Math.max(-ROWS / 2, Math.min(ROWS / 2, view.tz));
  }
  drag.x = e.clientX; drag.y = e.clientY;
});
canvas.addEventListener('pointerup', e => {
  clearTimeout(pressTimer);
  if (drag && drag.long) wheel.track(e.clientX, e.clientY, true);
  else if (drag && !drag.moved && ptrs.size === 1) sendTap(e.clientX, e.clientY, false);
  ptrs.delete(e.pointerId); if (ptrs.size < 2) { if (pinch) remember(); pinch = null; } if (ptrs.size === 0) drag = null;
});
canvas.addEventListener('pointercancel', e => { clearTimeout(pressTimer); ptrs.delete(e.pointerId); drag = null; pinch = null; });
canvas.addEventListener('wheel', e => { e.preventDefault(); view.zoomT = clampZ(view.zoomT * (e.deltaY > 0 ? 1.12 : 1 / 1.12)); remember(); }, { passive: false });
const btn = (id, f) => document.getElementById(id).addEventListener('click', e => { e.stopPropagation(); f(); });
btn('zIn', () => { view.zoomT = clampZ(view.zoomT / 1.25); remember(); });
btn('zOut', () => { view.zoomT = clampZ(view.zoomT * 1.25); remember(); });
btn('rotL', () => { view.yawT += Math.PI / 2; remember(); });
btn('rotR', () => { view.yawT -= Math.PI / 2; remember(); });
btn('home', () => { view.follow = true; });
btn('kbd', () => Bridge.ui('keyboard'));
btn('menu', () => Bridge.ui('menu'));

// ---------- game feed ----------
window.D = {
  full(s) {
    const a = s.split(';');
    terrain.fill(-1); objAt.fill(-1); monAt.fill(-1); fxAt.fill(-1);
    for (const sl of slots.values()) for (const k of ['mon', 'obj', 'fx', 'trap', 'blob']) if (sl[k]) scene.remove(sl[k].m || sl[k]);
    slots.clear();
    for (let i = 0; i < N && i < a.length; i++) { if (!a[i]) continue; const [t, sp] = a[i].split(','); putSquare(i, +t, +sp || 0); }
    terrainDirty = true;
  },
  put(s) {
    for (const e of s.split(';')) { if (!e) continue; const [x, y, t, sp] = e.split(',').map(Number); if (x >= 0 && y >= 0 && x < COLS && y < ROWS) putSquare(y * COLS + x, t, sp || 0); }
  },
  state(pxv, pyv, cx, cy, con, fx) {
    if (pxv !== player.x || pyv !== player.y) {
      const first = player.x < 0;
      player.x = pxv; player.y = pyv; view.follow = true; lightTimer = 0;
      if (first && pxv >= 0) { view.tx = wx(pxv); view.tz = wz(pyv); }
    }
    cursor.x = cx; cursor.y = cy; cursor.on = !!con;
    if (!!fx !== filters) { filters = !!fx; resize(); }
  },
};

// ---------- main loop ----------
const clock = new THREE.Clock(); let time = 0, emberT = 0, rebuildT = 0;
const proj = new THREE.Vector3();
function frame() {
  const dt = Math.min(.05, clock.getDelta()); time += dt; rebuildT -= dt; lightTimer -= dt;
  if (terrainDirty && rebuildT <= 0) { terrainDirty = false; rebuildT = .08; rebuild(); for (let i = 0; i < N; i++) if (terrain[i] >= 0 && kindOf(terrain[i]) === 'trap') spritesDirty.add(i); }
  if (spritesDirty.size) updateSprites();
  pickLights(false);
  // sprites face the camera and bob a little
  for (const [i, s] of slots) {
    s.pop = Math.max(0, s.pop - dt * 5);
    const lift = Math.sin(s.pop * Math.PI) * .12;
    if (s.mon) { s.mon.m.rotation.set(-view.pitch * .55, view.yaw, 0); s.mon.m.position.y = .02 + lift + Math.max(0, Math.sin(time * 3 + i)) * .025; s.mon.m.scale.setScalar(.92); }
    if (s.obj && s.obj.id !== BOULDER) s.obj.m.rotation.set(-view.pitch * .55, view.yaw, 0);
    if (s.fx) { s.fx.m.rotation.set(-view.pitch * .55, view.yaw, 0); }
  }
  const pxw = player.x >= 0 ? wx(player.x) : 0, pzw = player.y >= 0 ? wz(player.y) : 0;
  lamp.position.set(pxw, .95, pzw); lamp.intensity = player.x >= 0 ? 2.6 * (1 + Math.sin(time * 7) * .03) : 0;
  for (let k = 0; k < LIGHTS; k++) {
    const L = lightPool[k], u = L.userData; if (!u.base) continue;
    const n = Math.sin(time * 9 + u.ph) * .5 + Math.sin(time * 23.7 + u.ph * 2) * .3 + Math.sin(time * 4.1 + u.ph) * .2;
    L.intensity = u.base * (1 + n * .14);
  }
  for (const f of flames) { const n = Math.sin(time * 9 + f.ph) * .5 + Math.sin(time * 23.7 + f.ph * 2) * .3; f.s.scale.setScalar(f.base * (1 + n * .12)); }
  emberT += dt;
  while (emberT > .07) {
    emberT -= .07;
    spawnNear(flames.map(f => ({ x: f.s.position.x, y: f.s.position.y, z: f.s.position.z })), s => ({ x: s.x, y: s.y, z: s.z, vx: (rnd() - .5) * .2, vy: .5 + rnd() * .4, vz: (rnd() - .5) * .2, life: 1 + rnd(), t: 0, r: 1, g: .55, b: .2, sz: 1 }));
    spawnNear(lavaSpots, s => ({ x: s.x + (rnd() - .5) * .8, y: -0.1, z: s.z + (rnd() - .5) * .8, vx: (rnd() - .5) * .15, vy: .4 + rnd() * .7, vz: (rnd() - .5) * .15, life: 1.2 + rnd(), t: 0, r: 1, g: .45 + rnd() * .3, b: .1, sz: rnd() < .2 ? 2 : 1 }));
    spawnNear(fountainSpots, s => { const a = rnd() * 6.28; return { x: s.x, y: .58, z: s.z, vx: Math.cos(a) * .35, vy: .7 + rnd() * .3, vz: Math.sin(a) * .35, life: .7, t: 0, r: .4, g: .65, b: 1, sz: 1, grav: 2.4 }; });
  }
  stepParts(dt);
  waterTex.offset.set(time * .03, time * .05); lavaTex.offset.set(time * .01, time * .035);
  tapFade = Math.max(0, tapFade - dt * 2.5); tapRing.material.opacity = tapFade * .9; tapRing.visible = tapFade > 0;
  cursorRing.visible = cursor.on && cursor.x >= 0;
  if (cursorRing.visible) { cursorRing.position.set(wx(cursor.x), .04, wz(cursor.y)); cursorRing.material.opacity = .6 + Math.sin(time * 6) * .3; }
  // camera
  view.yaw += (view.yawT - view.yaw) * Math.min(1, dt * 7); view.zoom += (view.zoomT - view.zoom) * Math.min(1, dt * 9);
  if (view.follow && player.x >= 0) { view.tx += (pxw - view.tx) * Math.min(1, dt * 5); view.tz += (pzw - view.tz) * Math.min(1, dt * 5); }
  placeCamera();
  if (fxOn) {
    proj.set(pxw, .5, pzw).project(cam); post.uniforms.uFocus.value = Math.min(.9, Math.max(.1, proj.y * .5 + .5)); post.uniforms.uTime.value = time;
    renderer.setRenderTarget(rt); renderer.render(scene, cam);
    post.uniforms.tColor.value = rt.texture; renderer.setRenderTarget(null); renderer.render(fsScene, fsCam);
  } else {
    renderer.setRenderTarget(null); renderer.render(scene, cam);
  }
  requestAnimationFrame(frame);
}
resize(); placeCamera(); frame();
Bridge.ready();
