// ゴルファー。骨格の位置を毎フレーム計算し、服は断面リングをつないだ筒(ロフト)で作り直す。
// 座標: ボールが原点、体の正面が +x、目標が -z、右手側が +z。
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), mix = (a, b, t) => a + (b - a) * t, rad = d => d * Math.PI / 180;
const glove0 = std(0xfbf8f0);
const clamp01 = t => Math.min(1, Math.max(0, t));

class Loft {
  constructor(rings, segs, mat, parent) {
    this.n = rings; this.s = segs; const idx = [];
    for (let i = 0; i < rings - 1; i++) for (let j = 0; j < segs; j++) { const a = i * segs + j, b = i * segs + (j + 1) % segs; idx.push(a, b, a + segs, b, b + segs, a + segs); }
    const c0 = rings * segs, c1 = c0 + 1, l = (rings - 1) * segs;
    for (let j = 0; j < segs; j++) { idx.push(c0, (j + 1) % segs, j); idx.push(c1, l + j, l + (j + 1) % segs); }
    this.pos = new THREE.BufferAttribute(new Float32Array((c0 + 2) * 3), 3);
    this.geo = new THREE.BufferGeometry(); this.geo.setAttribute('position', this.pos); this.geo.setIndex(idx);
    this.mesh = new THREE.Mesh(this.geo, mat); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; parent.add(this.mesh);
  }
  ring(i, c, ax, ay, rx, ry, fold) {
    for (let j = 0; j < this.s; j++) {
      const t = j / this.s * Math.PI * 2, f = fold ? 1 + fold(t) : 1, x = Math.cos(t) * rx * f, y = Math.sin(t) * ry * f;
      this.pos.setXYZ(i * this.s + j, c.x + ax.x * x + ay.x * y, c.y + ax.y * x + ay.y * y, c.z + ax.z * x + ay.z * y);
    }
    if (i === 0) this.pos.setXYZ(this.n * this.s, c.x, c.y, c.z);
    if (i === this.n - 1) this.pos.setXYZ(this.n * this.s + 1, c.x, c.y, c.z);
  }
  // 断面の軸の取り方で表裏が変わるので、最初の 1 回だけ体積の符号を見て面の向きをそろえる
  orient() {
    const ix = this.geo.index.array, a = v3(), b = v3(), c = v3(); let vol = 0;
    for (let i = 0; i < ix.length; i += 3) vol += a.fromBufferAttribute(this.pos, ix[i]).dot(b.fromBufferAttribute(this.pos, ix[i + 1]).cross(c.fromBufferAttribute(this.pos, ix[i + 2])));
    if (vol < 0) for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; }
    this.ok = true;
  }
  done() { if (!this.ok) this.orient(); this.pos.needsUpdate = true; this.geo.computeVertexNormals(); }
}
// 2 本の骨の関節位置(pole の向きに曲げる)
function joint(a, c, l1, l2, pole) {
  const d = c.clone().sub(a), L = Math.min(d.length(), (l1 + l2) * .9995); d.normalize();
  const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)), p = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
  return a.clone().addScaledVector(d, x).addScaledVector(p, h);
}
// a-b-c の折れ線を角丸でたどる
function limb(a, b, c, t) {
  const k = .3; if (t < .5 - k / 2) return a.clone().lerp(b, t * 2); if (t > .5 + k / 2) return b.clone().lerp(c, t * 2 - 1);
  const u = (t - .5 + k / 2) / k, p = a.clone().lerp(b, 1 - k), q = b.clone().lerp(c, k), r = p.lerp(b, u), s = b.clone().lerp(q, u); return r.lerp(s, u);
}

