// 進行・入力・カメラ・表示
const $ = id => document.getElementById(id), store = { get() { try { return JSON.parse(localStorage.getItem('uchippanashi') || '{}'); } catch { return {}; } }, set(o) { try { localStorage.setItem('uchippanashi', JSON.stringify(o)); } catch { /* 保存できなくても遊べる */ } } };
const save = { club: 3, assist: false, sound: true, cam: matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 0, log: [], best: 0, ...store.get() };
const persist = () => store.set(save);

const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
const scene = new THREE.Scene(); scene.fog = new THREE.Fog(0xe6d6cf, 110, 460);
const cam = new THREE.PerspectiveCamera(48, 1, .05, 1200);
scene.add(new THREE.HemisphereLight(0xd3e3ff, 0x8a9078, 1.9));
const sun = new THREE.DirectionalLight(0xffe2bf, 2.3); sun.position.set(3.5, 7, 4.5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 5; sun.shadow.bias = -.0004; sun.shadow.normalBias = .012;
Object.assign(sun.shadow.camera, { left: -2.6, right: 2.6, top: 2.6, bottom: -2.6, near: 1, far: 16 }); scene.add(sun);
const rim = new THREE.DirectionalLight(0xbfd8ff, 2.2); rim.position.set(-4, 4, -8); scene.add(rim);
const { flags, screen } = buildRange(scene);
const player = new THREE.Group(); scene.add(player); const golfer = new Golfer(player);
const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 24, 16), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .3, emissive: 0x555555 })); ball.castShadow = true; scene.add(ball);
const tee = new THREE.Mesh(new THREE.CylinderGeometry(.011, .015, .036, 12), std(0xf08a3c)); tee.position.y = .017; scene.add(tee);

// 弾道の軌跡(常にカメラを向く帯)
const TN = 420, tp = new THREE.BufferAttribute(new Float32Array(TN * 6), 3), tg = new THREE.BufferGeometry(); tg.setAttribute('position', tp);
{ const ix = []; for (let i = 0; i < TN - 1; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); tg.setIndex(ix); }
const trail = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .85, side: THREE.DoubleSide, depthWrite: false, fog: false })); trail.frustumCulled = false; scene.add(trail);
let pts = [];
function drawTrail() {
  const n = Math.min(TN, pts.length), d = v3(), e = v3(), px = 2 * Math.tan(rad(cam.fov / 2)) / $('view').clientHeight;
  for (let i = 0; i < n; i++) {
    const p = pts[i]; d.copy(pts[Math.min(n - 1, i + 1)]).sub(pts[Math.max(0, i - 1)]); e.copy(p).sub(cam.position); const w = e.length() * px * 1.6 * mix(.3, 1, i / n); d.cross(e).normalize().multiplyScalar(w);
    tp.setXYZ(i * 2, p.x + d.x, p.y + d.y, p.z + d.z); tp.setXYZ(i * 2 + 1, p.x - d.x, p.y - d.y, p.z - d.z);
  }
  tp.needsUpdate = true; tg.setDrawRange(0, Math.max(0, n - 1) * 6); trail.visible = n > 1;
}

