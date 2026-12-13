// BGMと効果音（2026-11-23）
// BGM: 今いる場所・階・戦闘から自動で選ぶ。効果音: エフェクトや出来事に合わせて鳴らす
// iPhoneは最初に画面に触るまで音を出せないので、最初のタッチで音をまとめて「起こす」
const SND = (() => {
  // iPhone対策（2026-11-23）:
  //  ・BGMは <audio> 1本で流す（マナーモードでも鳴る。iPhoneは音量を変えられないので、そのままの音量）
  //  ・効果音と環境音は WebAudio で鳴らす（https で開いたとき）。マナーモードで消えないよう audioSession を playback にする
  //  ・最初のタッチの中で音を「起こす」
  const BGM_DIR = 'assets/bgm/', SFX_DIR = 'assets/sfx/';
  const VOL = { bgm: .8, amb: .3, sfx: 1 };  /* 2026-11-25: 音の大きさをファイルでそろえた（効果音は大きく、曲は小さく） */
  let on = true; try { on = localStorage.getItem('tower_sound') !== 'off'; } catch (e) {}
  let unlocked = false, ac = null, master = null;
  const web = /^https?:/.test(location.protocol) && (window.AudioContext || window.webkitAudioContext);
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
  const SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';

  // BGM
  const music = new Audio(); music.loop = true; music.preload = 'auto'; music.playsInline = true; music.setAttribute('playsinline', '');
  let cur = '', fade = 0;
  const mvol = v => { try { music.volume = Math.max(0, Math.min(1, v)); } catch (e) {} };
  function startMusic() { if (!on || !unlocked || !cur) return; const p = music.play(); if (p && p.catch) p.catch(() => {}); }
  // 2026-12-13 Daichiさん: エンディングはヒロインの曲（romantic）、地下水路（6〜10階）は1〜5階と同じ曲
  const BGM_ALIAS = { ending: 'romantic', stage_creepy: 'stage_dungeon' };
  function bgm(key) {
    key = BGM_ALIAS[key] || key;
    if (!key || cur === key) return;
    cur = key; clearInterval(fade);
    const go = () => { music.src = BGM_DIR + key + '.m4a'; music.currentTime = 0; mvol(on ? VOL.bgm : 0); startMusic(); };
    if (!music.src || music.paused) { go(); return; }
    let v = music.volume; fade = setInterval(() => { v -= .08; if (v <= .02) { clearInterval(fade); go(); } else mvol(v); }, 40);
  }

  // 効果音・環境音（WebAudio。読めなければ <audio> で代わりに鳴らす）
  const bufs = {}, loading = {};
  function load(key) {
    if (bufs[key] || loading[key]) return loading[key];
    loading[key] = fetch(SFX_DIR + key + '.mp3').then(r => r.arrayBuffer()).then(b => new Promise((ok, ng) => ac.decodeAudioData(b, ok, ng))).then(d => (bufs[key] = d)).catch(() => null);
    return loading[key];
  }
  const pool = Array.from({ length: 6 }, () => { const a = new Audio(); a.playsInline = true; return a; }); let pi = 0;
  // 2026-11-25: 長い効果音が鳴りっぱなしにならないように、長さに上限をつける（秒）
  // 戦闘中: ふつうは1.4秒、大きな魔法などは2.2秒。勝利・レベルアップ・遭遇などはそのまま。戦闘の外: 3秒（勝利・レベルアップはそのまま）
  const KEEP = new Set(['win', 'levelup', 'encounter', 'bossstep', 'fall', 'chest', 'item', 'cry_beast', 'cry_skeleton', 'cry_golem', 'goblin']);
  const BIG = new Set(['fire3', 'thunder3', 'blizzard', 'explosion', 'holy', 'dark', 'heal3', 'heal', 'magic', 'rockbreak']);
  function sfxCap(key, max) {
    if (KEEP.has(key)) return max || 0;
    const inBattle = typeof mode !== 'undefined' && mode === 'battle';
    const c = inBattle ? (BIG.has(key) ? 2.2 : 1.4) : 3;
    return max ? Math.min(max, c) : c;
  }
  function sfx(key, opt = {}) {
    if (!on || !unlocked || !key) return;
    const fire = () => {
      if (ac && master) {
        const cap = sfxCap(key, opt.max);
        const run = b => { if (!b) return; const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; const v = VOL.sfx * (opt.vol || 1); g.gain.value = v; s.connect(g).connect(master); const t0 = ac.currentTime; s.start();
          if (cap && b.duration > cap) { const fd = Math.min(.35, cap * .3); g.gain.setValueAtTime(v, t0 + cap - fd); g.gain.linearRampToValueAtTime(0, t0 + cap); s.stop(t0 + cap + .02); } };  // 長い音は、途中でそっと消す
        if (bufs[key]) run(bufs[key]); else load(key).then(run);
        return;
      }
      const a = pool[pi++ % pool.length]; a.src = SFX_DIR + key + '.mp3'; a.volume = Math.min(1, VOL.sfx * (opt.vol || 1)); const p = a.play(); if (p && p.catch) p.catch(() => {}); { const cap = sfxCap(key, opt.max); if (cap) setTimeout(() => a.pause(), cap * 1000); }
    };
    if (opt.delay) setTimeout(fire, opt.delay); else fire();
  }
  let ambKey = '', ambSrc = null, ambEl = null;
  function ambience(key) {
    key = key || ''; if (key === ambKey) return; ambKey = key;
    if (ambSrc) { try { ambSrc.stop(); } catch (e) {} ambSrc = null; }
    if (ambEl) { ambEl.pause(); }
    if (!key || !on || !unlocked) return;
    if (ac && master) { load(key).then(b => { if (!b || ambKey !== key) return; const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; s.loop = true; g.gain.value = VOL.amb; s.connect(g).connect(master); s.start(); ambSrc = s; }); return; }
    ambEl = ambEl || new Audio(); ambEl.loop = true; ambEl.src = SFX_DIR + key + '.mp3'; ambEl.volume = VOL.amb; const p = ambEl.play(); if (p && p.catch) p.catch(() => {});
  }

  function unlock() {
    if (unlocked) { if (ac && ac.state !== 'running') ac.resume(); if (on && cur && music.paused) startMusic(); return; }
    unlocked = true;
    if (web) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); master = ac.createGain(); master.gain.value = on ? 1 : 0; { const cp = ac.createDynamicsCompressor(); cp.threshold.value = -6; cp.knee.value = 6; cp.ratio.value = 8; cp.attack.value = .003; cp.release.value = .15; master.connect(cp).connect(ac.destination); }  /* 重なっても割れないように */ ac.resume(); const s = ac.createBufferSource(); s.buffer = ac.createBuffer(1, 1, 22050); s.connect(ac.destination); s.start(0); } catch (e) { ac = null; } }
    // <audio> をタッチの中で一度鳴らしておく（これで後から曲を替えても鳴る）
    if (!music.src) music.src = SILENT; { const p = music.play(); if (p && p.catch) p.catch(() => {}); }
    for (const a of pool) { a.src = SILENT; const p = a.play(); if (p && p.catch) p.catch(() => {}); }
    cur = ''; tick(true);
    // よく使う効果音を先に読んでおく
    if (ac) ['select', 'w_sword', 'hit', 'swing', 'door', 'win', 'heal1', 'step_stone_1', 'step_stone_2', 'step_stone_3', 'walk_town', 'item'].forEach(load);
  }
  // iPhoneは touchend / click の中でないと音を起こせない（touchstart や pointerdown ではだめ）
  ['touchend', 'click', 'keydown'].forEach(ev => window.addEventListener(ev, unlock, { capture: true, passive: true }));
  // アプリに戻ってきたとき、止まった音を戻す
  document.addEventListener('visibilitychange', () => { if (document.hidden) { music.pause(); if (ac) ac.suspend(); } else if (unlocked) { if (ac) ac.resume(); startMusic(); } });

  // ?debug をつけて開くと、音の状態を画面の下に出す
  if (/debug/.test(location.search)) setInterval(() => {
    let d = document.getElementById('snddbg'); if (!d) { d = document.createElement('div'); d.id = 'snddbg'; d.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:999;font:11px monospace;background:#000c;color:#0f0;padding:4px;white-space:pre-wrap'; document.body.appendChild(d); }
    d.textContent = `unlocked=${unlocked} on=${on} ac=${ac ? ac.state : 'none'} web=${!!web}\nbgm=${cur} paused=${music.paused} ready=${music.readyState} err=${music.error ? music.error.code : '-'} t=${music.currentTime.toFixed(1)}\nsfx読込=${Object.keys(bufs).length}`;
  }, 500);
  function toggle() {
    on = !on; try { localStorage.setItem('tower_sound', on ? 'on' : 'off'); } catch (e) {}
    if (master) master.gain.value = on ? 1 : 0;
    if (on) { mvol(VOL.bgm); startMusic(); const k = ambKey; ambKey = ''; ambience(k); } else { music.pause(); const k = ambKey; ambience(''); ambKey = k; }
    return on;
  }
  // 今の状況から、流すBGMと環境音を決める
  // ending: エンディング用（場面ができたら SND.bgm('ending') で流す）
  let lost = false, goddess = false, scene = '';  // scene: イベント中の特別な音（'rain' など）
  function stageKey(n) {
    if (n % 10 === 0) return 'bossfloor';
    if (n <= 5) return 'stage_dungeon';
    if (n <= 10) return 'stage_creepy';
    const a = areaOf(n)[1];
    return { forest: 'stage_forest', jungle: 'stage_plain', desert: 'stage_sand', ruins: 'stage_sand', mountain: 'stage_mountain', canyon: 'stage_mountain', snow: 'stage_snow', glacier: 'stage_cloud', castle: 'stage_castle' }[a] || 'stage_dungeon';
  }
  function tick(force) {
    if (!unlocked && !force) return;
    const body = document.body.classList;
    let k = 'town', am = '';
    if (scene) k = scene;
    else if (lost) k = 'lost';
    else if (body.contains('title') || body.contains('story')) k = 'title';  // タイトルと、はじめの説明
    else if (typeof mode !== 'undefined' && mode === 'battle' && typeof B !== 'undefined' && B) k = B.m && B.m.boss ? 'boss_battle' : 'battle';
    else if (typeof mode !== 'undefined' && mode === 'dungeon' && typeof floorNo !== 'undefined') {
      k = goddess ? 'goddess' : stageKey(floorNo);
      if (!goddess && floorNo >= 6 && floorNo <= 9) am = 'amb_sewer';
      if (!goddess && typeof areaOf === 'function' && areaOf(floorNo)[1] === 'snow') am = 'amb_blizzard';
    } else if (typeof place !== 'undefined') {
      const indoor = typeof SND_INDOOR !== 'undefined' && SND_INDOOR;
      if (place === 'castle') k = 'castle';
      else if (place === 'tower') k = 'gettingready';
      else if (indoor && place === 'home') { k = 'home'; am = 'amb_birds'; }
      else if (indoor && place === 'inn') { k = 'inn'; am = 'dishes'; }
      else if (indoor && place === 'clinic') k = 'clinic';
      else if (indoor && ['weapon', 'item', 'bank', 'guild'].includes(place)) k = 'shops';
      else { k = 'town'; am = 'amb_town'; }
    }
    bgm(k); ambience(am);
  }
  setInterval(tick, 300);
  // 音量（設定から。0〜1の割合）
  function setVol(b, x) { VOL.bgm = .55 * b; VOL.amb = .25 * b; VOL.sfx = .85 * x; if (on) mvol(VOL.bgm); }
  return { sfx, bgm, toggle, setVol, tick, get unlocked() { return unlocked; }, get on() { return on; }, get now() { return cur + '|' + ambKey; }, set lost(v) { lost = v; }, set goddess(v) { goddess = v; }, set scene(v) { scene = v || ''; tick(true); },
    replay(k) { scene = k; cur = ''; tick(true); } };  // 同じ曲でも頭から流し直す（エンディングの締め）
})();
const sfx = (k, o) => SND.sfx(k, o);
let SND_INDOOR = false;
// エフェクト → 効果音
// エフェクト → 効果音（2026-11-24 見直し。SFX/battle の元の名前を書いておく）
// w_sword=剣 w_katana=刀 w_axe=斧 w_dagger=ダガー w_bow=弓矢を放つ（2026-11-24 差し替え。前後の無音を切った）
// slash=剣で斬る6（一閃だけに使う） katana=刀で斬る5 heavy=大剣で斬る swing=剣の素振り3 hit1=打撃1 hit=打撃4 punch=重いパンチ2 arrow=弓矢を放つ bite=噛みつく miss=attack_miss
// fire1=火炎魔法1 fire2=火炎魔法2 fire3=火炎魔法3 ignite=着火2 firewind=炎の風1 explosion=爆発3
// ice0=氷魔法 ice=氷魔法1 ice2=氷魔法2 ice3=氷魔法3 freeze=凍る4 icefreeze=氷魔法で凍結 blizzard=吹雪（4秒に切った）
// bolt1=雷魔法1 thunder=雷魔法2 thunder3=雷魔法3 bolt4=雷魔法4 shock1=電撃魔法1 shock2=電撃魔法2
// holy=聖魔法 dark=暗黒魔法 magic=魔法陣を展開 heal1/heal/heal3=回復魔法1/2/3 buff=ステータス治療2 poison1/2=毒魔法1/2 dash=高速移動 rockbreak=岩が真っ二つに割れる
const FX_SFX = {
  // 魔法（小・中・大で音を変える）
  m_fire1: 'ignite', m_fire2: 'fire2', m_fire3: 'fire3', m_ice1: 'ice0', m_ice2: 'ice2', m_ice3: 'blizzard', m_bolt1: 'bolt1', m_bolt2: 'thunder', m_bolt3: 'thunder3',
  m_holy1: 'holy', m_holy2: 'holy', m_holy3: 'holy', m_dark1: 'dark', m_dark2: 'dark', m_dark3: 'dark',
  // 武器・技
  slash_h: 'w_sword', slash_v: 'w_sword', slash_x: 'w_sword', flurry: 'w_sword', iai: 'slash', tsubame: 'w_katana', jin: 'slash', dark_blade: 'w_sword',
  impact: 'hit1', impact_heavy: 'punch', thrust: 'swing', arrow: 'w_bow', magic_arrow: 'magic', crit: 'hit', spark: 'hit',
  // 前からある魔法の絵
  fire_s: 'fire1', fire_l: 'fire3', explosion: 'explosion', wind: 'firewind', ice_spear: 'ice3', ice_burst: 'freeze', thunder: 'bolt4', thunder_ball: 'shock1', paralyze: 'shock2',
  holy_pillar: 'holy', holy_cross: 'holy', dark_mist: 'dark', magic_circle: 'magic', blessing: 'holy', pray: 'magic', warp: 'magic',
  heal: 'heal1', heal_leaf: 'heal3', barrier: 'buff', power: 'buff', bunshin: 'dash', afterimage: 'miss',
  poison: 'poison1', poison_bubble: 'poison2', claw: 'punch', bite: 'bite', rocks: 'rockbreak',
  // 技の部品（2026-11-25）。技ごとに snd で変えることが多い
  s_slash: 'w_sword', s_vslash: 'heavy', s_sweep: 'w_axe', s_flash: 'slash', s_thrust: 'swing', s_arrow: 'w_bow', s_sword: null, s_needle: 'hit1', s_fireslash: 'fire1', s_darkslash: 'dark',
  s_ghost: 'dash', s_fist: 'punch', s_hit: 'hit1', s_heavy: 'punch', s_shock: 'punch', s_holyhit: 'holy', s_shield: 'buff', s_barrier: 'buff', s_water: 'swing', s_sparks: 'forge2', s_sparkle: null, s_coins: 'register', s_boom: 'explosion', s_blade: 'buff',
};
// 足音（エリアごと。2026-11-24 見直し）: 1歩ごとに、エリアの足音を混ぜて選ぶ（[種類, 重み]）
// stone=革靴で歩く dirt=土の上 grass=芝生 bush=草むら sand=砂の上 snow=雪の上 wet=雨で濡れた道路
const STEP_MIX = {
  stone:    [['stone', 1]],
  forest:   [['grass', 3], ['bush', 1]],
  desert:   [['sand', 1]],
  mountain: [['dirt', 3], ['stone', 1]],
  snow:     [['snow', 1]],
  jungle:   [['bush', 3], ['grass', 1]],
  ruins:    [['sand', 2], ['stone', 2]],
  canyon:   [['dirt', 2], ['sand', 1]],
  glacier:  [['snow', 3], ['stone', 1]],
  castle:   [['stone', 1]],
};
const STEP_SFX = Object.fromEntries(Object.entries(STEP_MIX).map(([a, L]) => [a, 'step_' + L[0][0]]));
// 6〜9階は下水のような濡れた石の床。1歩ぶんに切った短い足音（3種類）をランダムに
const stepSfx = n => {
  let k = 'wet';
  if (!(n >= 6 && n <= 9)) { const L = STEP_MIX[areaOf(n)[1]] || STEP_MIX.stone, sum = L.reduce((a, b) => a + b[1], 0); let q = Math.random() * sum; k = L[0][0]; for (const [t, w] of L) if ((q -= w) < 0) { k = t; break; } }
  sfx('step_' + k + '_' + (1 + Math.floor(Math.random() * 3)), { vol: .75 });
};
// 魔物の鳴き声（戦闘の始まり）
const CRY_SFX = { rat: 'cry_beast', centipede: 'cry_beast', skeleton: 'cry_skeleton', goblin: 'goblin', golem: 'cry_golem' };
// 文の中身で鳴らす効果音（店・宿・ギルドなど）
const LOG_SFX = [[/を(買|売)った|Gで(買|売)った/, 'register'], [/お待ち！/, 'cooking', 3], [/最高到達/, 'page', 1.2], [/扉を開けた|扉を押し開けた/, 'door'], [/宝箱を開けた|宝箱を開け/, 'chest'], [/を見つけた|を手に入れた|をもらった|を拾った/, 'item'], [/カン、カン、カン/, 'forge1'], [/祈りでHP|もう大丈夫/, 'heal'], [/壁が崩れた/, 'rockbreak', 2]];
