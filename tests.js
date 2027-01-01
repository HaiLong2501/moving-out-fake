// Test luật chơi trong logic.js. Chạy: node tests.js
// logic.js dùng `let` ở top-level nên phải eval chung một chuỗi với code test để thấy được các biến đó.
const fs = require('fs'), path = require('path'), assert = require('assert');
const handlers = {};
global.addEventListener = (type, fn) => { handlers[type] = fn; };
const src = fs.readFileSync(path.join(__dirname, 'logic.js'), 'utf8');

function suite() {
  const results = [];
  const test = (name, fn, note) => {
    try { fn(); results.push(true); console.log('PASS ', name); }
    catch (e) { results.push(false); console.log('FAIL ', name, '\n       ->', e.message, note ? '\n       BUG? ' + note : ''); }
  };
  const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} ≠ ${b} (±${tol})`);
  const clearKeys = () => { for (const k in down) down[k] = false; };
  const reset = (l = 1) => { load(l); state = 'play'; clearKeys(); };
  const press = (code, repeat = false) => { let pd = false; handlers.keydown({ code, repeat, preventDefault() { pd = true; } }); return pd; };
  const keyUp = code => handlers.keyup({ code });
  const tap = (code, repeat) => { press(code, repeat); keyUp(code); };
  const run = (n, dt = 1 / 60) => { for (let i = 0; i < n; i++) update(dt); };
  const holdKeys = (codes, n, dt) => { codes.forEach(c => down[c] = true); run(n, dt); codes.forEach(c => down[c] = false); };
  const mk = (kind, x, y) => { const it = { ...KINDS[kind], kind, x, y, vx: 0, vy: 0, holders: [] }; items.push(it); return it; };
  const at = (o, x, y) => { o.x = x; o.y = y; };
  // Màn 2 (index 1): hàng 7-13 là bãi cỏ trống rộng. Dọn đồ, đặt người ở 2 góc.
  const open = () => { reset(1); items = []; at(players[0], 480, 400); at(players[1], 880, 520); };
  const [p0, p1] = [() => players[0], () => players[1]];
  const noOverlap = (a, b) => !overlap(a, 0, 0, b);
  const inWall = b => blocked(b, 0, 0);

  // ---------- 1. Parse bản đồ ----------
  test('1. Parse: mỗi màn 24x15, 2 người, số đồ, vùng xe tải, ô dưới đồ không phải #', () => {
    LEVELS.forEach((L, i) => {
      load(i);
      assert.strictEqual(map.length, ROWS); map.forEach(r => assert.strictEqual(r.length, COLS));
      assert.strictEqual(players.length, 2); assert.ok(players[0] && players[1]);
      const cnt = [...L.map.join('')].filter(c => 'blSR'.includes(c)).length;
      assert.strictEqual(items.length, cnt, `màn ${i + 1} số đồ`);
      for (const k of 'blSR') assert.strictEqual(items.filter(it => it.kind === k).length, [...L.map.join('')].filter(c => c === k).length);
      let x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0;
      L.map.forEach((r, y) => [...r].forEach((c, x) => { if (c === 'T') { x0 = Math.min(x0, x * T); y0 = Math.min(y0, y * T); x1 = Math.max(x1, x * T + T); y1 = Math.max(y1, y * T + T); } }));
      assert.deepStrictEqual(truck, { x0, y0, x1, y1 });
      for (const b of [...players, ...items]) {
        assert.notStrictEqual(map[Math.floor(b.y / T)][Math.floor(b.x / T)], '#');
        assert.ok(!inWall(b), `màn ${i + 1}: ${b.kind || 'người'} tại ${b.x},${b.y} chạm tường`);
      }
    });
  });

  // ---------- 2. Di chuyển ----------
  test('2a. Đi 4 hướng với tốc độ SPD', () => {
    for (const [k, ex, ey] of [['KeyD', 1, 0], ['KeyA', -1, 0], ['KeyS', 0, 1], ['KeyW', 0, -1]]) {
      open(); holdKeys([k], 30);
      near(p0().x, 480 + ex * SPD / 2, 1, k + ' x'); near(p0().y, 400 + ey * SPD / 2, 1, k + ' y');
    }
  });
  test('2b. Đi chéo không nhanh hơn đi thẳng', () => {
    open(); holdKeys(['KeyD', 'KeyS'], 60);
    near(Math.hypot(p0().x - 480, p0().y - 400), SPD, 1, 'quãng chéo');
    near(p0().x - 480, p0().y - 400, 0.01, 'chéo đều 2 trục');
  });
  test('2c. Không xuyên tường, không ra ngoài bản đồ', () => {
    reset(0); items = []; at(p0(), 60, 60);
    holdKeys(['KeyA'], 60); holdKeys(['KeyW'], 60);
    assert.ok(!inWall(p0())); assert.ok(p0().x - 13 >= 40 && p0().y - 13 >= 40);
    assert.ok(blocked({ x: -5, y: 100, w: 26, h: 26 }, 0, 0)); assert.ok(blocked({ x: 100, y: 605, w: 26, h: 26 }, 0, 0));
    assert.ok(solid(-1, 0) && solid(COLS, 0) && solid(0, ROWS));
  });

  // ---------- 3. Va chạm ----------
  test('3a. Người không xuyên người', () => {
    open(); at(p1(), 520, 400); holdKeys(['KeyD'], 60);
    assert.strictEqual(p1().x, 520); assert.ok(noOverlap(p0(), p1()));
  });
  test('3b. Đồ nhẹ tự do bị đẩy; không đẩy dây chuyền 2 thùng', () => {
    open(); const b = mk('b', 509, 400); holdKeys(['KeyD'], 30);
    assert.ok(b.x > 509 + 60, 'thùng bị đẩy'); assert.ok(noOverlap(p0(), b));
    open(); const b1 = mk('b', 509, 400), b2 = mk('b', 540, 400); holdKeys(['KeyD'], 30);
    assert.strictEqual(b1.x, 509); assert.strictEqual(b2.x, 540); assert.ok(noOverlap(p0(), b1));
  });
  test('3c. Đồ nặng nằm yên chặn người', () => {
    open(); const r = mk('R', 511, 400); holdKeys(['KeyD'], 60);
    assert.strictEqual(r.x, 511); assert.ok(noOverlap(p0(), r));
  });
  test('3d. Đồ đang chồng lên người: người vẫn tách ra được, sau đó không đi ngược vào được', () => {
    open(); const b = mk('b', 490, 400); holdKeys(['KeyD'], 30);
    assert.ok(noOverlap(p0(), b), 'đã tách'); assert.ok(p0().x > 500);
    const x = p0().x; holdKeys(['KeyA'], 30);
    assert.ok(noOverlap(p0(), b), 'không chui lại vào thùng');
    assert.ok(p0().x <= x || b.x < 490, 'hoặc đứng yên hoặc đẩy thùng');
  });
  test('3e. Thả đồ ngay sau khi nhặt (chồng người) rồi đi tiếp không bị kẹt', () => {
    open(); const b = mk('b', 445, 400); tap('KeyE'); run(1); tap('KeyE'); // thả
    at(b, p0().x + 5, p0().y); // ép chồng lên
    for (const k of ['KeyA', 'KeyW']) { const y0 = p0().y, x0 = p0().x; holdKeys([k], 20); assert.ok(p0().x !== x0 || p0().y !== y0, 'kẹt khi bấm ' + k); }
  });

  // ---------- 4. Nhấc / thả ----------
  test('4a. Chỉ nhấc được khi đủ gần', () => {
    open(); const b = mk('b', 480 + 28 + 20, 400); grab(p0()); assert.strictEqual(p0().hold, null);
    at(b, 480 + 28 + 10, 400); grab(p0()); assert.strictEqual(p0().hold, b); assert.deepStrictEqual(b.holders, [p0()]);
  });
  test('4b. Đồ nhẹ chỉ 1 người cầm', () => {
    open(); const b = mk('b', 510, 400); at(p1(), 540, 400);
    grab(p0()); grab(p1()); assert.strictEqual(p1().hold, null); assert.strictEqual(b.holders.length, 1);
  });
  test('4c. Đồ nặng 2 người cùng nhấc; grab lặp lại không gây holders trùng', () => {
    open(); const r = mk('R', 520, 400); at(p1(), 560, 400);
    grab(p0()); grab(p1()); assert.deepStrictEqual(r.holders, [p0(), p1()]);
    grab(p0()); assert.strictEqual(p0().hold, null); assert.deepStrictEqual(r.holders, [p1()]);
    grab(p0()); grab(p0()); grab(p0()); // 3 lần: cầm, thả, cầm
    assert.strictEqual(p0().hold, r); assert.strictEqual(r.holders.length, 2);
    assert.strictEqual(new Set(r.holders).size, 2);
  });
  test('4d. Bấm E lần nữa thì thả; đang cầm đồ bấm E gần đồ khác thì chỉ thả', () => {
    open(); const b = mk('b', 510, 400), r = mk('R', 480, 440);
    tap('KeyE'); assert.strictEqual(p0().hold, b);
    tap('KeyE'); assert.strictEqual(p0().hold, null); assert.strictEqual(b.holders.length, 0); assert.strictEqual(r.holders.length, 0);
  });

  // ---------- 5. Đồ nhẹ ở trước mặt ----------
  test('5a. Đồ nhẹ luôn ở trước mặt theo hướng đi (phải/trái/lên/xuống/chéo)', () => {
    open(); const b = mk('b', 450, 400); tap('KeyE'); assert.strictEqual(p0().hold, b);
    const chk = (keys, sx, sy) => {
      holdKeys(keys, 10); const P = p0();
      assert.ok(Math.sign(Math.round(b.x - P.x)) === sx && Math.sign(Math.round(b.y - P.y)) === sy,
        `sau ${keys}: đồ lệch (${(b.x - P.x).toFixed(1)}, ${(b.y - P.y).toFixed(1)}) so với người`);
    };
    chk(['KeyD'], 1, 0); chk(['KeyA'], -1, 0); chk(['KeyW'], 0, -1); chk(['KeyS'], 0, 1); chk(['KeyD', 'KeyW'], 1, -1); chk(['KeyD'], 1, 0);
  });
  test('5b. Phía trước là tường thì đồ không lọt vào tường', () => {
    reset(0); items = []; at(p0(), 240, 100); const b = mk('b', 210, 100); tap('KeyE');
    holdKeys(['KeyD'], 40); assert.ok(!inWall(b)); assert.ok(!inWall(p0()));
    at(p0(), 200, 60); holdKeys(['KeyW'], 20); assert.ok(!inWall(b)); assert.ok(noOverlap(b, p0()));
  });
  test('5c. Đồ cầm chỉ bị chắn (do người kia) thì vẫn không chồng lên người kia', () => {
    open(); const b = mk('b', 450, 400); at(p1(), 480 + 45, 400); tap('KeyE'); holdKeys(['KeyD'], 10);
    assert.ok(noOverlap(b, p1()) && noOverlap(b, p0()));
  });

  test('5d. Cầm thùng quay phải, phía trước có thùng tự do: thùng cầm ra trước mặt, thùng kia bị đẩy', () => {
    open(); const b = mk('b', 450, 400), free = mk('b', 520, 400); tap('KeyE'); assert.strictEqual(p0().hold, b);
    holdKeys(['KeyD'], 30);
    assert.ok(b.x > p0().x, `đồ cầm vẫn ở sau lưng: ${(b.x - p0().x).toFixed(1)}`);
    assert.ok(noOverlap(b, free) && noOverlap(free, p0()));
  });

  // ---------- 6. Đồ nặng ----------
  const heavySetup = () => { open(); const r = mk('R', 480, 400); at(p0(), 480 - 31, 400); at(p1(), 480 + 31, 400); return r; };
  test('6a. 1 người kéo đồ nặng ~0.2 SPD', () => {
    const r = heavySetup(); at(p1(), 880, 520); grab(p0()); holdKeys(['KeyD'], 60);
    near(r.x - 480, 0.2 * SPD, 1, 'quãng'); near(p0().x - r.x, -31, 0.01, 'người đi cùng');
  });
  test('6b. 2 người cùng hướng ~0.8 SPD; ngược hướng đứng yên', () => {
    let r = heavySetup(); grab(p0()); grab(p1()); holdKeys(['KeyD', 'ArrowRight'], 60);
    near(r.x - 480, 0.8 * SPD, 1, 'cùng hướng');
    r = heavySetup(); grab(p0()); grab(p1()); holdKeys(['KeyD', 'ArrowLeft'], 60);
    assert.strictEqual(r.x, 480);
  });
  test('6c. Đồ nặng + người khiêng không xuyên tường (kể cả dt 0.05)', () => {
    reset(0); items = []; const r = mk('R', 140, 340); at(p0(), 109, 340); at(p1(), 171, 340); grab(p0()); grab(p1());
    for (const ks of [['KeyA', 'ArrowLeft'], ['KeyW', 'ArrowUp'], ['KeyS', 'ArrowDown'], ['KeyD', 'ArrowRight']]) {
      holdKeys(ks, 100, 0.05); for (const b of [r, p0(), p1()]) assert.ok(!inWall(b), `${ks} ${b.x},${b.y}`);
    }
  });
  // BFS trên lưới 4px theo kích thước vật (+ người khiêng nếu là đồ nặng). Cho phép đổi cách khiêng khi vừa chỗ.
  const reachTruck = it => {
    const CF = it.heavy ? ['L', 'R', 'U', 'D', 'LR', 'UD'] : [''];
    const gx = (it.w + 26) / 2 + 1, gy = (it.h + 26) / 2 + 1;
    const bodies = (x, y, c) => {
      const b = [{ x, y, w: it.w, h: it.h }];
      if (c.includes('L')) b.push({ x: x - gx, y, w: 26, h: 26 }); if (c.includes('R')) b.push({ x: x + gx, y, w: 26, h: 26 });
      if (c.includes('U')) b.push({ x, y: y - gy, w: 26, h: 26 }); if (c.includes('D')) b.push({ x, y: y + gy, w: 26, h: 26 });
      return b;
    };
    const ok = (x, y, c) => bodies(x, y, c).every(b => !inWall(b));
    const seen = new Set(), q = [];
    const push = (x, y, c) => { const k = x + ',' + y + ',' + c; if (!seen.has(k) && ok(x, y, c)) { seen.add(k); q.push([x, y, c]); } };
    CF.forEach(c => push(it.x, it.y, c));
    while (q.length) {
      const [x, y, c] = q.shift();
      if (inTruck({ x, y })) return true;
      for (const [dx, dy] of [[4, 0], [-4, 0], [0, 4], [0, -4]]) push(x + dx, y + dy, c);
      CF.forEach(c2 => push(x, y, c2));
    }
    return false;
  };
  test('6d. Mọi món ở cả 2 màn có đường thực tế tới xe tải (BFS theo kích thước, đồ nặng tính cả người khiêng)', () => {
    LEVELS.forEach((_, i) => { load(i); for (const it of items) assert.ok(reachTruck(it), `màn ${i + 1} ${it.kind} tại ${it.x},${it.y} không tới được xe`); });
  });
  test('6e. Mô phỏng thật: 2 người khiêng sofa màn 1 ra xe tải', () => {
    reset(0); const s = items.find(i => i.kind === 'S'); items = [s];
    at(p0(), s.x - 54, s.y); at(p1(), s.x + 54, s.y); grab(p0()); grab(p1());
    assert.strictEqual(s.holders.length, 2);
    holdKeys(['KeyD', 'ArrowRight'], 230); // đi thẳng theo hàng 4 qua 2 cửa
    assert.ok(inTruck(s), 'sofa tới vùng xe, x=' + s.x);
    tap('KeyE'); tap('Enter'); run(1); assert.ok(s.done, 'sofa giao xong'); assert.strictEqual(state, 'win');
  });

  // ---------- 7. Ném ----------
  const holdBox = (kind = 'b', fx = 1, fy = 0) => { open(); const b = mk(kind, 480 + fx * 30, 400 + fy * 30); p0().fx = fx; p0().fy = fy; tap('KeyE'); run(1); return b; };
  test('7a. Ném đồ nhẹ: vận tốc theo hướng quay, thả khỏi tay, ma sát làm dừng', () => {
    const b = holdBox(); tap('KeyQ');
    assert.strictEqual(b.vx, 560); assert.strictEqual(b.vy, 0); assert.strictEqual(p0().hold, null); assert.strictEqual(b.holders.length, 0);
    const x0 = b.x; run(300); assert.strictEqual(b.vx, 0); assert.ok(b.x - x0 > 120 && b.x - x0 < 200, 'quãng ' + (b.x - x0));
    const b2 = holdBox('b', 0, -1); tap('KeyQ'); assert.strictEqual(b2.vx, 0); assert.strictEqual(b2.vy, -560);
  });
  test('7b. Không ném được đồ nặng', () => {
    open(); const r = mk('R', 511, 400); tap('KeyE'); tap('KeyQ');
    assert.strictEqual(p0().hold, r); assert.strictEqual(r.vx, 0);
  });
  test('7c. Nảy khi đụng tường', () => {
    open(); const b = mk('b', 890, 400); b.vx = 560; run(3); assert.ok(b.vx < 0, 'vx=' + b.vx); assert.ok(!inWall(b));
  });
  test('7d. Đèn đập mạnh vào tường thì vỡ, broken = 1; đập nhẹ không vỡ', () => {
    open(); const l = mk('l', 880, 400); mk('b', 100, 300); l.vx = 560; run(10);
    assert.ok(l.broken); assert.strictEqual(broken, 1); run(60); assert.strictEqual(broken, 1);
    open(); const l2 = mk('l', 880, 400); l2.vx = 200; run(60); assert.ok(!l2.broken); assert.strictEqual(broken, 0);
  });
  test('7e. Đèn đập mạnh vào đồ nặng / người thì vỡ', () => {
    open(); const l = mk('l', 400, 400); mk('R', 470, 400); at(p0(), 100, 300); l.vx = 560; run(10); assert.ok(l.broken, 'vào tủ lạnh');
    open(); const l2 = mk('l', 400, 400); at(p0(), 470, 400); l2.vx = 560; run(10); assert.ok(l2.broken, 'vào người');
  });
  test('7f. Đèn ném mạnh vào thùng tự do thì vỡ', () => {
    open(); const l = mk('l', 400, 400), b = mk('b', 450, 400); at(p0(), 100, 300); l.vx = 560; run(10);
    assert.ok(l.broken, `đèn không vỡ, đẩy thùng từ 450 tới ${b.x.toFixed(0)}`);
  }, 'move([it]) của đồ bay gọi step(...,canPush=true) nên đèn bay đẩy thùng đi thay vì va chạm (logic.js:164 -> 101/94). Có thể là thiết kế.');
  test('7g. Thùng không bao giờ vỡ', () => {
    open(); const b = mk('b', 880, 400); b.vx = 5000; run(30); assert.ok(!b.broken); assert.strictEqual(broken, 0);
  });
  test('7h. Đèn đập chéo vào góc tường: broken chỉ tăng 1', () => {
    reset(0); items = []; const l = mk('l', 54, 54); mk('b', 740, 500); l.vx = -500; l.vy = -500; run(5);
    assert.ok(l.broken); assert.strictEqual(broken, 1);
  }, 'update() logic.js:165-166: cùng 1 substep hx và hy đều true -> impact() gọi 2 lần, impact (dòng 138) không kiểm tra it.broken.');

  // ---------- 8. Giao hàng ----------
  test('8a. Đồ thả trong xe (đứng yên) thì done', () => {
    reset(0); items = []; const b = mk('b', 740, 200); mk('b', 100, 500); run(1); assert.ok(b.done);
  });
  test('8b. Đồ đang cầm trong xe chưa done; thả ra thì done', () => {
    reset(0); items = []; at(p0(), 700, 200); const b = mk('b', 730, 200); mk('b', 100, 500);
    tap('KeyE'); run(10); assert.ok(!b.done); tap('KeyE'); run(1); assert.ok(b.done);
  });
  test('8c. Đồ ném/đẩy vào xe thì done', () => {
    reset(0); items = []; const b = mk('b', 600, 200); mk('b', 100, 500); at(p0(), 100, 100); b.vx = 250; run(120); assert.ok(b.done, 'ném, x=' + b.x);
    reset(0); items = []; at(p0(), 595, 200); const c = mk('b', 624, 200); mk('b', 100, 500); holdKeys(['KeyD'], 30); assert.ok(c.done, 'đẩy');
  });
  test('8d. Đồ đã done không nhấc lại được, không chặn đường', () => {
    reset(0); items = []; const b = mk('b', 740, 200); mk('b', 100, 500); run(1);
    at(p0(), 711, 200); grab(p0()); assert.strictEqual(p0().hold, null);
    holdKeys(['KeyD'], 30); assert.ok(p0().x > 760);
  });

  // ---------- 9. Thắng màn + sao ----------
  test('9. Thắng khi mọi đồ done/broken; tính sao', () => {
    const win = (t, br) => { reset(0); items.forEach(i => i.done = true); if (br) { items[0].done = false; items[0].broken = true; broken = 1; } time = t; update(0); assert.strictEqual(state, 'win'); return stars; };
    assert.strictEqual(win(10, false), 3); assert.strictEqual(win(100, false), 2);
    assert.strictEqual(win(10, true), 2); assert.strictEqual(win(100, true), 1);
    reset(0); items.forEach(i => i.broken = true); update(0); assert.strictEqual(state, 'win'); assert.ok(stars >= 1);
    reset(0); items.slice(1).forEach(i => i.done = true); update(0); assert.strictEqual(state, 'play');
  });

  // ---------- 10. Phím ----------
  test('10a. Title: chỉ Space vào play', () => {
    load(0); state = 'title'; at(p0(), 100, 380); const b = items[0]; at(b, p0().x + 30, p0().y);
    tap('KeyE'); tap('KeyR'); tap('Enter'); assert.strictEqual(state, 'title'); assert.strictEqual(p0().hold, null);
    tap('Space'); assert.strictEqual(state, 'play');
  });
  test('10b. R chơi lại màn: reset time/broken, levelSeq tăng', () => {
    reset(1); time = 50; broken = 2; const s = levelSeq; tap('KeyR');
    assert.strictEqual(lv, 1); assert.strictEqual(time, 0); assert.strictEqual(broken, 0); assert.strictEqual(levelSeq, s + 1); assert.strictEqual(state, 'play');
  });
  test('10c. Win: Space sang màn kế, màn cuối quay về màn 1', () => {
    reset(0); state = 'win'; tap('KeyE'); assert.strictEqual(state, 'win'); tap('Space'); assert.strictEqual(lv, 1); assert.strictEqual(state, 'play');
    state = 'win'; tap('Space'); assert.strictEqual(lv, 0);
  });
  test('10d. e.repeat bị bỏ qua cho grab/throw; E/Q cho P1, Enter/ShiftRight cho P2', () => {
    open(); const b = mk('b', 510, 400); at(p1(), 700, 400); const c = mk('b', 730, 400);
    tap('KeyE', true); assert.strictEqual(p0().hold, null);
    tap('KeyE'); assert.strictEqual(p0().hold, b); tap('KeyQ', true); assert.strictEqual(p0().hold, b);
    tap('KeyQ'); assert.strictEqual(p0().hold, null); assert.ok(b.vx || b.vy);
    tap('Enter'); assert.strictEqual(p1().hold, c); p1().fx = 1; p1().fy = 0; tap('ShiftRight'); assert.strictEqual(p1().hold, null); assert.strictEqual(c.vx, 560);
    assert.ok(press('ArrowUp') && press('Space')); keyUp('ArrowUp'); keyUp('Space'); assert.ok(!down.ArrowUp);
  });

  // ---------- 11. Ổn định ----------
  test('11a. dt lớn (0.05) không xuyên tường', () => {
    reset(0); items = []; mk('b', 100, 500); at(p0(), 60, 60);
    for (const k of ['KeyD', 'KeyS', 'KeyA', 'KeyW']) { holdKeys([k], 200, 0.05); assert.ok(!inWall(p0()), k); }
    open(); const l = mk('b', 800, 400); l.vx = 560; l.vy = 300; run(200, 0.05); assert.ok(!inWall(l));
  });
  let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const fuzz = (checkOverlap) => {
    const errs = [];
    for (let l = 0; l < LEVELS.length; l++) {
      reset(l);
      for (let f = 0; f < 6000 && errs.length < 5; f++) {
        for (const p of players) for (const k of ['u', 'd', 'l', 'r']) if (rnd() < 0.06) down[p.keys[k]] = rnd() < 0.5;
        for (const p of players) { if (rnd() < 0.02) tap(p.keys.g); if (rnd() < 0.01) tap(p.keys.t); }
        update(0.005 + rnd() * 0.045);
        if (state === 'win') reset(l);
        const live = [...players, ...items.filter(i => !i.done && !i.broken)];
        for (const b of live) {
          if (inWall(b)) errs.push(`màn ${l + 1} frame ${f}: ${b.kind || 'người ' + b.id} (${b.x.toFixed(1)},${b.y.toFixed(1)}) trong tường`);
          if (![b.x, b.y, b.vx ?? 0, b.vy ?? 0, b.fx ?? 0, b.fy ?? 0].every(Number.isFinite)) errs.push(`frame ${f}: NaN`);
        }
        for (const p of players) if (p.hold && (!p.hold.holders.includes(p) || p.hold.done || p.hold.broken)) errs.push(`frame ${f}: p.hold lệch holders`);
        for (const it of items) {
          if (new Set(it.holders).size !== it.holders.length) errs.push(`frame ${f}: holders trùng`);
          if (it.holders.some(h => h.hold !== it)) errs.push(`frame ${f}: holders lệch p.hold`);
          if (!it.heavy && it.holders.length > 1) errs.push(`frame ${f}: đồ nhẹ 2 người cầm`);
        }
        if (checkOverlap) for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++)
          if (overlap(live[i], 0, 0, live[j]) && !live[i].holders?.length && !live[j].holders?.length)
            errs.push(`màn ${l + 1} frame ${f}: ${live[i].kind || 'người ' + live[i].id} chồng ${live[j].kind || 'người ' + live[j].id} tại (${live[i].x.toFixed(0)},${live[i].y.toFixed(0)})`);
      }
    }
    clearKeys();
    assert.deepStrictEqual(errs, []);
  };
  test('11b. Fuzz 12000 frame: không ai trong tường, không NaN, holders/hold nhất quán', () => fuzz(false));
  test('11c. Fuzz: không có 2 vật tự do (không ai cầm) chồng lên nhau', () => fuzz(true),
    'có thể do hitBody bỏ qua vật đang chồng sẵn (logic.js:85) hoặc đồ cầm dịch ra trước mặt.');

  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} pass, ${results.length - pass} fail`);
  process.exitCode = pass === results.length ? 0 : 1;
}

eval(src + '\n;(' + suite.toString() + ')();');