// 音
let ac; const noise = (dur, f, q, vol, type = 'bandpass', at = 0) => {
  if (!save.sound || !ac) return; const n = ac.sampleRate * dur, b = ac.createBuffer(1, n, ac.sampleRate), c = b.getChannelData(0); for (let i = 0; i < n; i++) c[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3;
  const s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = b; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = vol; s.connect(fl).connect(g).connect(ac.destination); s.start(ac.currentTime + at);
};
const wakeAudio = () => { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch { /* 音なしで続行 */ } };
const sfx = { hit: s => { noise(.07, club().wood ? 2600 : 3800, 2, 1.6 * s); noise(.12, 700, 1, .9 * s); }, whoosh: () => noise(.3, 900, .8, .25), net: () => noise(.35, 420, .7, .5, 'lowpass'), ground: () => noise(.08, 260, 1, .6, 'lowpass') };

// 状態: ready → back → down → fly → ready
let st = 'ready', T = 0, power = 0, err = null, aim = 0, mode = 'free', shot = null, live = null, acc = 0, follow = 0, replay = null, last = null, hold = 0, rest = 0, land = null, rise = 1, meterV = 0;
const game = { n: 0, pts: 0, target: 0, list: [] }, club = () => CLUBS[save.club], UP = 1.0, WIN = .15, downT = () => .5 + .35 * power;
const X = v => 12 + v * 76;                                   // メーター上の位置(%)
let target = null;

function marks() {
  const c = club(); $('ticks').innerHTML = [.25, .5, .75, 1].map(p => `<span style="left:${X(p)}%">${Math.round(carry(launch(c, p, 0, 0)).yd)}yd</span>`).join('') + `<span style="left:12%;transform:translateX(-50%)">芯</span>`;
  let h = false;
  if (mode === 'game' && save.assist) { const g = GREENS[game.target]; let a = .02, b = 1.1; for (let i = 0; i < 16; i++) { const m = (a + b) / 2; carry(launch(c, m, 0, 0), true).yd < g.yd ? a = m : b = m; } if (a < 1.09) { h = true; $('hint').style.left = X(a) + '%'; } }
  $('hint').hidden = !h;
}
function ui() {
  $('clubs').innerHTML = CLUBS.map((c, i) => `<button data-i="${i}" aria-pressed="${i === save.club}" aria-label="${c.name}">${c.id}</button>`).join('');
  $('aT').textContent = aim ? (aim < 0 ? '左 ' : '右 ') + Math.abs(aim) + '°' : '正面';
  $('bCam').textContent = '視点: ' + ['追尾', '後方', '正面'][save.cam]; $('bAst').setAttribute('aria-pressed', save.assist); $('bSnd').setAttribute('aria-pressed', save.sound);
  $('mFree').setAttribute('aria-pressed', mode === 'free'); $('mGame').setAttribute('aria-pressed', mode === 'game');
  $('goal').hidden = mode !== 'game' || !$('log').hidden || !$('end').hidden; const g = GREENS[game.target];
  $('goal').innerHTML = `${Math.min(10, game.n + 1)}球目 / 10球<b>${g.yd}yd</b>${g.x < 0 ? '左' : '右'}のグリーンを狙う<br>合計 ${game.pts}点`;
  flags.forEach((f, i) => { const on = mode === 'game' && i === game.target; f.r.visible = on; f.f.material.color.set(mode === 'free' || on ? 0xff4b33 : 0xf6f7f2); });
  marks(); label();
}
function label() {
  const t = { ready: 'スイング', back: 'パワー決定', down: save.assist ? '…' : 'インパクト', fly: '次の球へ' }[st]; $('swing').textContent = replay ? '再生を終える' : t;
  $('bRep').disabled = !last || st !== 'ready' || !!replay;
  const m = replay ? '' : st === 'ready' ? (rest < 3 && !last ? 'タップ(スペースキー)で始動。2回目でパワー' + (save.assist ? 'を決める' : '、3回目を白い線で') : '') : st === 'back' ? '打ちたい距離でタップ' : st === 'down' && !save.assist ? '白い線に合わせてタップ' : '';
  $('toast').textContent = m; $('toast').hidden = !m;
}
function setClub(i) { if (st !== 'ready' || replay) return; save.club = (i + CLUBS.length) % CLUBS.length; golfer.setClub(club()); reset(); persist(); ui(); $('clubs').children[save.club].scrollIntoView({ block: 'nearest', inline: 'center' }); }
function setAim(d) { if (st !== 'ready' || replay) return; aim = Math.max(-20, Math.min(20, aim + d)); ui(); }
function reset() { st = 'ready'; T = 0; power = 0; err = null; live = null; land = null; follow = 0; meterV = 0; rise = 0; pts = []; golfer.look.set(0, 0, 0); ball.scale.setScalar(1); tee.visible = club().tee > 0; }
function tap() {
  wakeAudio(); if (replay) return endReplay(); if (!$('end').hidden) return;
  if (st === 'ready') { if (rise < 1) return; st = 'back'; T = 0; $('shot').hidden = true; }
  else if (st === 'back') { if (T < .12) return; startDown(); }
  else if (st === 'down') { if (err === null && !save.assist && T > .1) err = (T - downT()) / WIN; }
  else if (T > .8) next();
  label();
}
function startDown() { power = Math.min(1.1, T / UP); st = 'down'; T = 0; err = null; hold = 0; if (save.assist) err = (Math.random() - .5) * .5; label(); }
function strikeBall() {
  if (!replay) { err = Math.max(-1.6, Math.min(1.6, err ?? 1.6)); shot = launch(club(), power, err, aim); last = { shot, power, club: save.club, aim }; }
  live = { p: [...shot.p], v: [...shot.v], spin: shot.spin, tilt: shot.tilt }; st = 'fly'; T = 0; acc = 0; follow = 0; land = null; pts = [v3(...live.p)]; tee.visible = false;
  sfx.hit(.4 + .6 * power); if (!replay) result(); label();
}
function result() {
  const c = carry(shot), e = shot.e, a = Math.abs(e);
  const name = shot.kind || (a < .22 ? 'ナイスショット' : a < .55 ? (e < 0 ? 'ドロー' : 'フェード') : e < 0 ? 'フック' : 'スライス'), sd = Math.round(Math.abs(c.side));
  $('shot').innerHTML = `<strong>${name}</strong><b>${Math.round(c.yd)}</b> yd<dl><dt>左右のずれ</dt><dd>${sd ? (c.side < 0 ? '左 ' : '右 ') + sd + ' yd' : 'なし'}</dd><dt>ボール初速</dt><dd>${shot.v0.toFixed(1)} m/s</dd><dt>打ち出し角</dt><dd>${shot.la.toFixed(1)}°</dd><dt>スピン</dt><dd>${Math.round(shot.spin / 10) * 10} rpm</dd><dt>最高点</dt><dd>${c.top.toFixed(0)} m</dd></dl><span id="pt"></span>`; $('shot').hidden = false;
  save.log.push({ c: club().id, y: Math.round(c.yd), s: +c.side.toFixed(1), f: Math.round(c.fwd) }); save.log = save.log.slice(-60); persist(); drawLog();
}
function scoreLanding() {
  if (land || replay) return; land = [live.p[0], live.p[2]]; if (mode !== 'game') return;
  const g = GREENS[game.target], d = Math.hypot(land[0] - g.x, land[1] - g.z), p = Math.max(0, Math.round(100 * (1 - Math.max(0, d - .5) / 16)));
  game.pts += p; game.n++; game.list.push(p); $('pt').textContent = `ピンまで ${(d / YD).toFixed(1)}yd / ${p}点`; $('goal').lastChild.textContent = `合計 ${game.pts}点`;
}
function next() {
  if (live && !live.done) for (let i = 0; i < 6000 && !land; i++) { if (stepRange(live, 1 / 240)) scoreLanding(); }  // 早送りしても採点する
  scoreLanding();
  reset(); if (mode === 'game') { if (game.n >= 10) return finish(); game.target = (game.target + 1 + (game.n % 4 === 3)) % 3; } ui();
}
function finish() {
  const rec = game.pts > save.best; save.best = Math.max(save.best, game.pts); persist();
  $('end').innerHTML = `<h2>${rec ? '自己ベスト更新' : '10球終了'}</h2><b>${game.pts}</b><p>1000点満点 / 自己ベスト ${save.best}点</p><p>${game.list.join('、')}</p><button id="again">もう一度</button> <button id="quit">フリー練習へ</button>`; $('end').hidden = false; $('shot').hidden = true; $('log').hidden = true; $('bLog').setAttribute('aria-pressed', false);
  $('again').onclick = () => setMode('game'); $('quit').onclick = () => setMode('free'); $('goal').hidden = true; label();
}
function setMode(m) { if (replay) endReplay(); mode = m; Object.assign(game, { n: 0, pts: 0, target: 0, list: [] }); $('end').hidden = true; $('shot').hidden = true; reset(); ui(); }
function startReplay() { if (!last || st !== 'ready') return; replay = { club: save.club, aim, t: 0 }; save.club = last.club; aim = last.aim; golfer.setClub(club()); reset(); rise = 1; shot = last.shot; power = last.power; err = shot.e; st = 'down'; T = -.9; label(); }
function endReplay() { save.club = replay.club; aim = replay.aim; replay = null; golfer.setClub(club()); reset(); ui(); }
function drawLog() {
  $('bClr').disabled = !save.log.length; const cv = $('map'), w = cv.clientWidth, h = cv.clientHeight; if (!w) return; const r = Math.min(2, devicePixelRatio), g = cv.getContext('2d'); cv.width = w * r; cv.height = h * r; g.scale(r, r); const y = d => h - 12 - d / 270 * (h - 20), x = s => w / 2 + s / 270 * (h - 20) * 1.4;
  g.font = '600 13px "Barlow Condensed",sans-serif'; g.fillStyle = '#dff0df'; g.strokeStyle = '#ffffff44'; for (const d of [50, 100, 150, 200, 250]) { g.beginPath(); g.moveTo(30, y(d)); g.lineTo(w, y(d)); g.stroke(); g.fillText(d, 6, y(d) + 4); }
  save.log.forEach((s, i) => { g.fillStyle = i === save.log.length - 1 ? '#ff4b33' : '#ffffffc0'; g.beginPath(); g.arc(x(s.s), y(s.f), i === save.log.length - 1 ? 5 : 3, 0, 7); g.fill(); });
  const id = club().id, m = save.log.filter(s => s.c === id); $('logt').textContent = save.log.length ? `直近${save.log.length}球。赤が最後の球。` + (m.length ? `${id}は${m.length}球で平均${Math.round(m.reduce((a, s) => a + s.y, 0) / m.length)}yd、最長${Math.max(...m.map(s => s.y))}yd。` : '') : 'まだ打球がありません。打つと落下点が並びます。';
}

// カメラ
const cp = v3(1, 1.6, 5), ct = v3(0, 1, 0);
function camera(dt) {
  const asp = cam.aspect, wide = asp > 1, p = v3(), t = v3(); let k = 5, fov = wide ? 44 : 58;
  if (replay) { const a = .35 + replay.t * .22; p.set(Math.cos(a) * 3.3 - .4, 1.35, Math.sin(a) * 3.1); t.set(-.35, .98, 0); fov = wide ? 42 : 60; }
  else if (save.cam === 2) { p.set(wide ? 3.5 : 3.9, 1.25, .1); t.set(-.4, 1.0, -.05); }
  else { p.set(.1, 1.62, wide ? 4.5 : 4.7); t.set(wide ? -.15 : -.2, wide ? 1.22 : 1.5, -1); }
  if (!replay && save.cam === 0 && st === 'fly' && T > .75 && live) {
    follow = Math.min(1, follow + dt * .8); const e = smooth(0, 1, follow), b = ball.position, back = v3(b.x * .75, Math.max(b.y * .8 + 1.6, groundY(b.x, b.z) + 2.4), Math.min(4.7, b.z + 15)); if (back.z > -4) back.y = Math.min(back.y, 2.4);
    p.lerp(back, e); t.lerp(b, e); k = 6;
  }
  screen.visible = cp.x < 1.2;                                // 正面カメラの手前に来る仕切りは隠す
  const f = 1 - Math.exp(-k * dt); cp.lerp(p, f); ct.lerp(t, f); cam.position.copy(cp); cam.lookAt(ct); if (Math.abs(cam.fov - fov) > .05) { cam.fov = mix(cam.fov, fov, f); cam.updateProjectionMatrix(); }
}
function size() { const m = $('view'), w = m.clientWidth, h = m.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); drawLog(); }
const ro = new ResizeObserver(size); ro.observe($('view'));

