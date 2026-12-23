// 練習場(打席・ネット・鉄塔・人工芝・周囲の建物)
function tex(w, h, draw, rx, ry) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (rx) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); }
  return t;
}
const speckle = (base, dots, n) => (g, w, h) => {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) { g.fillStyle = dots[i % dots.length]; g.fillRect(Math.random() * w, Math.random() * h, 1.6, 1 + Math.random() * 3); }
};
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: .85, ...o });

function buildRange(scene) {
  const add = (geo, mat, x, y, z, parent = scene) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m; };
  const box = (w, h, d, mat, x, y, z, p) => add(new THREE.BoxGeometry(w, h, d), mat, x, y, z, p);

  // 空
  add(new THREE.SphereGeometry(700, 32, 20), new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false, map: tex(8, 512, (g, w, h) => {
    const q = g.createLinearGradient(0, 0, 0, h);
    [[0, '#4d83d6'], [.3, '#5f92e2'], [.41, '#86aef0'], [.455, '#b7ccf4'], [.485, '#f0d8cc'], [.5, '#ffcf9e'], [1, '#dcc9b4']].forEach(s => q.addColorStop(...s)); g.fillStyle = q; g.fillRect(0, 0, w, h);
  }) }), 0, 0, 0);

  // 場内の地面。絵は 1 枚のテクスチャに描く
  const W = 84, D = 118, px = 14;
  const gt = tex(W * px, D * px, (g, w, h) => {
    const X = x => (x + W / 2) * px, Y = z => (D + z) * px;
    g.fillStyle = '#6fa37a'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26000; i++) { g.fillStyle = ['#7db086', '#629470', '#86b58a'][i % 3]; g.fillRect(Math.random() * w, Y(-24) + Math.random() * 24 * px, 2, 3); }
    g.fillStyle = '#5cb8a4'; g.fillRect(0, 0, w, Y(-20));
    for (let x = 0; x < w; x += 4 * px) { g.fillStyle = '#ffffff10'; g.fillRect(x, 0, 2 * px, Y(-20)); }
    g.fillStyle = '#6fbf78'; g.fillRect(0, 0, w, Y(-99));
    g.fillStyle = '#2d5a50'; g.fillRect(0, Y(-20), w, 4);
    for (const q of GREENS) {
      g.fillStyle = '#4ba692'; g.beginPath(); g.ellipse(X(q.x), Y(q.z), q.rx * 1.35 * px, q.rz * 1.35 * px, 0, 0, 7); g.fill();
      g.save(); g.beginPath(); g.ellipse(X(q.x), Y(q.z), q.rx * px, q.rz * px, 0, 0, 7); g.clip();
      for (let i = -12; i < 12; i++) { g.fillStyle = i % 2 ? '#7fd069' : '#69bd58'; g.fillRect(X(q.x + i * 1.5), 0, 1.5 * px, h); }
      g.restore();
    }
  });
  const geo = new THREE.PlaneGeometry(W, D, 100, 160); geo.rotateX(-Math.PI / 2); geo.translate(0, 0, -D / 2);
  const P = geo.attributes.position;
  for (let i = 0; i < P.count; i++) P.setY(i, P.getZ(i) > -1 ? -.6 : groundY(P.getX(i), Math.min(P.getZ(i), -2.21)));
  geo.computeVertexNormals();
  add(geo, std(0xffffff, { map: gt, roughness: 1 }), 0, 0, 0);
  add(new THREE.PlaneGeometry(1200, 900).rotateX(-Math.PI / 2), std(0x9b9a8c), 0, -.8, -300);

  // 転がっている球
  const balls = new THREE.InstancedMesh(new THREE.SphereGeometry(.045, 6, 5), new THREE.MeshBasicMaterial({ color: 0xf4f6f0 }), 520), M = new THREE.Matrix4();
  for (let i = 0; i < 520; i++) { const x = (Math.random() - .5) * 62, z = -4 - Math.random() ** 1.8 * 95; balls.setMatrixAt(i, M.makeTranslation(x, groundY(x, z) + .04, z)); }
  scene.add(balls);

  // 鉄骨(トラス)はまとめてインスタンス化
  const beams = [], V = (x, y, z) => new THREE.Vector3(x, y, z), beam = (a, b, t) => beams.push([a, b, t]);
  const tower = (x, z) => {
    const r = .85, top = NET.top + 2, c = [[-r, -r], [r, -r], [r, r], [-r, r]].map(([a, b]) => y => V(x + a, y, z + b));
    c.forEach(f => beam(f(-1), f(top), .2));
    for (let y = 0, k = 0; y < top - 2; y += 2.2, k++) for (let i = 0; i < 4; i++) beam(c[(i + k % 2) % 4](y), c[(i + 1 - k % 2) % 4](y + 2.2), .09);
  };
  const truss = (a, b) => {
    const n = Math.round(a.distanceTo(b) / 1.8), u = V(0, 1.3, 0);
    beam(a, b, .17); beam(a.clone().add(u), b.clone().add(u), .17);
    for (let i = 0; i < n; i++) { const p = a.clone().lerp(b, i / n), q = a.clone().lerp(b, (i + 1) / n); i % 2 ? beam(p.add(u), q, .08) : beam(p, q.add(u), .08); }
  };
  const zb = NET.z - 1, xs = NET.x + 1;
  [-xs, -12.3, 12.3, xs].forEach(x => tower(x, zb));
  [-78, -50, -22].forEach(z => { tower(-xs, z); tower(xs, z); });
  for (const y of [15, 32, NET.top]) { truss(V(-xs, y, zb), V(xs, y, zb)); truss(V(-xs, y, zb), V(-xs, y, -4)); truss(V(xs, y, zb), V(xs, y, -4)); }
  const steel = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), std(0xd9dfae, { roughness: .6 }), beams.length), q = new THREE.Quaternion();
  beams.forEach(([a, b, t], i) => { const d = b.clone().sub(a), l = d.length(); q.setFromUnitVectors(V(0, 1, 0), d.normalize()); steel.setMatrixAt(i, M.compose(a.clone().add(b).multiplyScalar(.5), q, V(t, l, t))); });
  steel.frustumCulled = false; scene.add(steel);

  // ネット
  const netTex = (rx, ry) => tex(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.fillStyle = 'rgba(80,200,130,.07)'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(60,165,105,.3)'; g.lineWidth = 1.5;
    for (let i = 0; i <= 128; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); }
  }, rx, ry);
  const net = (w, x, z, ry) => { const m = add(new THREE.PlaneGeometry(w, NET.top + 1), new THREE.MeshBasicMaterial({ map: netTex(w / 4, 11), transparent: true, side: THREE.DoubleSide, depthWrite: false }), x, NET.top / 2, z); m.rotation.y = ry; };
  net(74, 0, NET.z - .1, 0); net(104, -xs + .8, -54, Math.PI / 2); net(104, xs - .8, -54, Math.PI / 2);

  // 距離表示
  const sign = (t, h, x, y, z, bg) => {
    const m = add(new THREE.PlaneGeometry(h * 2, h), new THREE.MeshBasicMaterial({ transparent: true, map: tex(256, 128, (g, w, hh) => {
      if (bg) { g.fillStyle = bg; g.fillRect(8, 0, w - 16, hh); } g.fillStyle = bg ? '#fff' : '#3c5a45'; g.font = '700 116px "Barlow Condensed","Arial Narrow",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, w / 2, hh / 2 + 8);
    }) }), x, y, z); return m;
  };
  sign('120', 3.6, 0, 18.4, NET.z + .6); sign('180', 3.6, 0, 35.4, NET.z + .6);
  [[50, 22], [50, -25], [100, 6], [30, -14]].forEach(([y, x]) => { const z = -y * YD; sign(String(y), 1.1, x, groundY(x, z) + .6, z, '#24302c'); });

  // 旗
  const flags = GREENS.map(g => {
    const o = new THREE.Group(); o.position.set(g.x, groundY(g.x, g.z), g.z); scene.add(o);
    add(new THREE.CylinderGeometry(.05, .05, 4), std(0xffffff), 0, 2, 0, o);
    const f = add(new THREE.PlaneGeometry(1.7, 1), new THREE.MeshBasicMaterial({ color: 0xff4b33, side: THREE.DoubleSide }), .85, 3.5, 0, o);
    const r = add(new THREE.RingGeometry(3, 3.35, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .9, depthTest: false }), 0, .12, 0, o);
    r.visible = false; return { f, r };
  });

  // 周囲の建物と木
  const wall = (base, win, cols, rows) => tex(cols * 48, rows * 48, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      g.fillStyle = '#0000001c'; g.fillRect(c * 48, r * 48 + 40, 48, 4); g.fillStyle = win[(r * 7 + c * 5) % win.length]; g.fillRect(c * 48 + 7, r * 48 + 10, 34, 24);
      g.fillStyle = '#f1ebdd'; g.fillRect(c * 48 + 23, r * 48 + 10, 2, 24); g.fillStyle = base; if (c % 3 === 0) g.fillRect(c * 48 - 4, r * 48, 8, 48);
    }
  });
  const bld = (w, h, d, x, z, base, win, ry = 0) => { const m = box(w, h, d, new THREE.MeshLambertMaterial({ map: wall(base, win, Math.round(w / 3.6), Math.round(h / 3.6)) }), x, h / 2 - .8, z); m.rotation.y = ry; box(w + .8, .8, d + .8, std(0xe9dfca), x, h - .4, z).rotation.y = ry; };
  const gl = ['#6f8f96', '#8fa9a8', '#5a7a80', '#a9bdb8'];
  bld(74, 20, 14, -58, -112, '#ead9bd', gl, 1.05);
  bld(24, 24, 14, 50, -140, '#c99a68', ['#6d5b50', '#8a7566']); bld(40, 14, 14, 20, -152, '#dcc6b0', gl);
  for (let i = 0; i < 26; i++) { const w = 10 + (i * 37 % 14), h = 8 + (i * 53 % 24); bld(w, h, 10, -170 + i * 14, -215 - (i * 29 % 60), ['#e8cdb4', '#d3c0c0', '#c4bccb', '#f0c79a'][i % 4], ['#b9a8a4', '#a99da6']); }
  const leaf = [0x5d8a4a, 0x7f9a4e, 0x4d7a48].map(c => std(c, { flatShading: true })), ico = new THREE.IcosahedronGeometry(1, 1);
  for (let i = 0; i < 26; i++) { const s = 2.4 + (i * 13 % 7) * .3, m = add(ico, leaf[i % 3], 8 + i * 1.9 + (i % 3), s * .9 + (i % 2) * 1.4, -116 - (i * 7 % 6)); m.scale.set(s, s * 1.15, s); }

  // 打席まわり
  const floor = add(new THREE.PlaneGeometry(40, 9.2).rotateX(-Math.PI / 2), std(0xffffff, { map: tex(512, 512, speckle('#33373a', ['#3f4447', '#272b2d', '#4a5053'], 9000), 20, 5), roughness: 1 }), 0, -.045, 2.4);
  floor.receiveShadow = true; box(40, .5, .2, std(0x24282a), 0, -.3, -2.2);
  const matT = tex(256, 256, speckle('#56a03f', ['#69b54e', '#468a34', '#74c257'], 7000), 3, 3), stT = tex(256, 256, speckle('#62b352', ['#78c863', '#52a045', '#86d271'], 7000), 3, 3);
  const stand = std(0xffffff, { map: matT, roughness: 1 }), strike = std(0xffffff, { map: stT, roughness: 1 }), tray = std(0x31504e, { roughness: .45 }), rail = std(0xc6cbc6, { metalness: .5, roughness: .4 }), white = std(0xffffff, { roughness: .35 });
  let screen; const bg = new THREE.SphereGeometry(BALL_R, 14, 10);
  for (const X of [-6.4, -3.2, 0, 3.2, 6.4]) {
    const g = new THREE.Group(); g.position.x = X; scene.add(g);
    const a = box(1.42, .05, 1.35, stand, -1.02, .0, .05, g), b = box(.95, .05, 1.35, strike, .18, .0, .05, g); a.receiveShadow = b.receiveShadow = true;
    a.position.y = b.position.y = -.0249;                      // 打席マット上面 = 高さ 0
    add(new THREE.CylinderGeometry(.045, .045, .004, 20), std(0x101413), .36, .002, -.18, g);
    const t = new THREE.Group(); t.position.set(.92, -.045, -.1); t.rotation.y = .12; g.add(t);
    box(.42, .03, 1.1, tray, 0, .015, 0, t); [[-.21, 0, .03, 1.1], [.21, 0, .03, 1.1], [0, -.55, .42, .03], [0, .55, .42, .03]].forEach(([x, z, w, d]) => box(w, .08, d, tray, x, .04, z, t));
    for (let i = 0; i < 15; i++) add(bg, white, -.16 + (i % 5) * .047, .053, -.48 + Math.floor(i / 5) * .046 + (i % 5) * .012, t);
    box(1.0, .05, .4, tray, .3, .02, .98, g); box(.9, .01, .3, std(0x3f6461), .3, .047, .98, g);
    const f = new THREE.Group(); f.position.set(-1.95, -.045, .5); g.add(f); if (X === 3.2) screen = f;          // 打席の仕切り
    box(.03, .34, 1.7, std(0x46605a, { transparent: true, opacity: .8 }), 0, .27, 0, f); box(.05, .05, 1.8, rail, 0, .47, 0, f); box(.05, .05, 1.8, rail, 0, .08, 0, f);
    [-.88, .88].forEach(z => { box(.05, .48, .05, rail, 0, .24, z, f); box(.34, .02, .07, rail, 0, .012, z, f); });
  }
  // 天井と巻き上げネット
  const dark = std(0x4a5052); box(40, .16, 8.2, dark, 0, 3.55, 2.1);
  for (let x = -18; x <= 18; x += 1.6) box(.12, .3, 8.2, dark, x, 3.36, 2.1);
  box(40, .34, .16, dark, 0, 3.32, -1.95);
  const roll = add(new THREE.CylinderGeometry(.09, .09, 40, 10), std(0x1c2322, { roughness: 1 }), 0, 3.1, -1.95); roll.rotation.z = Math.PI / 2;
  [-8, 8].forEach(x => box(.24, 3.6, .24, rail, x, 1.8, -1.95));
  box(40, 4, .1, std(0xb8b3a4), 0, 1.7, 6.6);
  return { flags, screen };
}
