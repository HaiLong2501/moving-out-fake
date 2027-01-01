// Luật chơi (không phụ thuộc đồ hoạ). Toạ độ theo pixel: 1 ô = 40px, y = hướng sâu.
const T = 40, COLS = 24, ROWS = 15, SPD = 180;
// '#' tường, '.' sàn, ' ' cỏ, 'T' vùng xe tải, 1/2 chỗ xuất phát, b thùng, l đèn, S sofa, R tủ lạnh
const LEVELS = [
  { par: 75, map: [
    "########################",
    "#......#.....#         #",
    "#..b...#..l..#         #",
    "#......#.....#  TTTTT  #",
    "#...S.......b.  TTTTT  #",
    "#......#.....#  TTTTT  #",
    "###.####.....#  TTTTT  #",
    "#......#######         #",
    "#..R...#....b#         #",
    "#.1....#.....#         #",
    "#...2.........         #",
    "#..b...#..l..#         #",
    "#......#.....#         #",
    "#......#.....#         #",
    "########################"]},
  { par: 90, map: [
    "########################",
    "#.....#......#.........#",
    "#..l..#..b...#...R.....#",
    "#.....#......#.........#",
    "#..b.....S.......l.....#",
    "#.....#......#.........#",
    "##.#####...######.######",
    "#                      #",
    "#   1            2     #",
    "#                      #",
    "#  TTTTTT      b       #",
    "#  TTTTTT              #",
    "#  TTTTTT              #",
    "#                      #",
    "########################"]},
];
const KINDS = {
  b: { w: 30, h: 30 },
  l: { w: 24, h: 24, fragile: true },
  S: { w: 80, h: 36, heavy: true },
  R: { w: 34, h: 34, heavy: true },
};
const P_KEYS = [
  { u: 'KeyW', d: 'KeyS', l: 'KeyA', r: 'KeyD', g: 'KeyE', t: 'KeyQ' },
  { u: 'ArrowUp', d: 'ArrowDown', l: 'ArrowLeft', r: 'ArrowRight', g: 'Enter', t: 'ShiftRight' },
];

let lv = 0, levelSeq = 0, map, items, players, truck, time, broken, stars, state = 'title';
const down = {};

function load(i) {
  lv = i; levelSeq++; items = []; players = []; time = 0; broken = 0; state = 'play';
  map = LEVELS[i].map.map((row, y) => {
    if (row.length !== COLS) throw Error(`Màn ${i + 1}, hàng ${y} dài ${row.length}`);
    const out = [];
    [...row].forEach((c, x) => {
      const cx = x * T + T / 2, cy = y * T + T / 2;
      if (KINDS[c]) items.push({ ...KINDS[c], kind: c, x: cx, y: cy, vx: 0, vy: 0, holders: [] });
      else if (c === '1' || c === '2')
        players[c - 1] = { id: c - 1, x: cx, y: cy, w: 26, h: 26, fx: 0, fy: 1, ix: 0, iy: 0, hold: null, keys: P_KEYS[c - 1] };
      else { out.push(c); return; }
      out.push(out[x - 1] === '#' ? '.' : out[x - 1]); // ô dưới đồ vật lấy nền của ô bên trái
    });
    return out;
  });
  let x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0;
  map.forEach((r, y) => r.forEach((c, x) => {
    if (c === 'T') { x0 = Math.min(x0, x * T); y0 = Math.min(y0, y * T); x1 = Math.max(x1, x * T + T); y1 = Math.max(y1, y * T + T); }
  }));
  truck = { x0, y0, x1, y1 };
}

const solid = (tx, ty) => tx < 0 || ty < 0 || tx >= COLS || ty >= ROWS || map[ty][tx] === '#';
function blocked(b, dx, dy) {
  const x0 = Math.floor((b.x + dx - b.w / 2) / T), x1 = Math.floor((b.x + dx + b.w / 2 - 0.01) / T);
  const y0 = Math.floor((b.y + dy - b.h / 2) / T), y1 = Math.floor((b.y + dy + b.h / 2 - 0.01) / T);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (solid(tx, ty)) return true;
  return false;
}
const overlap = (a, dx, dy, o) => Math.abs(a.x + dx - o.x) * 2 < a.w + o.w && Math.abs(a.y + dy - o.y) * 2 < a.h + o.h;
// Vật cản là người/đồ khác ngoài nhóm. Bỏ qua vật đang chồng sẵn (vd vừa thả đồ) để hai bên tách ra được.
function hitBody(b, dx, dy, group) {
  for (const o of [...players, ...items])
    if (!group.includes(o) && !o.done && !o.broken && overlap(b, dx, dy, o) && !overlap(b, 0, 0, o)) return o;
  return null;
}
const pushable = o => items.includes(o) && !o.heavy && !o.holders.length;
// Bước cả nhóm đi (dx,dy); đồ nhẹ đang nằm tự do bị đẩy theo (chỉ 1 tầng, đồ bị đẩy không đẩy tiếp).
function step(bodies, dx, dy, canPush) {
  if (bodies.some(b => blocked(b, dx, dy))) return false;
  for (const b of bodies) {
    const o = hitBody(b, dx, dy, bodies);
    if (o && !(canPush && pushable(o) && step([o], dx, dy, false))) return false;
  }
  bodies.forEach(b => { b.x += dx; b.y += dy; });
  return true;
}
// Di chuyển cả nhóm (đồ vật + người khiêng) cùng nhau, từng trục. Trả về [đụng x, đụng y].
// canPush=false cho đồ đang bay: đụng vật là va chạm (nảy/vỡ), không đẩy.
function move(bodies, dx, dy, canPush = true) {
  const hx = !!dx && !step(bodies, dx, 0, canPush);
  const hy = !!dy && !step(bodies, 0, dy, canPush);
  return [hx, hy];
}