let clock = 0;
function update(dt) {
  clock += dt; if (replay) { replay.t += dt; dt *= T < 0 ? 1 : .22; } T += dt; rest = st === 'ready' ? rest + dt : 0; if (rise < 1) rise = Math.min(1, rise + dt * 2.2);
  let s = { b: 0, breath: Math.sin(clock * 1.7) * .003 };
  if (st === 'back') { const q = Math.min(1.1, T / UP); meterV = q; s = { b: mix(0, mix(.42, 1, q), smooth(0, .25, q)) }; if (T >= UP * 1.1) startDown(); }
  if (st === 'down') {
    const D = downT(), u = clamp01(T / D); meterV = power * (1 - T / D); s = { d: u ** 2.1, power };
    if (u > .72 && !hold) { hold = 1; sfx.whoosh(); }
    if (T >= D && (err !== null || T >= D + WIN * 1.15)) strikeBall();
  }
  if (st === 'fly') {
    s = { f: clamp01(T / .75), power };
    acc += dt; let n = 0;
    while (acc > 1 / 240) { acc -= 1 / 240; if (live.done) continue; const ev = stepRange(live, 1 / 240); if (ev === 'net') { if (live.v[1] ** 2 + live.v[2] ** 2 > .2) sfx.net(); scoreLanding(); } if (ev === 'ground') { if (Math.abs(live.v[1]) > .8) sfx.ground(); scoreLanding(); } if (++n % 4 === 0 && !land && pts.length < TN) pts.push(v3(...live.p)); }
    golfer.look.lerp(T < .18 ? v3() : v3(...live.p).applyAxisAngle(v3(0, 1, 0), rad(aim)), 1 - Math.exp(-7 * dt));
    if (replay ? T > 1.1 : (live.done || T > 11 || (land && T > 3.2 && live.p[2] < NET.z + 4 && live.roll))) { if (replay) endReplay(); else if ((live.wait = (live.wait || 0) + dt) > 1.6) next(); }
  }
  golfer.pose(s); player.rotation.y = -rad(aim);
  if (live) { ball.position.set(...live.p); ball.scale.setScalar(Math.max(1, ball.position.distanceTo(cam.position) * .0022 / BALL_R)); }
  else ball.position.set(0, mix(-.03, BALL_R + club().tee, smooth(0, 1, rise)), 0);
  if (club().tee) tee.position.y = .017 - .05 * (1 - smooth(0, 1, rise));
  if (mode === 'game') flags[game.target].r.scale.setScalar(1 + .12 * Math.sin(clock * 4));
  $('cur').style.left = Math.max(.5, X(meterV)) + '%'; $('setp').hidden = st !== 'down' && st !== 'fly'; $('setp').style.left = X(power) + '%';
  const zw = WIN * .55 * (st === 'down' || st === 'fly' ? power : .8) / downT(); $('zone').style.left = Math.max(0, X(-zw)) + '%'; $('zone').style.width = X(zw) - Math.max(0, X(-zw)) + '%';
}
let prev = 0; function frame(t) { const dt = Math.min(.05, (t - prev) / 1000 || 0); prev = t; update(dt); camera(dt); drawTrail(); renderer.render(scene, cam); requestAnimationFrame(frame); }

