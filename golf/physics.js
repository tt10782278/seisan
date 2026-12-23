// 弾道計算。単位は m / 秒。打席のボール位置が原点、-z が打ち出し方向。
const YD = 0.9144, BALL_R = 0.02135;
const NET = { z: -106, x: 36, top: 44 };
// v: ボール初速, la: 打ち出し角(度), spin: rpm, len: 手元からヘッドまでの長さ
const CLUBS = [
  { id: '1W', name: 'ドライバー', v: 66, la: 13, spin: 2700, len: 1.02, loft: 10, tee: .035, wood: 1 },
  { id: '3W', name: '3番ウッド', v: 61.5, la: 12.5, spin: 3600, len: .97, loft: 15, tee: 0, wood: .78 },
  { id: '5I', name: '5番アイアン', v: 53, la: 14.5, spin: 5000, len: .84, loft: 25, tee: 0 },
  { id: '7I', name: '7番アイアン', v: 48.5, la: 17.5, spin: 6500, len: .80, loft: 32, tee: 0 },
  { id: '9I', name: '9番アイアン', v: 44.5, la: 22, spin: 7900, len: .775, loft: 41, tee: 0 },
  { id: 'PW', name: 'ピッチング', v: 41, la: 25, spin: 8700, len: .76, loft: 46, tee: 0 },
  { id: 'SW', name: 'サンド', v: 34.5, la: 31, spin: 9500, len: .75, loft: 56, tee: 0 },
];
// 狙うグリーン(x, z は中心, rx/rz は半径)
const GREENS = [
  { yd: 40, x: -5, rx: 9, rz: 6 }, { yd: 70, x: 13, rx: 9, rz: 6.5 }, { yd: 95, x: -8, rx: 11, rz: 7 },
].map(g => ({ ...g, z: -Math.sqrt((g.yd * YD) ** 2 - g.x ** 2) }));

const smooth = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
function groundY(x, z) {
  if (z > -2.2) return 0;
  let y = -.35 + 5.4 * smooth(20, 118, -z);
  for (const g of GREENS) {
    const q = Math.hypot((x - g.x) / g.rx, (z - g.z) / g.rz);
    y += 1.15 * (1 - smooth(.8, 1.35, q));
  }
  return y;
}

function launch(club, power, err, aim) {
  const over = power > 1 ? 1.5 : 1, e = err * over, a = Math.abs(e);
  let v = club.v * (.25 + .75 * power) * (1 - .1 * Math.min(a, 1.5) ** 2), la = club.la, spin = club.spin * (.4 + .6 * power), kind = '';
  if (e < -1.15) { v *= .55; la *= .8; spin *= .5; kind = 'ダフリ'; }
  else if (e > 1.15) { v *= .8; la = 3; spin *= .25; kind = 'トップ'; }
  const dir = aim + e * 2.4, tilt = e * 13, h = dir * Math.PI / 180, l = la * Math.PI / 180;
  return { p: [0, BALL_R + club.tee, 0], v: [v * Math.cos(l) * Math.sin(h), v * Math.sin(l), -v * Math.cos(l) * Math.cos(h)], spin, tilt: tilt * Math.PI / 180, v0: v, la, dir, kind, e };
}

// 空気抵抗とマグヌス力で 1 ステップ進める
function stepAir(b, dt) {
  const [x, y, z] = b.v, s = Math.hypot(x, y, z) || 1e-6, w = b.spin * Math.PI / 30, S = w * BALL_R / s;
  const k = .5 * 1.2 * Math.PI * BALL_R ** 2 / .0459, cd = .215 + .2 * Math.min(S, .6), cl = Math.min(.3, .47 * S ** .5);
  const h = Math.hypot(x, z) || 1e-6, rx = -z / h, rz = x / h, ct = Math.cos(b.tilt), st = Math.sin(b.tilt);
  const ax = rx * ct, ay = -st, az = rz * ct, vx = x / s, vy = y / s, vz = z / s, L = k * cl * s * s, D = k * cd * s;
  b.v[0] += (L * (ay * vz - az * vy) - D * x) * dt;
  b.v[1] += (L * (az * vx - ax * vz) - D * y - 9.81) * dt;
  b.v[2] += (L * (ax * vy - ay * vx) - D * z) * dt;
  b.spin *= 1 - .04 * dt;
  for (let i = 0; i < 3; i++) b.p[i] += b.v[i] * dt;
}

// ネットがない平地だったときの推定キャリー(ヤード)。ground=true なら場内の地形に落ちる地点
function carry(shot, ground) {
  const b = { p: [...shot.p], v: [...shot.v], spin: shot.spin, tilt: shot.tilt };
  let top = 0;
  for (let t = 0; t < 14; t += .005) {
    stepAir(b, .005); top = Math.max(top, b.p[1]);
    if (b.v[1] < 0 && b.p[1] <= (ground ? groundY(b.p[0], b.p[2]) : 0) + BALL_R) break;
  }
  return { yd: Math.hypot(b.p[0], b.p[2]) / YD, side: b.p[0] / YD, fwd: -b.p[2] / YD, top, x: b.p[0], z: b.p[2] };
}

// 場内の実際の動き。戻り値はイベント名
function stepRange(b, dt) {
  let ev = '';
  if (b.roll) {
    const e = .05, [x, , z] = b.p, gx = (groundY(x + e, z) - groundY(x - e, z)) / (2 * e), gz = (groundY(x, z + e) - groundY(x, z - e)) / (2 * e);
    const s = Math.hypot(b.v[0], b.v[2]), f = 2.6 * dt;
    if (s < f + .02 && Math.hypot(gx, gz) < .3) { b.done = true; return 'stop'; }
    b.v[0] += -gx * 6 * dt - b.v[0] / (s || 1) * f; b.v[2] += -gz * 6 * dt - b.v[2] / (s || 1) * f; b.v[1] = 0;
    b.p[0] += b.v[0] * dt; b.p[2] += b.v[2] * dt; b.p[1] = groundY(b.p[0], b.p[2]) + BALL_R;
  } else {
    stepAir(b, dt);
    const g = groundY(b.p[0], b.p[2]) + BALL_R;
    if (b.p[1] < g && b.v[1] < 0) {
      b.p[1] = g; ev = 'ground';
      const imp = -b.v[1], grip = b.spin > 5000 ? .35 : .62;
      b.v[0] *= grip; b.v[2] *= grip; b.v[1] = imp * .34; b.spin *= .3; b.tilt = 0;
      if (b.v[1] < .5) b.roll = true;
    }
  }
  const [x, y, z] = b.p;
  if (y < NET.top) {
    if (z < NET.z && b.v[2] < 0) { b.p[2] = NET.z; b.v[2] *= -.06; b.v[0] *= .12; b.v[1] *= .12; b.spin = 0; ev = 'net'; }
    if (Math.abs(x) > NET.x && x * b.v[0] > 0) { b.p[0] = Math.sign(x) * NET.x; b.v[0] *= -.06; b.v[1] *= .12; b.v[2] *= .12; b.spin = 0; ev = 'net'; }
  } else if (z < NET.z - 30) b.done = true;
  return ev;
}
if (typeof module !== 'undefined') module.exports = { CLUBS, GREENS, launch, carry, stepRange, YD };