function dir(p) {
  const k = p.keys;
  const x = (down[k.r] ? 1 : 0) - (down[k.l] ? 1 : 0), y = (down[k.d] ? 1 : 0) - (down[k.u] ? 1 : 0);
  const m = Math.hypot(x, y) || 1;
  return [x / m, y / m];
}
const inTruck = it => it.x > truck.x0 && it.x < truck.x1 && it.y > truck.y0 && it.y < truck.y1;

function release(p) {
  const it = p.hold;
  it.holders = it.holders.filter(h => h !== p);
  p.hold = null;
  return it;
}
function grab(p) {
  if (p.hold) return release(p);
  let best = null, bd = 1e9;
  for (const it of items) {
    if (it.done || it.broken || (!it.heavy && it.holders.length)) continue;
    const gx = Math.abs(p.x - it.x) - (p.w + it.w) / 2, gy = Math.abs(p.y - it.y) - (p.h + it.h) / 2;
    const d = Math.max(gx, gy);
    if (d < 14 && d < bd) { bd = d; best = it; }
  }
  if (best) { best.holders.push(p); p.hold = best; best.vx = best.vy = 0; }
}
function throwIt(p) {
  const it = p.hold;
  if (!it || it.heavy || it.holders.length > 1) return;
  release(p);
  it.vx = p.fx * 560; it.vy = p.fy * 560;
}
// Đồ nhẹ đang cầm luôn ở trước mặt. Đồ nhẹ tự do chắn chỗ thì bị đẩy ra theo hướng nhìn;
// tường/người/đồ nặng chắn thì giữ chỗ cũ tới khi chỗ trước mặt trống.
function placeInFront(it, p) {
  const r = (p.w + it.w) / 2 + 2, dx = p.x + p.fx * r - it.x, dy = p.y + p.fy * r - it.y;
  if ((!dx && !dy) || blocked(it, dx, dy)) return;
  const ghost = { ...it, x: it.x + dx, y: it.y + dy };
  let o;
  while ((o = hitBody(it, dx, dy, [it, p]))) {
    if (!pushable(o)) return;
    for (let k = 0; k < 12 && overlap(ghost, 0, 0, o); k++) if (!step([o], p.fx * 4, p.fy * 4, false)) return;
    if (overlap(ghost, 0, 0, o)) return;
  }
  it.x += dx; it.y += dy;
}
function impact(it, v) {
  if (it.fragile && !it.broken && Math.abs(v) > 250) { it.broken = true; broken++; }
}

function update(dt) {
  time += dt;
  for (const p of players) {
    [p.ix, p.iy] = dir(p);
    if (p.ix || p.iy) { p.fx = p.ix; p.fy = p.iy; }
    if (!p.hold) move([p], p.ix * SPD * dt, p.iy * SPD * dt);
  }
  for (const it of items) {
    if (it.done || it.broken) continue;
    const n = it.holders.length;
    if (n) {
      let ax = 0, ay = 0;
      it.holders.forEach(p => { ax += p.ix; ay += p.iy; });
      // đồ nặng: 1 người chỉ lết được, 2 người mới đi nhanh; kéo ngược chiều thì đứng im
      const f = (!it.heavy ? 0.9 : n >= 2 ? 0.8 : 0.2) * SPD * dt / n;
      move([it, ...it.holders], ax * f, ay * f);
      if (n === 1 && !it.heavy) placeInFront(it, it.holders[0]);
    } else if (it.vx || it.vy) {
      for (let s = 0; s < 4 && !it.broken; s++) {
        const [hx, hy] = move([it], it.vx * dt / 4, it.vy * dt / 4, false);
        if (hx) { impact(it, it.vx); it.vx *= -0.3; }
        if (hy) { impact(it, it.vy); it.vy *= -0.3; }
      }
      const fr = Math.exp(-3 * dt);
      it.vx *= fr; it.vy *= fr;
      if (Math.hypot(it.vx, it.vy) < 5) it.vx = it.vy = 0;
    }
    if (!n && !it.broken && Math.hypot(it.vx, it.vy) < 40 && inTruck(it)) { it.done = true; it.vx = it.vy = 0; }
  }
  if (items.every(i => i.done || i.broken)) {
    state = 'win';
    stars = Math.max(1, 3 - (time > LEVELS[lv].par ? 1 : 0) - (broken ? 1 : 0));
  }
}

addEventListener('keydown', e => {
  if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  down[e.code] = true;
  if (e.repeat) return;
  if (state === 'title') { if (e.code === 'Space') state = 'play'; return; }
  if (e.code === 'KeyR') return load(lv);
  if (state === 'win') { if (e.code === 'Space') load((lv + 1) % LEVELS.length); return; }
  players.forEach(p => { if (e.code === p.keys.g) grab(p); if (e.code === p.keys.t) throwIt(p); });
});
addEventListener('keyup', e => { down[e.code] = false; });

LEVELS.forEach((_, i) => load(i)); // tự kiểm tra: mọi bản đồ parse được
load(0); state = 'title';