$('view').addEventListener('pointerdown', tap);
$('swing').addEventListener('pointerdown', e => { e.preventDefault(); tap(); }); $('swing').addEventListener('click', e => { if (e.detail === 0) tap(); });
$('clubs').onclick = e => { const b = e.target.closest('button'); if (b) setClub(+b.dataset.i); };
$('aL').onclick = () => setAim(-1); $('aR').onclick = () => setAim(1);
$('bCam').onclick = () => { save.cam = (save.cam + 1) % 3; persist(); ui(); }; $('bSnd').onclick = () => { save.sound = !save.sound; persist(); ui(); };
$('bAst').onclick = () => { if (st === 'down') return; save.assist = !save.assist; persist(); ui(); }; $('bRep').onclick = startReplay;
$('bLog').onclick = () => { $('log').hidden = !$('log').hidden; $('bLog').setAttribute('aria-pressed', !$('log').hidden); ui(); drawLog(); }; $('bClr').onclick = () => { save.log = []; persist(); drawLog(); };
$('mFree').onclick = () => setMode('free'); $('mGame').onclick = () => setMode('game');
addEventListener('keydown', e => {
  if (e.repeat && e.code === 'Space') return e.preventDefault(); const other = e.target.closest?.('button') && e.target.id !== 'swing';
  if (e.code === 'Space' && !other) { e.preventDefault(); tap(); }
  const k = { ArrowLeft: () => setAim(-1), ArrowRight: () => setAim(1), ArrowUp: () => setClub(save.club - 1), ArrowDown: () => setClub(save.club + 1), KeyC: () => $('bCam').click(), KeyR: startReplay }[e.code]; if (k && !e.metaKey && !e.ctrlKey) { e.preventDefault(); k(); }
});
addEventListener('keyup', e => { if (e.code === 'Space' && e.target.id === 'swing') e.preventDefault(); });

golfer.setClub(club()); reset(); rise = 1; ui(); size(); $('load').remove(); requestAnimationFrame(frame);