class Golfer {
  constructor(parent) {
    this.g = new THREE.Group(); parent.add(this.g); const g = this.g;
    const knit = this.knit = std(0x3b3437, { roughness: 1 }), denim = std(0x292b33, { roughness: .8 }), skin = std(0xe6b795, { roughness: .6 }), glove = std(0xf3f3ee, { roughness: .6 }), stitch = std(0x8d7448), black = std(0x26272c, { roughness: .9 }), hair = std(0x15110f, { roughness: .7 });
    this.torso = new Loft(18, 32, knit, g); this.hips = new Loft(6, 28, denim, g);
    this.legs = [0, 1].map(() => new Loft(26, 28, denim, g)); this.seams = [0, 1].map(() => new Loft(26, 5, stitch, g));
    this.arms = [0, 1].map(() => new Loft(20, 18, knit, g)); this.cuffs = [0, 1].map(() => new Loft(3, 18, black, g)); this.wrists = [skin, skin].map(m => new Loft(4, 12, m, g));
    this.neck = new Loft(4, 18, skin, g); this.collar = new Loft(3, 24, std(0xf2f0ea), g);
    this.tab = new THREE.Mesh(new THREE.BoxGeometry(.004, .022, .009), std(0xf5f5f0)); g.add(this.tab);
    this.feet = [this.shoe(g), this.shoe(g)];
    this.head = this.makeHead(g, skin, hair, black);
    this.club = new THREE.Group(); g.add(this.club);
    this.hands = [this.hand(glove, 1), this.hand(skin, -1)]; this.hands.forEach((h, i) => { h.position.y = .055 + i * .078; this.club.add(h); });
    g.traverse(o => { if (o.isMesh) o.castShadow = true; });
    this.look = v3(0, 0, 0); this.setClub(CLUBS[3]);
  }
  mesh(geo, mat, p, x = 0, y = 0, z = 0) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); p.add(m); return m; }
  shoe(parent) {
    const o = new THREE.Group(); parent.add(o); const cream = std(0xf0e8da, { roughness: .7 }), gum = std(0xc99b68, { roughness: .7 }), suede = std(0xd8cbb8, { roughness: 1 });
    const outline = k => { const s = new THREE.Shape(); s.moveTo(-.085, 0); s.bezierCurveTo(-.085, .05 * k, -.03, .037 * k, .02, .036 * k); s.bezierCurveTo(.09, .05 * k, .195, .056 * k, .2, 0); s.bezierCurveTo(.195, -.05 * k, .09, -.05 * k, .02, -.036 * k); s.bezierCurveTo(-.03, -.037 * k, -.085, -.05 * k, -.085, 0); return s; };
    this.mesh(new THREE.ExtrudeGeometry(outline(1.04), { depth: .022, bevelSize: .003, bevelThickness: .003, bevelSegments: 2 }).rotateX(-Math.PI / 2), gum, o, 0, .003, 0);
    const up = new Loft(14, 20, cream, o), hs = [.05, .078, .088, .09, .09, .088, .082, .074, .065, .057, .05, .044, .036, .02], X = v3(0, 0, 1), Y = v3(0, 1, 0);
    hs.forEach((h, i) => { const x = mix(-.084, .194, i / 13), w = Math.min(1, Math.sqrt(1 - Math.min(.97, Math.abs((x - .055) / .143) ** 5))) * mix(.041, .048, i / 13); up.ring(i, v3(x, .024, 0), X, Y, w, h, t => Math.sin(t) < 0 ? -.9 * Math.abs(Math.sin(t)) : 0); }); up.done();
    const toe = this.mesh(new THREE.SphereGeometry(1, 18, 10, 0, 7, 0, 1.5), suede, o, .15, .026, 0); toe.scale.set(.046, .034, .043);
    for (let i = 0; i < 5; i++) { const l = this.mesh(new THREE.BoxGeometry(.006, .005, .042), glove0, o, .045 + i * .016, .103 - i * .0085, 0); l.rotation.z = -.45; }
    return o;
  }
  hand(mat, side) {
    const o = new THREE.Group(), palm = this.mesh(new THREE.SphereGeometry(1, 16, 12), mat, o, -.022, 0, .008 * side); palm.scale.set(.021, .044, .032);
    for (let i = 0; i < 4; i++) { const f = this.mesh(new THREE.TorusGeometry(.0225, .0098, 8, 16, 4.7), mat, o, 0, -.03 + i * .0195, 0); f.rotation.set(Math.PI / 2, 0, side > 0 ? 2.2 : -.8); }
    const th = this.mesh(new THREE.CapsuleGeometry(.0105, .04, 4, 10), mat, o, -.004, .012, -.024 * side); th.rotation.z = -.35; return o;
  }
  makeHead(parent, skin, hair, black) {
    const o = new THREE.Group(); parent.add(o);                       // 正面 +z、上 +y、原点は頭の中心
    const bump = (x, y, z, a, b, c, w) => Math.exp(-(((x - a) ** 2 + (y - b) ** 2 + (z - c) ** 2) / (w * w)));
    const geo = new THREE.SphereGeometry(1, 64, 48), p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const lo = Math.max(0, -y), f = Math.max(0, z);
      let X = x * .077 * (1 - .36 * lo ** 1.7), Y = y * .118, Z = z * (z > 0 ? .094 : .1) * (z < 0 ? 1 - .45 * lo : 1 - .06 * lo);
      Z += .007 * bump(x, y, z, 0, -.88, .5, .4) + .021 * Math.exp(-((x / .15) ** 2 + ((y + .2) / .16) ** 2)) * f + .010 * Math.exp(-((x / .1) ** 2 + ((y - .02) / .2) ** 2)) * f;
      Z -= .009 * (bump(x, y, z, .4, .04, .9, .24) + bump(x, y, z, -.4, .04, .9, .24)); Z += .004 * Math.exp(-((x / .28) ** 2 + ((y + .5) / .1) ** 2)) * f;
      p.setXYZ(i, X, Y, Z);
    }
    geo.computeVertexNormals(); this.mesh(geo, skin, o);
    const lip = std(0xc98878, { roughness: .6 }), eye = std(0xf7f3ec, { roughness: .3 }), iris = std(0x1c120d, { roughness: .2 });
    const m = this.mesh(new THREE.SphereGeometry(1, 16, 8), lip, o, 0, -.06, .0785); m.scale.set(.021, .005, .0065);
    for (const s of [-1, 1]) {
      const e = this.mesh(new THREE.SphereGeometry(1, 16, 10), eye, o, s * .031, .003, .0745); e.scale.set(.0135, .0062, .007);
      const r = this.mesh(new THREE.SphereGeometry(1, 12, 10), iris, o, s * .0305, .003, .0785); r.scale.set(.0062, .0062, .0042);
      const l = this.mesh(new THREE.CapsuleGeometry(.0016, .024, 3, 8), hair, o, s * .031, .0098, .0795); l.rotation.set(0, s * .35, Math.PI / 2);
      const b = this.mesh(new THREE.CapsuleGeometry(.0027, .025, 3, 8), hair, o, s * .032, .0235, .0815); b.rotation.set(0, s * .38, Math.PI / 2 - s * .1);
      const a = this.mesh(new THREE.SphereGeometry(1, 14, 12), skin, o, s * .077, -.008, -.006); a.scale.set(.0085, .029, .018); a.rotation.y = s * .4;
      const sb = this.mesh(new THREE.SphereGeometry(1, 10, 8), hair, o, s * .071, .016, .018); sb.scale.set(.0045, .022, .009);
    }
    const hg = new THREE.SphereGeometry(1, 40, 24, Math.PI * .98, Math.PI * 1.04, 0, 1.82); const hm = this.mesh(hg, hair, o, 0, .002, -.004); hm.scale.set(.0815, .118, .106); hair.side = THREE.DoubleSide;
    const cap = new THREE.Group(); cap.position.set(0, .043, -.004); cap.rotation.x = -.04; o.add(cap); black.side = THREE.DoubleSide;
    const crown = this.mesh(new THREE.SphereGeometry(1, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), black, cap); crown.scale.set(.089, .092, .109);
    const line = std(0x34363c); for (let i = 0; i < 3; i++) { const t = this.mesh(new THREE.TorusGeometry(1, .006, 4, 40, Math.PI), line, cap); t.scale.set(.0892, .0923, .1); t.rotation.y = i * Math.PI / 3; t.scale.x = i ? .094 : .0892; }
    this.mesh(new THREE.SphereGeometry(.007, 10, 8), black, cap, 0, .092, 0);
    const br = new THREE.PlaneGeometry(1, 1, 24, 10), b = br.attributes.position;
    for (let i = 0; i < b.count; i++) { const u = b.getX(i) * 2, w = b.getY(i) + .5, a = u * 1.12, r0x = .087, r0z = .106; b.setXYZ(i, Math.sin(a) * r0x * (1 + .06 * w), -.001 - .02 * u * u * w - .016 * w, Math.cos(a) * r0z + w * .078 * Math.sqrt(Math.max(0, 1 - u ** 4))); }
    br.computeVertexNormals(); this.mesh(br, black, cap);
    const st = this.mesh(new THREE.TorusGeometry(.031, .0035, 6, 20, Math.PI), hair, cap, 0, .004, -.1); st.scale.z = 1.6;
    this.mesh(new THREE.BoxGeometry(.018, .013, .004), std(0xc9a75f, { metalness: .7, roughness: .3 }), cap, .02, .006, -.107);
    for (const [x, y] of [[-.009, 0], [0, .006], [.009, 0], [0, -.004]]) this.mesh(new THREE.BoxGeometry(.008, .008, .004), std(0xe23a2c), cap, x, .036 + y, .0995).rotation.x = -.42;
    return o;
  }
  setClub(c) {
    this.c = c;
    if (this.stick) this.club.remove(this.stick);
    const s = this.stick = new THREE.Group(), L = c.len + .1; this.club.add(s);
    // アドレスの基準。手元の高さと長さから、ボールとの距離を決める
    this.lean = c.wood ? 31 : 35; const u = rad(this.lean), hy = .75, by = c.tee + .028;
    this.dx = Math.sqrt(c.len ** 2 - (hy - by) ** 2);
    this.off = -(.29 + this.dx + .045); this.stance = c.wood === 1 ? .15 : c.wood ? .1 : .05; this.width = c.wood ? .25 : .2;
    this.dirC = v3(this.dx, by - hy, 0).normalize(); this.hub = v3(-.1 + Math.sin(u) * .5, .915 + Math.cos(u) * .5, 0);
    this.armD = v3(.29 - this.hub.x, hy - this.hub.y, 0); this.R = this.armD.length(); this.armD.normalize();
    const tube = (r0, r1, a, b, m) => this.mesh(new THREE.CylinderGeometry(r1, r0, b - a, 14), m, s, 0, (a + b) / 2, 0);
    const chrome = std(0xcfd4d8, { metalness: .85, roughness: .25 }), red = std(0xd63a2a);
    tube(.0135, .0105, 0, .27, std(0x8fa9b8, { roughness: .9 })); tube(.0112, .0112, .27, .284, red); tube(.0072, .005, .284, L, c.wood ? std(0x25282c, { roughness: .3 }) : chrome); tube(.0078, .0078, L - .075, L - .045, red);
    const h = new THREE.Group(); h.position.y = L; s.add(h);           // トゥ +x、上 +y、フェース -z
    h.quaternion.copy(this.basis(this.dirC, v3(0, 0, -1)).invert());
    if (c.wood) {
      const k = c.wood, dark = std(0x17191d, { roughness: .22, metalness: .3 }), geo = new THREE.SphereGeometry(1, 32, 20), p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) { if (p.getZ(i) < -.45) p.setZ(i, -.45); if (p.getY(i) < -.45) p.setY(i, -.45); } geo.computeVertexNormals();
      const b = this.mesh(geo, dark, h, .045 * k, 0, .032 * k); b.scale.set(.06 * k, .034 * k, .072 * k);
      const f = this.mesh(new THREE.CircleGeometry(1, 28), chrome, h, .045 * k, .001, -.0012 * k); f.scale.set(.049 * k, .022 * k, 1); f.rotation.y = Math.PI;
    } else {
      const f = new THREE.Shape(); f.moveTo(-.006, -.02); f.lineTo(.06, -.022); f.quadraticCurveTo(.082, -.016, .081, .012); f.quadraticCurveTo(.08, .036, .064, .034); f.lineTo(.006, .008); f.lineTo(-.007, .012); f.closePath();
      const b = this.mesh(new THREE.ExtrudeGeometry(f, { depth: .009, bevelSize: .002, bevelThickness: .002, bevelSegments: 2 }), chrome, h, 0, 0, -.004); b.rotation.x = rad(c.loft);
      for (let i = 0; i < 6; i++) this.mesh(new THREE.BoxGeometry(.036, .0009, .0006), std(0x555b60), b, .038, -.013 + i * .0052, -.0024);
    }
    s.traverse(o => { if (o.isMesh) o.castShadow = true; });
    this.fix = null; const e = this.solve({ d: 1, power: 1 }).tip.sub(v3(-.045, by, 0)); this.fix = e;
    const e0 = this.solve({ b: 0 }).tip.sub(v3(-.045, by, .012)); this.fix0 = e0;
  }
  basis(y, z) { const x = v3().crossVectors(y, z).normalize(); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, v3().crossVectors(x, y))); }
  // s.b: バックスイング 0..1 / s.d: ダウンスイング 0..1 / s.f: フォロー 0..1
  track(s) {
    const p = s.power ?? 1, B = s.b ?? 1, top = mix(.42, 1, Math.min(1.1, p)), q = s.b !== undefined ? B : top;
    const e = q * q * (3 - 2 * q) * .35 + q * .65;
    let k = { arm: -128 * e, wrist: -104 * smooth(.08, .95, q), sh: -92 * e, hip: -42 * e, sway: .03 * e, lift: 0, up: 0, heel: 0, imp: 1 - smooth(0, .3, q), fl: 0 };
    if (s.d === undefined && s.f === undefined) return { ...k, a0: k.imp };
    const d = s.d ?? 1, at = (x, y, w) => mix(x, y, w);
    k = { arm: at(k.arm, 7, d ** 1.15), wrist: at(k.wrist, -7, d ** 3.2), sh: at(k.sh, 24, d ** .95), hip: at(k.hip, 40, 1 - (1 - d) ** 1.7), sway: at(k.sway, -.07, 1 - (1 - d) ** 1.5), up: 0, heel: 16 * d ** 2, imp: smooth(.75, 1, d), fl: 0 };
    if (s.f !== undefined) {
      const f = s.f, z = mix(.45, 1, Math.min(1, p)), g = 1 - (1 - f) ** 2.1, h = smooth(0, 1, f);
      k = { arm: 7 + 133 * g * z, wrist: -7 + 118 * smooth(.12, .85, f) * z, sh: 24 + 78 * g * z, hip: 40 + 46 * g * z, sway: -.07 - .09 * h * z, up: h * z, heel: 16 + 52 * h * z, imp: 1 - smooth(0, .3, f), fl: h };
    }
    return { ...k, a0: 0 };
  }
  solve(s) {
    const k = this.track(s), o = v3(this.off, 0, this.stance);
    const pel = o.clone().add(v3(-.1 + .1 * k.up, .915 + .025 * k.up + (s.breath || 0), k.sway));
    const lean = rad(mix(this.lean, 6, k.up)), tilt = rad(mix(mix(3, 9, k.imp * (k.a0 ? 0 : 1)), -2, k.up));
    const u = v3(Math.sin(lean), Math.cos(lean), Math.sin(tilt)).normalize(), hub = pel.clone().addScaledVector(u, .5);
    const yaw = (a, up) => { const r = v3(0, 0, 1).addScaledVector(up, -up.z).normalize(); return r.applyAxisAngle(up, rad(a)); };     // 右手方向
    const rs = yaw(k.sh, u), rh = yaw(k.hip, v3(0, 1, 0));
    const shL = hub.clone().addScaledVector(rs, -.185).addScaledVector(u, -.02), shR = hub.clone().addScaledVector(rs, .185).addScaledVector(u, -.02);
    // 腕とクラブはスイングプレーン上を回す
    const plane = (v0, deg, w) => v0.clone().lerp(v3(Math.sin(rad(deg)), -Math.cos(rad(deg)), 0), w).normalize();
    const t = v3(0, 0, -1), big = smooth(0, 70, Math.abs(k.arm)), dA = plane(this.armD, 42, big), dC = plane(this.dirC, 46, smooth(0, 90, Math.abs(k.arm + k.wrist)));
    const a = rad(k.arm), c = rad(k.arm + k.wrist), hands = hub.clone().addScaledVector(dA, this.R * Math.cos(a)).addScaledVector(t, this.R * Math.sin(a));
    const cd = dC.clone().multiplyScalar(Math.cos(c)).addScaledVector(t, Math.sin(c)), face = dC.clone().multiplyScalar(-Math.sin(c)).addScaledVector(t, Math.cos(c));
    if (this.fix) hands.addScaledVector(k.a0 ? this.fix0 || this.fix : this.fix, -k.imp);
    for (let i = 0; i < 6; i++) for (const S of [shR, shL]) { const d = hands.clone().sub(S), l = d.length(); if (l > .615) hands.copy(S).addScaledVector(d, .615 / l); }
    return { k, o, pel, u, hub, rs, rh, shL, shR, hands, cd, face, tip: hands.clone().addScaledVector(cd, this.c.len) };
  }
  pose(s) {
    const r = this.solve(s), { k, o, pel, u, hub, rs, rh, hands, cd, face } = r, Y = v3(0, 1, 0), fwd = (right, up) => v3().crossVectors(up, right).normalize();
    this.club.position.copy(hands).addScaledVector(cd, -.1); this.club.quaternion.copy(this.basis(cd, face));
    // 胴体
    const fh = fwd(rh, Y), fs = fwd(rs, u), prof = [[.158, .125], [.172, .134], [.174, .134], [.17, .13], [.166, .126], [.165, .124], [.167, .124], [.171, .125], [.176, .126], [.181, .126], [.186, .125], [.19, .122], [.19, .117], [.184, .108], [.165, .095], [.13, .08], [.092, .068], [.068, .064]];
    const bow = t => pel.clone().addScaledVector(u, -.055 + t * .625).addScaledVector(fwd(rs.clone().lerp(rh, 1 - t).normalize(), u), -.03 * Math.sin(Math.PI * t) - (t > .8 ? 0 : 0));
    prof.forEach(([w, d], i) => { const t = i / 17, R = rh.clone().addScaledVector(u, -rh.dot(u)).normalize().lerp(rs, smooth(.05, .8, t)).normalize(), F = fwd(R, u);
      this.torso.ring(i, bow(t), R, F, w, d, a => .014 * Math.sin(a * 5 + t * 16) * Math.sin(Math.PI * t) + (i < 2 ? .006 * Math.sin(a * 24) : 0)); }); this.torso.done();
    // 首・襟・頭
    const nb = hub.clone().addScaledVector(u, .045), hd = nb.clone().addScaledVector(u, .165 - .02 * (1 - k.up)).addScaledVector(v3(1, 0, 0), .035 * (1 - k.up)).addScaledVector(fs, .02 * k.up);
    const look = this.look.clone().sub(hd).normalize(), want = look.lerp(u.clone().multiplyScalar(-.05).add(v3(.72, -.5, 0)).normalize(), .5 * (1 - k.fl)).normalize();
    const hx = v3().crossVectors(u.clone().add(v3(0, .4, 0)), want).normalize(); this.head.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(hx, v3().crossVectors(want, hx), want)); this.head.position.copy(hd);
    const hu = v3(0, 1, 0).applyQuaternion(this.head.quaternion), nt = hd.clone().addScaledVector(hu, -.06).addScaledVector(want, -.025);
    for (let i = 0; i < 4; i++) this.neck.ring(i, nb.clone().addScaledVector(u, .012).lerp(nt, i / 3), rs, fs, .056, .057); this.neck.done();
    [0, .012, .02].forEach((h, i) => this.collar.ring(i, bow(1).addScaledVector(u, -.006 + h), rs, fs, .067 - i * .003, .066 - i * .003)); this.collar.done();
    // 腕
    [[r.shL, -1], [r.shR, 1]].forEach(([S, sd], i) => {
      const grip = this.club.position.clone().addScaledVector(cd, .055 + i * .078), wr = grip.clone().addScaledVector(S.clone().sub(grip).normalize(), .062);
      const pole = v3(-.25, -1, 0).addScaledVector(rs, sd * (i ? .25 : .55)).addScaledVector(fs, -.3), E = joint(S, wr, .295, .27, pole), st = S.clone().addScaledVector(rs, -sd * .05).addScaledVector(u, -.012), ref = v3().crossVectors(E.clone().sub(S), pole).normalize();
      const rr = [.05, .068, .072, .071, .068, .065, .063, .061, .06, .059, .059, .058, .057, .055, .053, .051, .049, .047, .045, .041];
      const frame = (P, Q) => { const T = Q.clone().sub(P).normalize(), A = ref.clone().addScaledVector(T, -ref.dot(T)).normalize(); return [A, v3().crossVectors(T, A)]; };
      rr.forEach((R, j) => { const t = j / 19, p = limb(st, E, wr, t), [A, B] = frame(limb(st, E, wr, Math.max(0, t - .04)), limb(st, E, wr, Math.min(1, t + .04))); this.arms[i].ring(j, p, A, B, R, R, a => .035 * Math.sin(t * 46 + a * 2) * Math.exp(-(((t - .5) / .2) ** 2))); }); this.arms[i].done();
      const [A, B] = frame(E, wr); [-.034, -.012, .008].forEach((h, j) => this.cuffs[i].ring(j, wr.clone().addScaledVector(wr.clone().sub(E).normalize(), h), A, B, .0465 - j * .003, .0465 - j * .003)); this.cuffs[i].done();
      for (let j = 0; j < 4; j++) this.wrists[i].ring(j, wr.clone().lerp(grip, j / 3 * .8), A, B, .027, .03); this.wrists[i].done();
    });
    // 腰と脚
    [[-.13, .1, .1], [-.09, .15, .132], [-.04, .17, .138], [.01, .168, .134], [.05, .16, .126], [.08, .15, .118]].forEach(([h, w, d], i) => this.hips.ring(i, pel.clone().add(v3(0, h, 0)).addScaledVector(fh, -.012), rh, fh, w, d)); this.hips.done();
    [-1, 1].forEach((sd, i) => {
      const foot = this.feet[i], heel = i ? k.heel : 0, turn = i ? mix(-6, 42, k.up) : 16, H = rad(heel), fy = rad(turn);
      const at = o.clone().add(v3(0, 0, sd * this.width)); foot.rotation.set(0, fy, -H, 'YXZ');
      const toe = v3(.13, 0, 0), rt = toe.clone().applyEuler(foot.rotation), flat = toe.clone().applyAxisAngle(Y, fy); foot.position.copy(at).add(flat).sub(rt); foot.updateMatrix();
      const an = v3(-.03, .1, 0).applyMatrix4(foot.matrix), hip = pel.clone().addScaledVector(rh, sd * .088).add(v3(0, -.045, 0)), ff = v3(1, 0, 0).applyAxisAngle(Y, fy).lerp(fh, .5).normalize(), kn = joint(hip, an, .425, .405, ff);
      const hem = v3(-.018, .042, 0).applyMatrix4(foot.matrix), side = v3().crossVectors(ff, Y).normalize();
      for (let j = 0; j < 26; j++) {
        const t = j / 25, p = limb(hip, kn, hem, t), T = limb(hip, kn, hem, Math.min(1, t + .04)).sub(limb(hip, kn, hem, Math.max(0, t - .04))).normalize(), A = side.clone().addScaledVector(T, -side.dot(T)).normalize(), B = v3().crossVectors(A, T);
        const w = mix(.104, .098, smooth(0, .5, t)) + .016 * smooth(.55, 1, t), d = mix(.128, .108, smooth(0, .45, t)) + .02 * smooth(.6, 1, t);
        const fold = a => (.05 * Math.sin(t * 58 + a * 1.5) * smooth(.72, .95, t) + .03 * Math.sin(t * 40 - a * 2) * Math.exp(-(((t - .5) / .12) ** 2)) + .035 * Math.sin(a * 3 + sd) * smooth(.15, .6, t));
        this.legs[i].ring(j, p, A, B, w, d, fold); const a = sd > 0 ? 0 : Math.PI, m = 1 + fold(a); this.seams[i].ring(j, p.clone().addScaledVector(A, sd * w * m), A, B, .0016, .0022);
      }
      this.legs[i].done(); this.seams[i].done();
    });
    this.tab.position.copy(pel).addScaledVector(rh, .158).addScaledVector(fh, -.07).add(v3(0, -.075, 0)); this.tab.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(rh, Y, fh.clone().negate()));
    return r;
  }
}
