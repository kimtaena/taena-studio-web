/* ═══════════════════════════════════════════════════════════
   피클 합동 비서실 — 픽셀 오피스 (index/app)
   - 꼬꼬(ㄱ) 캐릭터 · 오피스 맵 · 회의실 · 작업실
   - 실시간: 공개 MQTT(WSS) + BroadcastChannel + localStorage
   - 선택: Firebase Realtime Database
   ═══════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  /* ───────────── 0. 오류 표시 ───────────── */
  window.__errors = [];
  window.__v = 'v10';
  var errBox = document.getElementById('errorBar');
  function pushError(msg) {
    try {
      window.__errors.push(String(msg));
      if (errBox) {
        errBox.hidden = false;
        errBox.textContent = '⚠ ' + window.__errors.slice(-3).join(' · ');
      }
    } catch (e) { /* noop */ }
  }
  window.addEventListener('error', function (e) {
    pushError((e.message || 'script error') + ' @' + String(e.filename || '').split('/').pop() + ':' + e.lineno);
  });
  window.addEventListener('unhandledrejection', function (e) {
    var r = e.reason;
    pushError('promise: ' + (r && r.message ? r.message : String(r)));
  });

  /* ───────────── 1. 유틸 ───────────── */
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function uid(n) {
    n = n || 8;
    var s = '', a = 'abcdefghijklmnopqrstuvwxyz0123456789';
    for (var i = 0; i < n; i++) s += a.charAt(Math.floor(Math.random() * a.length));
    return s;
  }
  function roomCode() {
    var a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', s = '';
    for (var i = 0; i < 7; i++) s += a.charAt(Math.floor(Math.random() * a.length));
    return s;
  }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function now() { return Date.now(); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function hhmm(ts) {
    var d = new Date(ts);
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function hashStr(s) {
    var h = 0;
    s = String(s);
    for (var i = 0; i < s.length; i++) { h = ((h << 5) - h + s.charCodeAt(i)) | 0; }
    return Math.abs(h);
  }
  function shade(hex, amt) {
    var h = String(hex || '#e4573d').replace('#', '');
    if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
    var r = parseInt(h.substr(0, 2), 16) || 0;
    var g = parseInt(h.substr(2, 2), 16) || 0;
    var b = parseInt(h.substr(4, 2), 16) || 0;
    var f = function (v) {
      var n2 = amt < 0 ? Math.round(v * (1 + amt)) : Math.round(v + (255 - v) * amt);
      n2 = clamp(n2, 0, 255);
      var s2 = n2.toString(16);
      return s2.length < 2 ? '0' + s2 : s2;
    };
    return '#' + f(r) + f(g) + f(b);
  }
  function store(key, val) {
    try {
      if (val === undefined) {
        var raw = localStorage.getItem(key);
        return raw == null ? null : JSON.parse(raw);
      }
      localStorage.setItem(key, JSON.stringify(val));
      return val;
    } catch (e) { return null; }
  }
  var toastTimer = null;
  function toast(msg, ms) {
    var el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, ms || 2200);
  }
  function copyText(text) {
    return new Promise(function (resolve) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { resolve(true); }, function () { resolve(fallbackCopy(text)); });
      } else {
        resolve(fallbackCopy(text));
      }
    });
    function fallbackCopy(t) {
      try {
        var ta = document.createElement('textarea');
        ta.value = t;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        return ok;
      } catch (e) { return false; }
    }
  }

  /* ───────────── 2. 상수 ───────────── */
  var GLYPHS = ['ㄱ', 'ㄴ', 'ㄷ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅅ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
  var GLYPH_BITS = {
    'ㄱ': ['11111', '00001', '00001', '00001', '00011'],
    'ㄴ': ['10000', '10000', '10000', '10000', '11111'],
    'ㄷ': ['11111', '10000', '10000', '10000', '11111'],
    'ㄹ': ['11111', '00001', '11111', '10000', '11111'],
    'ㅁ': ['11111', '10001', '10001', '10001', '11111'],
    'ㅂ': ['10001', '10001', '11111', '10001', '10001'],
    'ㅅ': ['00100', '00100', '01010', '01010', '10001'],
    'ㅇ': ['01110', '10001', '10001', '10001', '01110'],
    'ㅈ': ['11111', '00010', '00100', '01000', '10000'],
    'ㅊ': ['00100', '11111', '00010', '00100', '01000'],
    'ㅋ': ['11111', '00001', '11111', '00001', '00011'],
    'ㅌ': ['11111', '01000', '11110', '01000', '11111'],
    'ㅍ': ['11111', '01010', '01010', '01010', '11111'],
    'ㅎ': ['00100', '01110', '10001', '00110', '00001']
  };
  var EMOJIS = ['🥒', '🌿', '🎧', '✨', '🍑', '🐣', '🐱', '🐰', '🌟', '🍀', '🎬', '📮', '💸', '☕', '🧋', '🪄', '🎀', '🍓', '🧸', '🐬', '🌻', '🔥', '💎', '🥕'];
  var COLORS = ['#e4573d', '#f2a03d', '#f2cf4e', '#7cc06a', '#3aa79b', '#4a90d9', '#8a6fd1', '#e0699b'];
  var CATS = ['협업', '정산', '블로그', '일정'];
  var CAT_ICON = { '협업': '🤝', '정산': '💰', '블로그': '✍️', '일정': '📅' };
  var REACTIONS = ['👍', '❤️', '✅', '😂'];
  var PRESETS = [
    { name: '강병찬', glyph: 'ㅂ', emoji: '🌿', color: '#3aa79b', seat: 1 },
    { name: '장소희', glyph: 'ㅅ', emoji: '🎧', color: '#8a6fd1', seat: 2 }
  ];
  var STATE_LABEL = { work: '💻 집중', meeting: '📝 회의', coffee: '☕ 휴식', idle: '🚶 산책' };
  var LINES = {
    work: ['집중 중… 🎧', '이번 영상 편집 중!', '단가 계산하는 중 💸', '메일 정리 중 📮'],
    meeting: ['회의 중 📝', '안건 정리해요', '잠깐 모여볼까요?'],
    coffee: ['커피 한 잔 ☕', '잠깐 쉬는 중 ~', '탕비실 최고 🧋'],
    idle: ['안녕! 👋', '오늘도 화이팅!', '뭐 도와줄까?', '같이 일해요 🥒', '여기 아늑하다 ✨']
  };

  var DEFAULT_MQTT = 'wss://broker.emqx.io:8084/mqtt';
  var FALLBACK_MQTT = 'wss://broker.hivemq.com:8884/mqtt';
  var MQTT_CDNS = [
    'https://cdn.jsdelivr.net/npm/mqtt@5.10.1/dist/mqtt.min.js',
    'https://unpkg.com/mqtt@5.10.1/dist/mqtt.min.js'
  ];

  /* ───────────── 3. 방 · 상태 ───────────── */
  var qs = new URLSearchParams(location.search);
  var ROOM = (qs.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  var NEW_ROOM = false;
  if (!ROOM) { ROOM = roomCode(); NEW_ROOM = true; }
  if (NEW_ROOM) {
    try { history.replaceState(null, '', location.pathname + '?room=' + ROOM); } catch (e) { /* noop */ }
  }

  var KEY = {
    me: 'pickle.me.' + ROOM,
    state: 'pickle.state.' + ROOM,
    cfg: 'pickle.cfg',
    read: 'pickle.read.' + ROOM
  };

  var state = { tasks: {}, notes: {}, msgs: {}, members: {} };
  var me = null;
  var dirty = false;
  var renderPending = false;

  function emptyRoom() {
    return (!Object.keys(state.tasks).length && !Object.keys(state.notes).length && !Object.keys(state.msgs).length);
  }

  function seedRoom() {
    var t = now();
    var tasks = [
      { id: 'seed-t1', title: '12월 협업 단가표 정리', cat: '협업' },
      { id: 'seed-t2', title: '11월 정산 세금계산서 확인', cat: '정산' },
      { id: 'seed-t3', title: '블로그 리뷰 원고 마감', cat: '블로그' },
      { id: 'seed-t4', title: '다음 촬영 일정 캘린더에 넣기', cat: '일정' }
    ];
    tasks.forEach(function (x, i) {
      state.tasks[x.id] = { id: x.id, title: x.title, cat: x.cat, done: false, by: 'seed', byName: '예시', assignee: '', createdAt: t + i, updatedAt: 1 };
    });
    state.notes['seed-n1'] = { id: 'seed-n1', text: '12월 협업 우선순위 정하기', by: 'seed', byName: '예시', createdAt: t, updatedAt: 1 };
    state.msgs['seed-m1'] = {
      id: 'seed-m1', text: '회의실 오픈! 여기서 안건 정리하고, 결정은 📌 로 안건 보드에 옮겨요 🥒',
      by: 'seed', byName: '꼬꼬', color: '#e4573d', emoji: '🥒', at: t, updatedAt: 1, reacts: {}
    };
  }

  /* ───────────── 4. 병합 (last-write-wins + tombstone) ───────────── */
  var COLLS = ['tasks', 'notes', 'msgs'];

  function upsert(coll, obj) {
    if (!obj || !obj.id) return false;
    var cur = state[coll][obj.id];
    if (!cur || (obj.updatedAt || 0) > (cur.updatedAt || 0)) {
      state[coll][obj.id] = obj;
      return true;
    }
    return false;
  }

  function mergeMember(m) {
    if (!m || !m.id) return;
    if (me && m.id === me.id) return;              // 내 정보는 내가 결정
    var cur = state.members[m.id];
    if (!cur || (m.seenAt || 0) >= (cur.seenAt || 0)) state.members[m.id] = m;
  }

  function mergeSnap(s) {
    if (!s) return false;
    var changed = false;
    COLLS.forEach(function (c) {
      var src = s[c] || {};
      for (var id in src) { if (upsert(c, src[id])) changed = true; }
    });
    if (s.members) { for (var mid in s.members) mergeMember(s.members[mid]); }
    return changed;
  }

  function makeSnap() {
    return { tasks: state.tasks, notes: state.notes, msgs: state.msgs };
  }

  /* ───────────── 5. 네트워크 ───────────── */
  var cfg = store(KEY.cfg) || {};
  if (!cfg.mqttUrl) cfg.mqttUrl = DEFAULT_MQTT;
  if (typeof cfg.fbUrl !== 'string') cfg.fbUrl = '';

  var net = {
    mqtt: null,
    mqttOn: false,
    mqttTried: false,
    bc: null,
    fbOn: false,
    fbTimer: null,
    lastPresence: 0,
    outQueue: [],
    flushTimer: null,
    nonce: uid(6)
  };
  var TOPIC = 'pickleoffice/v2/' + ROOM + '/main';

  function netLabel(text, cls) {
    var el = $('netLabel');
    var box = $('netStatus');
    if (el) el.textContent = text;
    if (box) { box.className = 'net-status ' + (cls || ''); }
    var f = $('footSync');
    if (f) f.textContent = cls === 'on' ? '실시간 동기화 중' : '로컬 모드';
  }

  function setSvcList() {
    var m = $('setMqttState'), f = $('setFbState');
    if (m) { m.textContent = net.mqttOn ? '연결됨' : (net.mqttTried ? '연결 안 됨' : '대기'); m.className = net.mqttOn ? 'ok' : 'no'; }
    if (f) { f.textContent = net.fbOn ? '연결됨' : (cfg.fbUrl ? '대기' : '꺼짐'); f.className = net.fbOn ? 'ok' : ''; }
  }

  function refreshNet() {
    if (net.mqttOn && net.fbOn) netLabel('실시간 · MQTT+DB', 'on');
    else if (net.mqttOn) netLabel('실시간 공유 중', 'on');
    else if (net.fbOn) netLabel('Firebase 공유 중', 'on');
    else if (!net.mqtt) netLabel('연결 중…', '');
    else if (net.mqtt.reconnecting) netLabel('재연결 중…', '');
    else netLabel(net.mqttTried ? '이 브라우저에서만' : '연결 중…', net.mqttTried ? 'off' : '');
    setSvcList();
  }

  function broadcast(env) {
    // 1) 같은 브라우저 탭들
    try { if (net.bc) net.bc.postMessage(env); } catch (e) { /* noop */ }
    try {
      var raw = JSON.stringify({ n: net.nonce + ':' + uid(4), e: env });
      localStorage.setItem('pickle.bus.' + ROOM, raw);
    } catch (e2) { /* noop */ }
    // 2) MQTT
    if (net.mqtt && net.mqttOn) {
      try { net.mqtt.publish(TOPIC, JSON.stringify(env), { qos: 0, retain: false }); } catch (e3) { /* noop */ }
    }
    // 3) Firebase (엔티티 단위 patch)
    if (net.fbOn) fbPushEnv(env);
  }

  function sendSnapshot(retain) {
    var env = { t: 's', s: makeSnap(), from: me ? me.id : '' };
    try { if (net.bc) net.bc.postMessage(env); } catch (e) { /* noop */ }
    if (net.mqtt && net.mqttOn) {
      try { net.mqtt.publish(TOPIC, JSON.stringify(env), { qos: 0, retain: !!retain }); } catch (e2) { /* noop */ }
    }
  }

  function queueDelta(coll, v) {
    net.outQueue.push({ c: coll, v: v });
    if (net.flushTimer) return;
    net.flushTimer = setTimeout(function () {
      net.flushTimer = null;
      var items = net.outQueue.splice(0, net.outQueue.length);
      if (!items.length) return;
      broadcast({ t: 'd', items: items, from: me ? me.id : '' });
    }, 140);
  }

  function publishPresence(force) {
    if (!me) return;
    var t = now();
    if (!force && t - net.lastPresence < 900) return;
    net.lastPresence = t;
    var m = mePublic();
    broadcast({ t: 'm', m: m, from: me.id });
  }

  function mePublic() {
    return {
      id: me.id, name: me.name, glyph: me.glyph, emoji: me.emoji, color: me.color,
      x: Math.round(me.x), y: Math.round(me.y), st: me.state,
      seenAt: now(), joinedAt: me.joinedAt
    };
  }

  function handleEnv(env) {
    if (!env || !env.t) return;
    if (env.from && me && env.from === me.id) return;
    if (env.t === 'q') { sendSnapshot(false); return; }
    if (env.t === 's') {
      if (mergeSnap(env.s)) { markDirty(); saveSoon(); }
      return;
    }
    if (env.t === 'd') {
      var ch = false;
      (env.items || []).forEach(function (it) { if (it && it.c && upsert(it.c, it.v)) ch = true; });
      if (ch) { detectNewMessages(); markDirty(); saveSoon(); }
      return;
    }
    if (env.t === 'm') { mergeMember(env.m); markDirty(); return; }
  }

  function loadMqttLib(i) {
    i = i || 0;
    if (window.mqtt) return Promise.resolve(true);
    if (i >= MQTT_CDNS.length) return Promise.resolve(false);
    return new Promise(function (resolve) {
      var s = document.createElement('script');
      var done = false;
      var to = setTimeout(function () { if (!done) { done = true; resolve(false); } }, 9000);
      s.src = MQTT_CDNS[i];
      s.async = true;
      s.onload = function () { if (done) return; done = true; clearTimeout(to); resolve(!!window.mqtt); };
      s.onerror = function () { if (done) return; done = true; clearTimeout(to); resolve(false); };
      document.head.appendChild(s);
    }).then(function (ok) { return ok ? true : loadMqttLib(i + 1); });
  }

  function connectMqtt(urlOverride, isFallback) {
    var url = urlOverride || cfg.mqttUrl || DEFAULT_MQTT;
    if (!url) { net.mqttTried = true; refreshNet(); return; }
    net.mqttTried = true;
    loadMqttLib().then(function (ok) {
      if (!ok) { net.mqttOn = false; refreshNet(); return; }
      try {
        if (net.mqtt) { try { net.mqtt.end(true); } catch (e0) { /* noop */ } }
        var client = window.mqtt.connect(url, {
          clientId: 'po_' + uid(12),
          clean: true,
          keepalive: 30,
          reconnectPeriod: 5000,
          connectTimeout: 12000,
          protocolVersion: 4
        });
        net.mqtt = client;
        client.on('connect', function () {
          net.mqttOn = true;
          net.brokerUrl = url;
          refreshNet();
          try { client.subscribe(TOPIC, { qos: 0 }); } catch (e1) { /* noop */ }
          broadcast({ t: 'q', from: me ? me.id : '' });
          setTimeout(function () { sendSnapshot(false); }, 600);
          setTimeout(function () { sendSnapshot(true); }, 1600);
          if (me) { publishPresence(true); }
        });
        client.on('message', function (topic, payload) {
          try { handleEnv(JSON.parse(payload.toString())); } catch (e2) { /* noop */ }
        });
        client.on('error', function () { net.mqttOn = false; refreshNet(); });
        client.on('close', function () { net.mqttOn = false; refreshNet(); });
        // 기본 중계소가 18초 안에 붙지 않으면 보조 중계소로 한 번 넘어가기
        if (cfg.mqttUrl === DEFAULT_MQTT && !isFallback) {
          setTimeout(function () {
            if (net.mqttOn || net.fbOn) return;
            try {
              client.end(true);
            } catch (e5) { /* noop */ }
            net.mqtt = null;
            connectMqtt(FALLBACK_MQTT, true);
          }, 18000);
        }
      } catch (e3) {
        net.mqttOn = false;
        refreshNet();
      }
    });
  }

  /* ── Firebase RTDB (선택) ── */
  function fbBase() {
    var u = String(cfg.fbUrl || '').trim().replace(/\/+$/, '');
    if (!u) return '';
    if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
    return u;
  }
  function fbPull() {
    var b = fbBase();
    if (!b) return;
    fetch(b + '/rooms/' + ROOM + '.json', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (data) {
        net.fbOn = true;
        if (data && mergeSnap(data)) { detectNewMessages(); markDirty(); saveSoon(); }
        refreshNet();
      })
      .catch(function () { net.fbOn = false; refreshNet(); });
  }
  function fbPushEnv(env) {
    var b = fbBase();
    if (!b) return;
    if (env.t === 'd') {
      (env.items || []).forEach(function (it) {
        fetch(b + '/rooms/' + ROOM + '/' + it.c + '/' + it.v.id + '.json', {
          method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(it.v), cache: 'no-store'
        }).catch(function () { /* noop */ });
      });
    } else if (env.t === 'm' && env.m) {
      if (net.lastFbMember && now() - net.lastFbMember < 5000) return;
      net.lastFbMember = now();
      fetch(b + '/rooms/' + ROOM + '/members/' + env.m.id + '.json', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(env.m), cache: 'no-store'
      }).catch(function () { /* noop */ });
    }
  }
  function startFirebase() {
    if (net.fbTimer) { clearInterval(net.fbTimer); net.fbTimer = null; }
    if (!fbBase()) { net.fbOn = false; refreshNet(); return; }
    fbPull();
    net.fbTimer = setInterval(fbPull, 3500);
  }

  /* ── 같은 브라우저 채널 ── */
  function startLocalChannel() {
    try {
      net.bc = new BroadcastChannel('pickleoffice-' + ROOM);
      net.bc.onmessage = function (ev) { handleEnv(ev.data); };
    } catch (e) { net.bc = null; }
    window.addEventListener('storage', function (ev) {
      if (ev.key !== 'pickle.bus.' + ROOM || !ev.newValue) return;
      try {
        var o = JSON.parse(ev.newValue);
        if (!o || !o.e) return;
        if (String(o.n).indexOf(net.nonce) === 0) return;
        handleEnv(o.e);
      } catch (e2) { /* noop */ }
    });
  }

  /* ───────────── 6. 저장 ───────────── */
  var saveTimer = null;
  function saveSoon() {
    if (saveTimer) return;
    saveTimer = setTimeout(function () {
      saveTimer = null;
      saveState();
    }, 400);
  }
  function saveState() {
    store(KEY.state, { tasks: state.tasks, notes: state.notes, msgs: state.msgs, ts: now() });
    if (me) {
      store(KEY.me, {
        id: me.id, name: me.name, glyph: me.glyph, emoji: me.emoji, color: me.color,
        x: Math.round(me.x), y: Math.round(me.y), state: me.state, joinedAt: me.joinedAt
      });
    }
  }
  function loadState() {
    var s = store(KEY.state);
    if (!s) return false;
    mergeSnap(s);
    return true;
  }

  /* ───────────── 7. 렌더 스케줄 ───────────── */
  function markDirty() {
    dirty = true;
    if (renderPending) return;
    renderPending = true;
    setTimeout(function () {
      renderPending = false;
      renderAll();
      dirty = false;
    }, 50);
  }

  /* ───────────── 8. 캔버스 스프라이트 ───────────── */
  var canvas = $('officeCanvas');
  var ctx = canvas ? canvas.getContext('2d') : null;
  if (ctx) { ctx.imageSmoothingEnabled = false; }
  var W = 384, H = 216;

  function PX(c, x, y, w, h, col) { c.fillStyle = col; c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }
  function brick(c, x, y, w, h, fill) {
    var d = shade(fill, -0.34);
    PX(c, x, y, w, h, d);
    PX(c, x + 1, y + 1, Math.max(1, w - 2), Math.max(1, h - 2), fill);
  }
  function glyphBits(ch) {
    return GLYPH_BITS[ch] || GLYPH_BITS['ㅇ'];
  }
  function drawGlyph(c, ch, x, y, col) {
    var bits = glyphBits(ch);
    for (var r = 0; r < bits.length; r++) {
      for (var i = 0; i < bits[r].length; i++) {
        if (bits[r].charAt(i) === '1') PX(c, x + i, y + r, 1, 1, col);
      }
    }
  }

  // 꼬꼬: 빨간 ㄱ (가로획 + 오른쪽 세로획) + 얼굴
  function drawKoko(c, x, y, m, t) {
    var walking = m.moving;
    var bob = walking ? 0 : Math.round(Math.sin(t / 420 + (m.phase || 0)) * 1);
    var by = y + bob;
    var body = m.color || '#e4573d';
    var dk = shade(body, -0.34);
    PX(c, x - 12, y - 2, 24, 3, 'rgba(30,20,30,.16)');
    // 가로획
    brick(c, x - 13, by - 30, 28, 13, body);
    // 세로획
    brick(c, x + 3, by - 18, 12, 18, body);
    // 눈
    PX(c, x - 9, by - 27, 5, 4, '#fffdf6');
    PX(c, x - 1, by - 27, 5, 4, '#fffdf6');
    PX(c, x - 8, by - 26, 3, 3, '#2b2438');
    PX(c, x, by - 26, 3, 3, '#2b2438');
    // 입
    PX(c, x - 4, by - 21, 6, 2, dk);
    PX(c, x - 3, by - 20, 4, 1, '#c9536a');
    // 볼
    PX(c, x - 11, by - 22, 3, 2, '#f191a8');
    PX(c, x + 7, by - 22, 3, 2, '#f191a8');
    // 발
    if (walking) {
      var step = Math.sin(t / 110 + (m.phase || 0)) > 0 ? 2 : 0;
      PX(c, x + 3 + step, y - 3, 5, 3, dk);
      PX(c, x + 8 - step, y - 2, 5, 3, dk);
    } else {
      PX(c, x + 3, y - 2, 5, 3, dk);
      PX(c, x + 9, y - 2, 5, 3, dk);
    }
  }

  function drawBlob(c, x, y, m, t) {
    var body = m.color || '#3aa79b';
    var dk = shade(body, -0.34);
    var walk = !!m.moving;
    var bob = walk ? 0 : Math.round(Math.sin(t / 380 + (m.phase || 0)) * 1);
    var by = y + bob;
    PX(c, x - 9, y - 2, 18, 3, 'rgba(30,20,30,.16)');
    // 몸통
    brick(c, x - 9, by - 23, 19, 20, body);
    // 발
    if (walk) {
      var step = Math.sin(t / 110 + (m.phase || 0)) > 0 ? 2 : 0;
      PX(c, x - 6 + step, y - 3, 5, 3, dk);
      PX(c, x + 2 - step, y - 3, 5, 3, dk);
    } else {
      PX(c, x - 6, y - 2, 5, 3, dk);
      PX(c, x + 2, y - 2, 5, 3, dk);
    }
    // 눈
    PX(c, x - 6, by - 19, 4, 4, '#fffdf6');
    PX(c, x + 2, by - 19, 4, 4, '#fffdf6');
    PX(c, x - 5, by - 18, 2, 2, '#2b2438');
    PX(c, x + 3, by - 18, 2, 2, '#2b2438');
    // 배에 자음
    drawGlyph(c, m.glyph || 'ㅇ', x - 2, by - 12, shade(body, -0.62));
    // 볼
    PX(c, x - 8, by - 14, 2, 1, 'rgba(255,255,255,.5)');
    PX(c, x + 7, by - 14, 2, 1, 'rgba(255,255,255,.5)');
  }

  function drawChar(c, x, y, m, t, ghost) {
    c.save();
    if (ghost) { c.globalAlpha = 0.55; }
    if (m.isKoko) drawKoko(c, x, y, m, t);
    else drawBlob(c, x, y, m, t);
    c.restore();
  }

  /* ───────────── 9. 오피스 배경 · 가구 ───────────── */
  var C = {
    wall: '#c6d3e6', wallShade: '#b3c1d8', wains: '#a3b2ca',
    floorA: '#e7d2ae', floorB: '#dfc8a1', floorLine: '#cdb287',
    wood: '#c98f52', woodDark: '#96683a', woodLight: '#e2b47c',
    metal: '#9aa3b0', metalDark: '#6d7683',
    screen: '#8fd6ff', ink: '#2b2438'
  };

  function drawFloorBg() {
    PX(ctx, 0, 0, W, 44, C.wall);
    // 벽지 줄무늬
    for (var x = 0; x < W; x += 16) PX(ctx, x, 0, 1, 40, 'rgba(255,255,255,.16)');
    PX(ctx, 0, 36, W, 1, 'rgba(255,255,255,.35)');
    PX(ctx, 0, 40, W, 4, C.wains);
    PX(ctx, 0, 43, W, 1, '#8a9bb4');
    // 바닥
    for (var y = 44; y < H; y += 16) {
      for (var x2 = 0; x2 < W; x2 += 16) {
        var odd = ((x2 / 16) + (y / 16)) % 2;
        PX(ctx, x2, y, 16, Math.min(16, H - y), odd ? C.floorB : C.floorA);
        PX(ctx, x2, y, 16, 1, 'rgba(255,255,255,.14)');
      }
    }
    PX(ctx, 0, 44, W, 2, 'rgba(120,95,60,.18)');
  }

  function drawWindow(x, y, w, h) {
    PX(ctx, x - 3, y - 3, w + 6, h + 6, '#8a9bb4');
    PX(ctx, x, y, w, h, '#a9d3ef');
    PX(ctx, x, y + h - 8, w, 8, '#c9e4f5');
    PX(ctx, x + w - 16, y + 4, 7, 7, '#ffe98a');
    PX(ctx, x + 5, y + 6, 12, 3, '#ffffff');
    PX(ctx, x + 8, y + 3, 6, 3, '#ffffff');
    PX(ctx, x + 20, y + 12, 9, 2, '#ffffff');
    PX(ctx, x + Math.floor(w / 2), y, 2, h, '#8a9bb4');
    PX(ctx, x, y + Math.floor(h / 2), w, 1, '#8a9bb4');
    PX(ctx, x - 4, y + h + 3, w + 8, 2, '#8a9bb4');
  }

  function drawFrame(x, y, w, h, col) {
    PX(ctx, x, y, w, h, '#7d6a52');
    PX(ctx, x + 2, y + 2, w - 4, h - 4, col || '#e8e2d4');
    PX(ctx, x + 4, y + h - 6, w - 8, 3, 'rgba(120,100,70,.25)');
  }

  function drawClock(x, y) {
    PX(ctx, x, y, 14, 14, '#7d6a52');
    PX(ctx, x + 1, y + 1, 12, 12, '#fdf8ec');
    PX(ctx, x + 6, y + 3, 1, 5, C.ink);
    PX(ctx, x + 6, y + 7, 4, 1, C.ink);
  }

  function drawShelf(x, y) {
    PX(ctx, x, y, 46, 24, '#a0784c');
    PX(ctx, x + 2, y + 2, 42, 9, '#c9a171');
    PX(ctx, x + 2, y + 13, 42, 9, '#c9a171');
    var books = ['#e4573d', '#4a90d9', '#7cc06a', '#f5c451', '#8a6fd1', '#e0699b'];
    for (var i = 0; i < 6; i++) PX(ctx, x + 4 + i * 5, y + 3, 4, 7, books[i]);
    for (var j = 0; j < 4; j++) PX(ctx, x + 5 + j * 6, y + 15, 5, 6, books[(j + 2) % 6]);
    PX(ctx, x + 30, y + 14, 12, 7, '#efe3cb');
  }

  function drawPlant(x, y) {
    PX(ctx, x - 6, y - 1, 12, 2, 'rgba(30,20,30,.12)');
    PX(ctx, x - 5, y - 7, 10, 7, '#b4653a');
    PX(ctx, x - 6, y - 8, 12, 2, '#8f4d2b');
    PX(ctx, x - 2, y - 16, 4, 9, '#3d7a45');
    PX(ctx, x - 8, y - 14, 6, 4, '#5aa05f');
    PX(ctx, x + 2, y - 15, 6, 4, '#5aa05f');
    PX(ctx, x - 6, y - 19, 5, 4, '#6cb46b');
    PX(ctx, x + 1, y - 20, 5, 4, '#4d9152');
  }

  function drawDesk(x, y) {
    PX(ctx, x + 2, y + 25, 62, 3, 'rgba(30,20,30,.12)');
    PX(ctx, x, y, 64, 10, C.woodLight);
    PX(ctx, x, y + 9, 64, 2, C.woodDark);
    PX(ctx, x + 2, y + 11, 60, 14, C.wood);
    PX(ctx, x + 6, y + 14, 20, 8, C.woodLight);
    PX(ctx, x + 7, y + 16, 18, 1, C.woodDark);
    PX(ctx, x + 7, y + 19, 18, 1, C.woodDark);
    // 모니터
    PX(ctx, x + 4, y - 15, 23, 14, '#3c4457');
    PX(ctx, x + 6, y - 13, 19, 10, C.screen);
    PX(ctx, x + 8, y - 11, 7, 6, '#d6efff');
    PX(ctx, x + 17, y - 9, 6, 3, '#d6efff');
    PX(ctx, x + 14, y - 1, 4, 1, '#3c4457');
    // 키보드 · 머그 · 서류
    PX(ctx, x + 31, y + 2, 20, 5, '#ece6d8');
    PX(ctx, x + 31, y + 2, 20, 1, '#cbc2ad');
    PX(ctx, x + 54, y + 1, 5, 5, '#e4573d');
    PX(ctx, x + 55, y, 3, 1, '#f7f7f7');
    PX(ctx, x + 30, y + 15, 11, 7, '#fffdf6');
    PX(ctx, x + 31, y + 17, 9, 1, '#d9d2c0');
    PX(ctx, x + 31, y + 19, 7, 1, '#d9d2c0');
    // 이름표
    PX(ctx, x + 48, y + 13, 12, 8, '#fdf8ec');
    PX(ctx, x + 49, y + 15, 10, 1, '#c2b8a3');
    PX(ctx, x + 49, y + 17, 7, 1, '#c2b8a3');
  }

  function drawRug(x, y, w, h, c1, c2) {
    PX(ctx, x, y, w, h, c1);
    PX(ctx, x + 3, y + 3, w - 6, h - 6, c2);
    PX(ctx, x + 6, y + 6, w - 12, h - 12, c1);
    for (var i = 8; i < w - 8; i += 12) { PX(ctx, x + i, y + 9, 4, 2, c2); PX(ctx, x + i, y + h - 11, 4, 2, c2); }
  }

  function drawSofa(x, y) {
    PX(ctx, x + 2, y + 29, 60, 3, 'rgba(30,20,30,.12)');
    PX(ctx, x + 2, y, 60, 10, '#5f72a0');
    PX(ctx, x, y + 8, 64, 20, '#7a8fbf');
    PX(ctx, x - 2, y + 6, 7, 22, '#61729c');
    PX(ctx, x + 59, y + 6, 7, 22, '#61729c');
    PX(ctx, x + 5, y + 12, 25, 12, '#8fa3d0');
    PX(ctx, x + 34, y + 12, 25, 12, '#8fa3d0');
    PX(ctx, x + 5, y + 24, 54, 3, '#5f72a0');
    PX(ctx, x + 2, y + 28, 4, 3, '#4a5570');
    PX(ctx, x + 58, y + 28, 4, 3, '#4a5570');
    PX(ctx, x + 12, y + 15, 8, 6, '#efa7bf');
  }

  function drawCoffeeTable(x, y) {
    PX(ctx, x, y, 40, 13, '#d9b782');
    PX(ctx, x, y, 40, 2, '#efd3a6');
    PX(ctx, x + 4, y + 13, 3, 4, '#a06f3c');
    PX(ctx, x + 33, y + 13, 3, 4, '#a06f3c');
    PX(ctx, x + 7, y + 3, 10, 8, '#fffdf6');
    PX(ctx, x + 8, y + 5, 8, 1, '#c9c0ae');
    PX(ctx, x + 8, y + 7, 6, 1, '#c9c0ae');
    PX(ctx, x + 26, y + 4, 6, 4, '#e4573d');
    PX(ctx, x + 27, y + 3, 4, 1, '#f7f7f7');
  }

  function drawCoffee(x, y) {
    PX(ctx, x, y, 36, 9, '#d8c8ac');
    PX(ctx, x, y + 9, 36, 18, '#bda98a');
    PX(ctx, x, y + 9, 36, 2, '#9d8a6d');
    PX(ctx, x + 1, y + 12, 34, 1, 'rgba(255,255,255,.35)');
    PX(ctx, x + 3, y - 16, 15, 18, '#4a4f60');
    PX(ctx, x + 5, y - 14, 11, 5, '#7b8598');
    PX(ctx, x + 7, y - 7, 7, 3, '#e4573d');
    PX(ctx, x + 8, y + 1, 5, 3, '#fffdf6');
    PX(ctx, x + 24, y - 7, 8, 7, '#c9d3e0');
    PX(ctx, x + 25, y - 9, 6, 2, '#9aa3b0');
    PX(ctx, x + 26, y + 4, 4, 4, '#e4573d');
  }

  function drawCooler(x, y) {
    PX(ctx, x, y - 26, 12, 13, '#a9d3ef');
    PX(ctx, x + 1, y - 25, 10, 4, '#c6e6f7');
    PX(ctx, x + 1, y - 13, 10, 10, '#eef3f7');
    PX(ctx, x + 4, y - 6, 4, 3, '#7b8598');
    PX(ctx, x + 1, y - 3, 10, 9, '#d5c9b4');
    PX(ctx, x + 2, y + 6, 8, 2, '#b9ab92');
  }

  function drawWhiteboard(x, y) {
    PX(ctx, x - 2, y - 2, 62, 34, '#9aa3b0');
    PX(ctx, x, y, 58, 30, '#fdfaf0');
    PX(ctx, x + 4, y + 4, 9, 9, '#ffe27a');
    PX(ctx, x + 16, y + 3, 9, 9, '#a9e5cf');
    PX(ctx, x + 28, y + 5, 9, 9, '#ffc9d6');
    PX(ctx, x + 40, y + 4, 12, 8, '#d8ebff');
    PX(ctx, x + 4, y + 17, 34, 1, '#b9b2a0');
    PX(ctx, x + 4, y + 21, 26, 1, '#b9b2a0');
    PX(ctx, x + 4, y + 25, 30, 1, '#b9b2a0');
    PX(ctx, x + 6, y + 30, 3, 8, '#9aa3b0');
    PX(ctx, x + 49, y + 30, 3, 8, '#9aa3b0');
  }

  function drawPrinter(x, y) {
    PX(ctx, x, y, 34, 20, '#d5d9e0');
    PX(ctx, x, y, 34, 4, '#c2c7d0');
    PX(ctx, x + 6, y + 1, 22, 2, '#8a929e');
    PX(ctx, x + 8, y + 7, 18, 6, '#8a929e');
    PX(ctx, x + 12, y + 9, 10, 3, '#4a4f60');
    PX(ctx, x + 3, y + 15, 28, 4, '#b7bcc6');
    PX(ctx, x + 2, y + 20, 4, 2, '#8a929e');
    PX(ctx, x + 28, y + 20, 4, 2, '#8a929e');
  }

  /* ───────────── 10. 좌표 / 좌석 ───────────── */
  var DESKS = [{ x: 26, y: 86 }, { x: 96, y: 86 }, { x: 26, y: 140 }, { x: 96, y: 140 }];
  var SEATS = DESKS.map(function (d) { return { x: d.x + 44, y: d.y + 4 }; });
  var WP = {
    desk: SEATS[0],
    coffee: { x: 200, y: 92 },
    sofa: { x: 196, y: 162 },
    meeting: { x: 302, y: 98 },
    board: { x: 268, y: 196 },
    center: { x: 178, y: 128 }
  };
  var WANDER = [
    { x: 160, y: 104 }, { x: 176, y: 128 }, { x: 150, y: 150 }, { x: 210, y: 122 },
    { x: 196, y: 160 }, { x: 138, y: 172 }, { x: 236, y: 140 }, { x: 176, y: 172 }
  ];

  function seatsMap() {
    var live = liveMembers();
    var liveNames = {};
    live.forEach(function (m) { liveNames[m.name] = true; });
    var used = {}, map = {};
    PRESETS.forEach(function (p) { if (!liveNames[p.name]) used[p.seat] = 'ghost'; });
    live.forEach(function (m) {
      for (var i = 0; i < PRESETS.length; i++) {
        if (PRESETS[i].name === m.name) { map[m.id] = PRESETS[i].seat; used[PRESETS[i].seat] = 'live'; }
      }
    });
    live.forEach(function (m) {
      if (map[m.id] != null) return;
      var pref = hashStr(m.id) % SEATS.length, pick = -1;
      for (var k = 0; k < SEATS.length; k++) {
        var idx = (pref + k) % SEATS.length;
        if (!used[idx]) { pick = idx; break; }
      }
      if (pick < 0) pick = hashStr(m.id) % SEATS.length;
      used[pick] = 'live';
      map[m.id] = pick;
    });
    return map;
  }

  function seatOf(m) {
    if (!m) return SEATS[0];
    var map = seatsMap();
    if (map[m.id] != null) return SEATS[map[m.id]];
    if (m.name) {
      for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].name === m.name) return SEATS[PRESETS[i].seat];
    }
    return SEATS[hashStr(m.id || m.name || 'x') % SEATS.length];
  }

  /* ───────────── 11. 내 캐릭터 시뮬레이션 ───────────── */
  var bubbleMap = {};      // id -> {text, until}
  var waveMap = {};        // id -> until

  function say(id, text, ms) {
    bubbleMap[id] = { text: String(text).slice(0, 90), until: now() + (ms || 4200) };
  }
  function lineFor(m) {
    var arr = LINES[m.state] || LINES.idle;
    return arr[hashStr((m.id || '') + Math.floor(now() / 4000)) % arr.length];
  }

  function walkTo(x, y, st) {
    if (!me) return;
    me.tx = clamp(x, 10, W - 10);
    me.ty = clamp(y, 60, H - 8);
    if (st) me.state = st;
    publishPresence(false);
    syncStateButtons();
  }

  function goState(st) {
    if (!me) return;
    me.state = st;
    if (st === 'work') { var s = seatOf(me); walkTo(s.x, s.y, 'work'); say(me.id, '내 자리로 갈게 🪑'); }
    else if (st === 'coffee') { walkTo(WP.coffee.x, WP.coffee.y, 'coffee'); say(me.id, '커피 타임 ☕'); }
    else if (st === 'meeting') { walkTo(WP.meeting.x, WP.meeting.y, 'meeting'); say(me.id, '회의실로 갈게 📝'); }
    else { pickWander(); say(me.id, lineFor(me)); }
    syncStateButtons();
    publishPresence(true);
  }

  function pickWander() {
    var p = WANDER[Math.floor(Math.random() * WANDER.length)];
    if (!me) return;
    me.tx = p.x; me.ty = p.y; me.state = 'idle';
    publishPresence(false);
    syncStateButtons();
  }

  function tickRemote(dt) {
    for (var id in state.members) {
      var m = state.members[id];
      if (!m || (me && m.id === me.id)) continue;
      if (m.rx == null) { m.rx = m.x || 180; m.ry = m.y || 128; }
      var k = Math.min(1, dt * 6);
      m.rx += ((m.x || m.rx) - m.rx) * k;
      m.ry += ((m.y || m.ry) - m.ry) * k;
    }
  }

  var lastWander = 0;
  function tickSelf(dt, t) {
    if (!me) return;
    if (me.tx != null) {
      var dx = me.tx - me.x, dy = me.ty - me.y;
      var d = Math.sqrt(dx * dx + dy * dy);
      var sp = 36 * dt;
      if (d <= sp || d < 0.4) {
        me.x = me.tx; me.y = me.ty; me.tx = null; me.ty = null; me.moving = false;
        if (me.state === 'coffee') say(me.id, '☕ 커피 완성!');
        if (me.state === 'work') say(me.id, '자리 잡았어 💻');
        if (me.state === 'meeting') say(me.id, '회의실 도착 📝');
        publishPresence(true);
      } else {
        me.x += (dx / d) * sp;
        me.y += (dy / d) * sp;
        me.moving = true;
        me.face = dx > 0 ? 1 : -1;
        if (now() - net.lastPresence > 1400) publishPresence(true);
      }
    } else {
      me.moving = false;
      if (me.state === 'idle' && now() - lastWander > 9000 + Math.random() * 6000) {
        lastWander = now();
        pickWander();
      }
      if (!bubbleMap[me.id] && Math.random() < 0.0016) say(me.id, lineFor(me), 3600);
    }
  }

  function toScene(ev) {
    var r = canvas.getBoundingClientRect();
    return {
      x: (ev.clientX - r.left) / r.width * W,
      y: (ev.clientY - r.top) / r.height * H
    };
  }

  function hitMember(x, y) {
    var list = renderList();
    for (var i = list.length - 1; i >= 0; i--) {
      var m = list[i];
      if (x > m.rx - 15 && x < m.rx + 15 && y > m.ry - 34 && y < m.ry + 4) return m;
    }
    return null;
  }

  function talkTo(m) {
    if (m.ghost) {
      say(m.id, m.name + ' 님 자리예요.\n초대 링크를 보내볼까요?', 4200);
      return;
    }
    waveMap[m.id] = now() + 1600;
    var pool = LINES[m.state] || LINES.idle;
    say(m.id, pool[Math.floor(Math.random() * pool.length)], 3600);
  }

  if (canvas) {
    canvas.addEventListener('click', function (ev) {
      if (!me) return;
      var p = toScene(ev);
      var hit = hitMember(p.x, p.y);
      if (hit) { talkTo(hit); return; }
      if (p.x >= 172 && p.x <= 234 && p.y >= 40 && p.y <= 96) { goState('coffee'); return; }
      if (p.x >= 248 && p.x <= 380 && p.y >= 46 && p.y <= 148) { goState('meeting'); return; }
      if (p.x >= 248 && p.x <= 380 && p.y >= 150 && p.y <= 214) { walkTo(p.x, p.y, 'work'); say(me.id, '작업실 왔어 💻'); return; }
      if (p.y > 52) { walkTo(p.x, p.y, 'idle'); }
    });
  }

  /* ───────────── 12. 렌더 목록 (실제 + 유령) ───────────── */
  function liveMembers() {
    var t = now(), out = [];
    if (me) out.push(me);
    for (var id in state.members) {
      var m = state.members[id];
      if (!m || m.id === (me && me.id)) continue;
      if (!m.seenAt || t - m.seenAt > 32000) continue;
      out.push(m);
    }
    return out;
  }

  function renderList() {
    var list = [];
    var live = liveMembers();
    var names = {};
    live.forEach(function (m) { names[m.name] = true; });
    live.forEach(function (m) {
      var raw = m;
      if (m.id === (me && me.id)) {
        raw = { id: me.id, name: me.name, glyph: me.glyph, emoji: me.emoji, color: me.color, isKoko: me.isKoko, st: me.state, state: me.state };
      }
      list.push({
        id: m.id, name: m.name, glyph: m.glyph, emoji: m.emoji, color: m.color,
        isKoko: !!raw.isKoko, state: m.state || m.st || 'idle',
        rx: (m.id === (me && me.id)) ? me.x : (m.rx == null ? (m.x || 180) : m.rx),
        ry: (m.id === (me && me.id)) ? me.y : (m.ry == null ? (m.y || 128) : m.ry),
        moving: (m.id === (me && me.id)) ? !!me.moving : Math.abs((m.rx || 0) - (m.x || 0)) > 1,
        phase: (hashStr(m.id) % 100) / 100 * 6.28,
        me: m.id === (me && me.id)
      });
    });
    PRESETS.forEach(function (p) {
      if (names[p.name]) return;
      if (me && me.name === p.name) return;
      var s = SEATS[p.seat];
      list.push({
        id: 'ghost-' + p.name, name: p.name, glyph: p.glyph, emoji: p.emoji, color: p.color,
        isKoko: false, state: 'idle', ghost: true,
        rx: s.x, ry: s.y, moving: false, phase: hashStr(p.name) % 100 / 100 * 6.28, me: false
      });
    });
    return list;
  }

  /* ───────────── 13. 그리기 루프 ───────────── */
  var overlayBox = $('overlay');
  var overlayEls = {};   // id -> {tag, bubble}

  function ensureOverlay(id, ghost) {
    var o = overlayEls[id];
    if (o) return o;
    var tag = document.createElement('span');
    tag.className = 'name-tag' + (ghost ? ' ghost' : '');
    tag.textContent = '';
    var bub = document.createElement('span');
    bub.className = 'bubble';
    bub.hidden = true;
    if (overlayBox) { overlayBox.appendChild(tag); overlayBox.appendChild(bub); }
    o = { tag: tag, bubble: bub };
    overlayEls[id] = o;
    return o;
  }

  function clearOverlaysExcept(ids) {
    for (var k in overlayEls) {
      if (ids[k]) continue;
      try { overlayEls[k].tag.remove(); overlayEls[k].bubble.remove(); } catch (e) { /* noop */ }
      delete overlayEls[k];
    }
  }

  function updateOverlays(list, t) {
    var keep = {};
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      keep[m.id] = true;
      var o = ensureOverlay(m.id, m.ghost);
      var xp = m.rx / W * 100, yp = m.ry / H * 100;
      o.tag.style.left = xp + '%';
      o.tag.style.top = yp + '%';
      o.tag.style.display = '';
      o.tag.textContent = (m.emoji ? m.emoji + ' ' : '') + m.name;
      o.tag.className = 'name-tag' + (m.ghost ? ' ghost' : (m.me ? ' me' : ''));
      var b = bubbleMap[m.id];
      if (b && b.until > t) {
        o.bubble.hidden = false;
        o.bubble.textContent = b.text;
        o.bubble.style.left = xp + '%';
        o.bubble.style.top = (yp - 34 / H * 100) + '%';
      } else {
        if (b) delete bubbleMap[m.id];
        o.bubble.hidden = true;
      }
    }
    clearOverlaysExcept(keep);
  }

  function drawScene(t) {
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);
    drawFloorBg();
    // 벽 장식
    drawWindow(40, 8, 64, 26);
    drawWindow(112, 8, 44, 26);
    drawFrame(166, 10, 20, 16, '#dfe7f2');
    drawFrame(192, 12, 14, 12, '#f3e6c8');
    drawClock(214, 9);
    drawShelf(238, 12);

    var items = [];
    function add(baseY, fn) { items.push({ y: baseY, fn: fn }); }

    // 러그
    add(0, function () { drawRug(14, 76, 160, 104, '#dcc0b6', '#cfaea3'); });
    add(0, function () { drawRug(168, 150, 78, 58, '#cfd9c8', '#c2cfb9'); });
    add(0, function () { drawRug(250, 150, 128, 62, '#d9d2e6', '#cec5dd'); });

    // 회의실 바닥 + 유리벽(뒤)
    add(0, function () {
      PX(ctx, 250, 48, 130, 98, '#e9d9bb');
      PX(ctx, 250, 48, 130, 2, 'rgba(143,196,207,.9)');
      PX(ctx, 250, 48, 2, 98, 'rgba(143,196,207,.9)');
      PX(ctx, 378, 48, 2, 98, 'rgba(143,196,207,.9)');
      PX(ctx, 250, 144, 130, 2, 'rgba(143,196,207,.9)');
      PX(ctx, 254, 54, 1, 40, 'rgba(255,255,255,.45)');
      PX(ctx, 256, 54, 1, 30, 'rgba(255,255,255,.3)');
    });

    // 회의실 테이블 · 의자
    add(110, function () {
      PX(ctx, 284, 90, 70, 20, '#c9a171');
      PX(ctx, 284, 90, 70, 3, '#e6c69a');
      PX(ctx, 288, 110, 5, 4, '#96683a');
      PX(ctx, 345, 110, 5, 4, '#96683a');
      PX(ctx, 292, 95, 12, 8, '#fffdf6');
      PX(ctx, 308, 97, 9, 5, '#ffe9a8');
      PX(ctx, 336, 94, 6, 5, '#e4573d');
      PX(ctx, 336, 93, 4, 1, '#f7f7f7');
      // 의자
      PX(ctx, 274, 74, 11, 9, '#6d7fa8');
      PX(ctx, 274, 83, 11, 2, '#56668a');
      PX(ctx, 318, 74, 11, 9, '#6d7fa8');
      PX(ctx, 318, 83, 11, 2, '#56668a');
      // 화이트보드(회의실)
      PX(ctx, 340, 56, 34, 22, '#9aa3b0');
      PX(ctx, 342, 58, 30, 18, '#fdfaf0');
      PX(ctx, 345, 61, 12, 1, '#c9c0ae');
      PX(ctx, 345, 65, 18, 1, '#c9c0ae');
      PX(ctx, 345, 69, 9, 1, '#c9c0ae');
    });

    add(206, function () { drawCoffeeTable(186, 190); });
    add(112, function () { drawDesk(26, 86); });
    add(112, function () { drawDesk(96, 86); });
    add(166, function () { drawDesk(26, 140); });
    add(166, function () { drawDesk(96, 140); });
    add(78, function () { drawCoffee(176, 60); });
    add(88, function () { drawCooler(220, 88); });
    add(188, function () { drawSofa(176, 158); });
    add(196, function () { drawWhiteboard(270, 160); });
    add(206, function () { drawPrinter(332, 186); });
    add(80, function () { drawPlant(16, 78); });
    add(124, function () { drawPlant(166, 124); });
    add(142, function () { drawPlant(368, 142); });

    // 캐릭터
    var list = renderList();
    list.forEach(function (m) {
      add(m.ry, function () { drawChar(ctx, m.rx, m.ry, m, t, m.ghost); });
    });

    items.sort(function (a, b) { return a.y - b.y; });
    for (var i = 0; i < items.length; i++) items[i].fn();

    // 유리벽 앞면 (캐릭터 뒤로 보이도록 마지막에 얇게)
    PX(ctx, 250, 48, 130, 1, 'rgba(180,225,235,.55)');
    PX(ctx, 250, 48, 1, 98, 'rgba(180,225,235,.55)');
    PX(ctx, 379, 48, 1, 98, 'rgba(180,225,235,.55)');
    PX(ctx, 250, 145, 130, 1, 'rgba(180,225,235,.55)');

    updateOverlays(list, t);
  }

  var lastFrame = 0;
  function loop(t) {
    var dt = lastFrame ? Math.min(0.08, (t - lastFrame) / 1000) : 0.016;
    lastFrame = t;
    try {
      tickSelf(dt, t);
      tickRemote(dt);
      if (document.getElementById('view-office').classList.contains('is-active')) drawScene(t);
      else updateOverlays(renderList(), t);
    } catch (e) {
      pushError('render: ' + (e && e.message ? e.message : e));
    }
    requestAnimationFrame(loop);
  }

  /* ───────────── 14. 화면 렌더 ───────────── */
  function memberStateText(m) { return STATE_LABEL[m.state || m.st || 'idle'] || '🚶 산책'; }

  function renderMeCard() {
    if (!me) return;
    var n = $('meName'), s = $('meSub');
    if (n) n.textContent = me.name;
    if (s) s.textContent = me.glyph + ' · ' + me.emoji + ' ' + (me.isKoko ? '대표 비서' : '합류한 피클');
    drawAvatar($('mePreview'), me, true);
    syncStateButtons();
  }
  function syncStateButtons() {
    var box = $('statePicker');
    if (!box || !me) return;
    var btns = box.querySelectorAll('.state-btn');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('is-on', btns[i].getAttribute('data-state') === me.state);
    }
  }

  function drawAvatar(cv, m, big) {
    if (!cv) return;
    var c = cv.getContext('2d');
    var w = cv.width, h = cv.height;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, w, h);
    c.imageSmoothingEnabled = false;
    var sc = 2;
    c.setTransform(sc, 0, 0, sc, 0, 0);
    c.fillStyle = '#f4e7cd';
    c.fillRect(0, 0, w / sc, h / sc);
    for (var y = 0; y < h / sc; y += 4) {
      for (var x = 0; x < w / sc; x += 4) {
        if (((x + y) / 4) % 2 === 0) { c.fillStyle = '#efe0c4'; c.fillRect(x, y, 4, 4); }
      }
    }
    var feetY = (h / sc) - 3;
    drawChar(c, (w / sc) / 2, feetY, { color: m.color, glyph: m.glyph, isKoko: m.isKoko, phase: 0 }, 900, false);
  }

  function renderMembers() {
    var ul = $('memberList');
    if (!ul) return;
    var live = liveMembers();
    var html = '';
    live.forEach(function (m) {
      var mine = m.id === (me && me.id);
      html += '<li class="member-item' + (mine ? ' is-me' : '') + '">' +
        '<span class="member-dot" style="background:' + esc(m.color) + '">' + esc(m.emoji || '') + '</span>' +
        '<span class="member-name">' + esc(m.name) + (mine ? ' <span class="me-badge">나</span>' : '') + '</span>' +
        '<span class="member-state">' + esc(memberStateText(m)) + '</span>' +
        '</li>';
    });
    var names = {};
    live.forEach(function (m) { names[m.name] = true; });
    PRESETS.forEach(function (p) {
      if (names[p.name] || (me && me.name === p.name)) return;
      html += '<li class="member-item is-ghost">' +
        '<span class="member-dot" style="background:' + esc(p.color) + '">' + esc(p.emoji) + '</span>' +
        '<span class="member-name">' + esc(p.name) + '</span>' +
        '<span class="member-state">💤 자리 비움</span>' +
        '</li>';
    });
    ul.innerHTML = html;
    var c = $('memberCount');
    if (c) c.textContent = String(live.length);
    var pr = $('presetRow');
    if (pr) {
      pr.innerHTML = PRESETS.map(function (p) {
        return '<button class="preset-chip" data-invite="' + esc(p.name) + '" type="button">' +
          esc(p.emoji) + ' ' + esc(p.name) + ' 초대</button>';
      }).join('');
    }
  }

  /* ── 회의실 ── */
  var lastMsgId = '';
  var spokenMsgs = {};
  var unread = 0;
  function msgList() {
    var arr = [];
    for (var id in state.msgs) arr.push(state.msgs[id]);
    arr.sort(function (a, b) { return (a.at || 0) - (b.at || 0); });
    return arr;
  }

  function detectNewMessages() {
    var arr = msgList();
    var seen = store(KEY.read) || { at: 0 };
    unread = 0;
    var lastAt = seen.at || 0;
    arr.forEach(function (m) {
      if ((m.at || 0) > lastAt && !(me && m.by === me.id)) {
        unread++;
        if (!spokenMsgs[m.id]) {
          spokenMsgs[m.id] = true;
          var who = findMember(m.by, m.byName);
          if (who) say(who.id, m.text.slice(0, 60), 5200);
        }
      }
    });
    lastMsgId = arr.length ? arr[arr.length - 1].id : '';
    var b = $('meetingBadge');
    if (b) {
      var active = document.getElementById('view-meeting').classList.contains('is-active');
      b.hidden = !unread || active;
      b.textContent = String(unread);
    }
  }

  function findMember(id, name) {
    if (me && (id === me.id || name === me.name)) return me;
    for (var k in state.members) if (k === id || state.members[k].name === name) return state.members[k];
    for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].name === name) return { id: 'ghost-' + name, name: name, color: PRESETS[i].color, emoji: PRESETS[i].emoji };
    return me;
  }

  function renderChat() {
    var box = $('chatList');
    if (!box) return;
    var arr = msgList();
    if (!arr.length) {
      box.innerHTML = '<div class="chat-empty">아직 대화가 없어요.<br>첫 마디를 남겨보세요 🥒</div>';
      return;
    }
    var nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    var html = '';
    arr.forEach(function (m) {
      var mine = me && m.by === me.id;
      var reacts = m.reacts || {};
      var reactHtml = REACTIONS.map(function (r) {
        var who = reacts[r] || [];
        var on = me && mine; /* 내 반응 여부는 아래에서 판정 */
        on = !!(me && who.indexOf(me.id) >= 0);
        return '<button class="react-btn' + (on ? ' is-on' : '') + '" data-react="' + esc(r) + '" data-mid="' + esc(m.id) + '" type="button">' +
          r + (who.length ? ' ' + who.length : '') + '</button>';
      }).join('');
      html += '<div class="msg' + (mine ? ' is-mine' : '') + '" data-mid="' + esc(m.id) + '">' +
        '<span class="msg-av" style="background:' + esc(m.color || '#e4573d') + '">' + esc(m.emoji || '🥒') + '</span>' +
        '<div class="msg-body">' +
        '<div class="msg-meta"><span class="msg-name">' + esc(mine ? '나' : (m.byName || '피클')) + '</span><span>' + esc(hhmm(m.at || now())) + '</span></div>' +
        '<div class="msg-text">' + esc(m.text) + '</div>' +
        '<div class="msg-tools">' + reactHtml +
        '<button class="pin-btn" data-pin="' + esc(m.id) + '" type="button" title="안건 보드로">📌</button>' +
        '</div></div></div>';
    });
    box.innerHTML = html;
    if (nearBottom) box.scrollTop = box.scrollHeight;
    var tag = $('chatRoomTag');
    if (tag) tag.textContent = '#' + ROOM;
  }

  function sendChat(text) {
    text = String(text || '').trim();
    if (!text || !me) return;
    var id = uid(10);
    var m = {
      id: id, text: text.slice(0, 500), by: me.id, byName: me.name,
      color: me.color, emoji: me.emoji, at: now(), updatedAt: now(), reacts: {}
    };
    state.msgs[id] = m;
    queueDelta('msgs', m);
    saveSoon();
    detectNewMessages();
    renderChat();
    say(me.id, text.slice(0, 60), 5200);
    markRead();
    if (msgList().length > 260) trim('msgs', 200);
  }

  function toggleReact(mid, r) {
    var m = state.msgs[mid];
    if (!m || !me) return;
    m.reacts = m.reacts || {};
    var arr = m.reacts[r] || [];
    var i = arr.indexOf(me.id);
    if (i >= 0) arr.splice(i, 1); else arr.push(me.id);
    m.reacts[r] = arr;
    m.updatedAt = now();
    queueDelta('msgs', m);
    saveSoon();
    renderChat();
  }

  function pinToNotes(mid) {
    if (!me) { openJoin(); return; }
    var m = state.msgs[mid];
    if (!m) return;
    var id = uid(10);
    var n = { id: id, text: m.text.slice(0, 200), by: me.id, byName: me.name, createdAt: now(), updatedAt: now() };
    state.notes[id] = n;
    queueDelta('notes', n);
    saveSoon();
    renderNotes();
    toast('안건 보드에 옮겼어요 📌');
  }

  /* ── 안건 보드 ── */
  function renderNotes() {
    var ul = $('noteList');
    if (!ul) return;
    var arr = [];
    for (var id in state.notes) arr.push(state.notes[id]);
    arr.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
    if (!arr.length) {
      ul.innerHTML = '<li class="note-empty">안건이 비어 있어요.<br>회의에서 나온 결정을 적어두면 좋아요.</li>';
      return;
    }
    ul.innerHTML = arr.map(function (n) {
      return '<li class="note-item"><span class="note-text">' + esc(n.text) +
        '<br><span class="note-meta">' + esc(n.byName || '') + ' · ' + esc(hhmm(n.createdAt || now())) + '</span></span>' +
        '<button class="note-del" data-delnote="' + esc(n.id) + '" type="button" aria-label="삭제">✕</button></li>';
    }).join('');
  }
  function addNote(text) {
    text = String(text || '').trim();
    if (!text || !me) return;
    var id = uid(10);
    var n = { id: id, text: text.slice(0, 200), by: me.id, byName: me.name, createdAt: now(), updatedAt: now() };
    state.notes[id] = n;
    queueDelta('notes', n);
    saveSoon();
    renderNotes();
  }

  /* ── 작업실 ── */
  var taskFilter = '전체';
  function taskArr() {
    var arr = [];
    for (var id in state.tasks) {
      var t = state.tasks[id];
      if (!t || t.deleted) continue;
      arr.push(t);
    }
    arr.sort(function (a, b) {
      if (!!a.done !== !!b.done) return a.done ? 1 : -1;
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
    return arr;
  }

  function renderTasks() {
    var ul = $('taskList');
    if (!ul) return;
    var all = taskArr();
    var arr = all.filter(function (t) { return taskFilter === '전체' || t.cat === taskFilter; });
    var empty = $('taskEmpty');
    if (empty) empty.hidden = !!arr.length;
    ul.innerHTML = arr.map(function (t) {
      var mineAssign = me && t.assignee === me.id;
      var who = '';
      if (t.assignee) {
        if (mineAssign) who = '<button class="assign-btn is-mine" data-assign="' + esc(t.id) + '" type="button">내가 맡음</button>';
        else who = '<button class="assign-btn" data-assign="' + esc(t.id) + '" type="button">' + esc(t.assigneeName || '담당') + '</button>';
      } else {
        who = '<button class="assign-btn" data-assign="' + esc(t.id) + '" type="button">맡기</button>';
      }
      return '<li class="task-item' + (t.done ? ' is-done' : '') + '" data-tid="' + esc(t.id) + '">' +
        '<button class="pixel-check' + (t.done ? ' on' : '') + '" data-toggle="' + esc(t.id) + '" type="button" aria-label="완료">' + (t.done ? '✔' : '') + '</button>' +
        '<div class="task-main"><div class="task-title">' + esc(t.title) + '</div>' +
        '<div class="task-meta"><span class="cat-badge" data-cat="' + esc(t.cat) + '">' + esc((CAT_ICON[t.cat] || '') + ' ' + t.cat) + '</span>' +
        who + '<span>' + esc(t.byName || '') + '</span></div></div>' +
        '<button class="task-del" data-deltask="' + esc(t.id) + '" type="button" aria-label="삭제">✕</button>' +
        '</li>';
    }).join('');

    var done = all.filter(function (t) { return t.done; }).length;
    var pct = all.length ? Math.round(done / all.length * 100) : 0;
    var bar = $('progressBar');
    if (bar) bar.style.width = pct + '%';
    var dr = $('doneRatio');
    if (dr) dr.textContent = pct + '%';
    var tc = $('taskCount');
    if (tc) tc.textContent = (all.length - done) + '개 남음';
    var badge = $('workBadge');
    if (badge) {
      var left = all.length - done;
      badge.hidden = !left;
      badge.textContent = String(left);
    }
    var stats = $('catStats');
    if (stats) {
      stats.innerHTML = CATS.map(function (c) {
        var items = all.filter(function (t) { return t.cat === c; });
        var d2 = items.filter(function (t) { return t.done; }).length;
        var p = items.length ? Math.round(d2 / items.length * 100) : 0;
        return '<li><span style="width:68px;white-space:nowrap">' + CAT_ICON[c] + ' ' + esc(c) + '</span>' +
          '<span class="bar"><i style="width:' + p + '%"></i></span>' +
          '<span>' + d2 + '/' + items.length + '</span></li>';
      }).join('');
    }
    var asg = $('assigneeList');
    if (asg) {
      var byId = {};
      all.forEach(function (t) {
        if (!t.assignee) return;
        if (!byId[t.assignee]) byId[t.assignee] = { name: t.assigneeName || '담당', count: 0, done: 0 };
        byId[t.assignee].count++;
        if (t.done) byId[t.assignee].done++;
      });
      var rows = Object.keys(byId).map(function (k) {
        var v = byId[k];
        var mine = me && k === me.id;
        var col = mine ? me.color : '#9aa3b0';
        return '<li><span class="avatar-mini" style="background:' + esc(col) + '">' + esc(mine ? me.glyph : '•') + '</span>' +
          '<span style="flex:1">' + esc(v.name) + (mine ? ' (나)' : '') + '</span>' +
          '<span class="muted">' + v.done + '/' + v.count + '</span></li>';
      });
      asg.innerHTML = rows.length ? rows.join('') : '<li class="muted">아직 맡은 사람이 없어요.</li>';
    }
  }

  function addTask(title, cat) {
    title = String(title || '').trim();
    if (!title || !me) return;
    var id = uid(10);
    var t = {
      id: id, title: title.slice(0, 120), cat: CATS.indexOf(cat) >= 0 ? cat : '협업',
      done: false, by: me.id, byName: me.name, assignee: '', assigneeName: '',
      createdAt: now(), updatedAt: now()
    };
    state.tasks[id] = t;
    queueDelta('tasks', t);
    saveSoon();
    renderTasks();
  }

  function toggleTask(id) {
    var t = state.tasks[id];
    if (!t) return;
    t.done = !t.done;
    t.updatedAt = now();
    queueDelta('tasks', t);
    saveSoon();
    renderTasks();
    if (me) {
      if (t.done) say(me.id, '하나 끝! 🎉', 3000);
      else say(me.id, '다시 시작! 💪', 3000);
      if (t.done) goState('work');
    }
  }

  function assignTask(id) {
    var t = state.tasks[id];
    if (!t || !me) return;
    if (t.assignee === me.id) {
      t.assignee = ''; t.assigneeName = '';
      say(me.id, '맡은 일 내려놨어요', 2600);
    } else {
      t.assignee = me.id; t.assigneeName = me.name;
      say(me.id, '이거 내가 할게! 💻', 3000);
      goState('work');
    }
    t.updatedAt = now();
    queueDelta('tasks', t);
    saveSoon();
    renderTasks();
  }

  function delTask(id) {
    var t = state.tasks[id];
    if (!t) return;
    t.deleted = true;
    t.updatedAt = now();
    queueDelta('tasks', t);
    saveSoon();
    renderTasks();
  }

  function delNote(id) {
    var n = state.notes[id];
    if (!n) return;
    n.deleted = true;
    n.updatedAt = now();
    queueDelta('notes', n);
    saveSoon();
    renderNotes();
  }

  function trim(coll, keep) {
    var arr = [];
    for (var id in state[coll]) arr.push(state[coll][id]);
    arr.sort(function (a, b) { return (b.updatedAt || 0) - (a.updatedAt || 0); });
    arr.slice(keep).forEach(function (o) { delete state[coll][o.id]; });
  }

  function renderAll() {
    renderMeCard();
    renderMembers();
    renderChat();
    renderNotes();
    renderTasks();
    var tag = $('chatRoomTag');
    if (tag) tag.textContent = '#' + ROOM;
  }

  /* ───────────── 15. 이벤트 ───────────── */
  function markRead() {
    store(KEY.read, { at: now() });
    unread = 0;
    var b = $('meetingBadge');
    if (b) b.hidden = true;
  }

  function switchView(name) {
    var views = document.querySelectorAll('.view');
    for (var i = 0; i < views.length; i++) views[i].classList.toggle('is-active', views[i].getAttribute('data-view') === name);
    var tabs = document.querySelectorAll('.tab');
    for (var j = 0; j < tabs.length; j++) {
      var on = tabs[j].getAttribute('data-view') === name;
      tabs[j].classList.toggle('is-active', on);
      tabs[j].setAttribute('aria-selected', on ? 'true' : 'false');
    }
    if (name === 'meeting') markRead();
    if (name === 'work') renderTasks();
    if (name === 'office') { lastFrame = 0; }
    try { store('pickle.view', name); } catch (e) { /* noop */ }
  }

  function bind() {
    var tabs = document.querySelectorAll('.tab');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].addEventListener('click', function () { switchView(this.getAttribute('data-view')); });
    }
    var zones = document.querySelectorAll('[data-goto]');
    for (var z = 0; z < zones.length; z++) {
      zones[z].addEventListener('click', function () { switchView(this.getAttribute('data-goto')); });
    }
    var sp = $('statePicker');
    if (sp) sp.addEventListener('click', function (ev) {
      var b = ev.target.closest ? ev.target.closest('.state-btn') : null;
      if (b) goState(b.getAttribute('data-state'));
    });
    var seatRow = document.querySelectorAll('[data-seat]');
    for (var s = 0; s < seatRow.length; s++) {
      seatRow[s].addEventListener('click', function () {
        var k = this.getAttribute('data-seat');
        if (k === 'desk') goState('work');
        else if (k === 'coffee') goState('coffee');
        else goState('meeting');
        switchView('office');
      });
    }

    var cf = $('chatForm');
    if (cf) cf.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var inp = $('chatInput');
      sendChat(inp.value);
      inp.value = '';
      inp.focus();
    });

    var nf = $('noteForm');
    if (nf) nf.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var inp = $('noteInput');
      addNote(inp.value);
      inp.value = '';
    });

    var tf = $('taskForm');
    if (tf) tf.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var inp = $('taskInput'), sel = $('taskCat');
      addTask(inp.value, sel.value);
      inp.value = '';
      inp.focus();
    });

    var filters = $('taskFilters');
    if (filters) filters.addEventListener('click', function (ev) {
      var b = ev.target.closest ? ev.target.closest('.chip') : null;
      if (!b) return;
      taskFilter = b.getAttribute('data-filter');
      var all = filters.querySelectorAll('.chip');
      for (var k = 0; k < all.length; k++) all[k].classList.toggle('is-on', all[k] === b);
      renderTasks();
    });

    var tl = $('taskList');
    if (tl) tl.addEventListener('click', function (ev) {
      var el = ev.target.closest ? ev.target : null;
      var tg = el && el.closest('[data-toggle]');
      var as = el && el.closest('[data-assign]');
      var dl = el && el.closest('[data-deltask]');
      if (tg) { toggleTask(tg.getAttribute('data-toggle')); return; }
      if (as) { assignTask(as.getAttribute('data-assign')); return; }
      if (dl) { delTask(dl.getAttribute('data-deltask')); }
    });

    var cl = $('chatList');
    if (cl) cl.addEventListener('click', function (ev) {
      var el = ev.target.closest ? ev.target : null;
      var rb = el && el.closest('[data-react]');
      var pb = el && el.closest('[data-pin]');
      if (rb) { toggleReact(rb.getAttribute('data-mid'), rb.getAttribute('data-react')); return; }
      if (pb) { pinToNotes(pb.getAttribute('data-pin')); }
    });

    var nl = $('noteList');
    if (nl) nl.addEventListener('click', function (ev) {
      var el = ev.target.closest ? ev.target : null;
      var dn = el && el.closest('[data-delnote]');
      if (dn) delNote(dn.getAttribute('data-delnote'));
    });

    var pr = $('presetRow');
    if (pr) pr.addEventListener('click', function (ev) {
      var el = ev.target.closest ? ev.target : null;
      var iv = el && el.closest('[data-invite]');
      if (iv) invite(iv.getAttribute('data-invite'));
    });

    var inviteBtns = [$('btnInvite'), $('roomChip')];
    inviteBtns.forEach(function (b) {
      if (!b) return;
      b.addEventListener('click', function () { invite(); });
    });

    if ($('btnSettings')) $('btnSettings').addEventListener('click', openSettings);
    if ($('btnCloseSettings')) $('btnCloseSettings').addEventListener('click', function () { $('settingsModal').hidden = true; });
    if ($('btnHelp')) $('btnHelp').addEventListener('click', openHelp);
    if ($('footHelp')) $('footHelp').addEventListener('click', function (e) { e.preventDefault(); openHelp(); });
    if ($('btnCloseHelp')) $('btnCloseHelp').addEventListener('click', function () { $('helpModal').hidden = true; });
    if ($('btnEditMe')) $('btnEditMe').addEventListener('click', openJoin);
    if ($('btnEditMe2')) $('btnEditMe2').addEventListener('click', function () { $('settingsModal').hidden = true; openJoin(); });

    if ($('joinGo')) $('joinGo').addEventListener('click', doJoin);

    if ($('btnCopyLink')) $('btnCopyLink').addEventListener('click', function () { invite(); });
    if ($('btnNewRoom')) $('btnNewRoom').addEventListener('click', function () {
      var code = roomCode();
      location.href = location.pathname + '?room=' + code;
    });
    if ($('btnJoinRoom')) $('btnJoinRoom').addEventListener('click', function () {
      var v = prompt('방 코드를 입력하세요 (예: PIXEL12)');
      if (!v) return;
      var code = v.toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (code.length < 3) { toast('코드가 너무 짧아요'); return; }
      location.href = location.pathname + '?room=' + code;
    });
    if ($('btnSaveDb')) $('btnSaveDb').addEventListener('click', saveDb);
    if ($('btnTestDb')) $('btnTestDb').addEventListener('click', testDb);
    if ($('btnResetDb')) $('btnResetDb').addEventListener('click', function () {
      cfg.mqttUrl = DEFAULT_MQTT; cfg.fbUrl = '';
      store(KEY.cfg, cfg);
      if ($('setMqttUrl')) $('setMqttUrl').value = cfg.mqttUrl;
      if ($('setFbUrl')) $('setFbUrl').value = '';
      if ($('dbMsg')) $('dbMsg').textContent = '기본값으로 돌아갔어요. 새로고침하면 다시 연결돼요.';
      startFirebase();
      connectMqtt();
    });
    if ($('btnClearRoom')) $('btnClearRoom').addEventListener('click', function () {
      if (!confirm('이 방의 채팅·할 일·안건 기록을 이 브라우저에서 지울까요? (다른 기기 기록은 그대로)')) return;
      try { localStorage.removeItem(KEY.state); } catch (e) { /* noop */ }
      state.tasks = {}; state.notes = {}; state.msgs = {};
      renderAll();
      toast('이 방 기록을 지웠어요');
    });

    var modals = document.querySelectorAll('.modal');
    for (var mo = 0; mo < modals.length; mo++) {
      modals[mo].addEventListener('click', function (ev) { if (ev.target === this) this.hidden = true; });
    }
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') {
        var open = document.querySelectorAll('.modal');
        for (var k = 0; k < open.length; k++) open[k].hidden = true;
      }
    });
    window.addEventListener('beforeunload', function () { saveState(); });

    // 탭이 숨겨지면 알림 배지 계산
    document.addEventListener('visibilitychange', function () { if (!document.hidden) markRead(); });
  }

  function invite(name) {
    var link = location.origin + location.pathname + '?room=' + ROOM;
    copyText(link).then(function (ok) {
      toast(ok ? '초대 링크를 복사했어요! ' + (name ? name + ' 님께 보내보세요' : '') : '링크: ' + link, ok ? 2400 : 5200);
    });
  }

  function openHelp() { if ($('helpModal')) $('helpModal').hidden = false; }

  /* ───────────── 16. 참여 모달 ───────────── */
  var draft = { name: '꼬꼬', glyph: 'ㄱ', emoji: '🥒', color: '#e4573d' };

  function openJoin() {
    draft = me ? { name: me.name, glyph: me.glyph, emoji: me.emoji, color: me.color } : { name: '꼬꼬', glyph: 'ㄱ', emoji: '🥒', color: '#e4573d' };
    buildJoin();
    var jm = $('joinModal');
    if (jm) jm.hidden = false;
    var jn = $('joinName');
    if (jn) setTimeout(function () { jn.focus(); jn.select(); }, 60);
    var jr = $('joinRoom');
    if (jr) jr.textContent = ROOM;
  }

  function buildJoin() {
    var gg = $('glyphGrid');
    if (gg) {
      gg.innerHTML = GLYPHS.map(function (g) {
        return '<button class="glyph-btn' + (g === draft.glyph ? ' is-on' : '') + '" data-glyph="' + g + '" type="button">' + g + '</button>';
      }).join('');
    }
    var eg = $('emojiGrid');
    if (eg) {
      eg.innerHTML = EMOJIS.map(function (e) {
        return '<button class="emoji-btn-p' + (e === draft.emoji ? ' is-on' : '') + '" data-emoji="' + e + '" type="button">' + e + '</button>';
      }).join('');
    }
    var cg = $('colorGrid');
    if (cg) {
      cg.innerHTML = COLORS.map(function (c) {
        return '<button class="color-btn' + (c === draft.color ? ' is-on' : '') + '" style="background:' + c + '" data-color="' + c + '" type="button" aria-label="' + c + '"></button>';
      }).join('');
    }
    var jn = $('joinName');
    if (jn) jn.value = draft.name;
    var jp = $('jpName');
    if (jp) jp.textContent = draft.name;
    var js = $('jpSub');
    if (js) js.textContent = draft.glyph + ' · ' + draft.emoji;
    drawAvatar($('joinPreview'), { color: draft.color, glyph: draft.glyph, isKoko: (draft.glyph === 'ㄱ'), phase: 0 }, true);
  }

  function bindJoinOnce() {
    var jm = $('joinModal');
    if (!jm) return;
    jm.addEventListener('click', function (ev) {
      var el = ev.target.closest ? ev.target : null;
      var g = el && el.closest('[data-glyph]');
      var e = el && el.closest('[data-emoji]');
      var c = el && el.closest('[data-color]');
      if (g) { draft.glyph = g.getAttribute('data-glyph'); buildJoin(); }
      if (e) { draft.emoji = e.getAttribute('data-emoji'); buildJoin(); }
      if (c) { draft.color = c.getAttribute('data-color'); buildJoin(); }
    });
    var jn = $('joinName');
    if (jn) jn.addEventListener('input', function () {
      draft.name = jn.value.slice(0, 12);
      var jp = $('jpName');
      if (jp) jp.textContent = draft.name || '이름 없음';
    });
    if (jn) jn.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); doJoin(); } });
  }

  function doJoin() {
    if (!draft.name || !draft.name.trim()) { toast('이름을 적어주세요'); return; }
    var existing = store(KEY.me);
    me = {
      id: (existing && existing.id) || 'u_' + uid(10),
      name: draft.name.trim().slice(0, 12),
      glyph: draft.glyph,
      emoji: draft.emoji,
      color: draft.color,
      isKoko: draft.glyph === 'ㄱ',
      x: existing && existing.x ? existing.x : WP.center.x,
      y: existing && existing.y ? existing.y : WP.center.y,
      tx: null, ty: null, moving: false, face: 1,
      state: existing && existing.state ? existing.state : 'work',
      joinedAt: (existing && existing.joinedAt) || now()
    };
    store(KEY.me, { id: me.id, name: me.name, glyph: me.glyph, emoji: me.emoji, color: me.color, x: me.x, y: me.y, state: me.state, joinedAt: me.joinedAt });
    if ($('joinModal')) $('joinModal').hidden = true;
    renderMeCard();
    renderMembers();
    publishPresence(true);
    goState(me.state === 'idle' ? 'work' : me.state);
    toast(me.name + ' 님, 어서 오세요! 🥒');
    if (net.mqtt) { broadcast({ t: 'q', from: me.id }); }
    if (net.fbOn) fbPull();
  }

  /* ───────────── 17. 설정 모달 ───────────── */
  function openSettings() {
    if ($('setRoomCode')) $('setRoomCode').value = ROOM;
    if ($('setMqttUrl')) $('setMqttUrl').value = cfg.mqttUrl || DEFAULT_MQTT;
    if ($('setFbUrl')) $('setFbUrl').value = cfg.fbUrl || '';
    if ($('dbMsg')) $('dbMsg').textContent = '';
    setSvcList();
    var sm = $('settingsModal');
    if (sm) sm.hidden = false;
  }

  function saveDb() {
    var m = $('setMqttUrl'), f = $('setFbUrl');
    var mu = m ? m.value.trim() : '';
    var fu = f ? f.value.trim() : '';
    if (mu && !/^wss?:\/\//i.test(mu)) { if ($('dbMsg')) $('dbMsg').textContent = 'MQTT 주소는 wss:// 로 시작해야 해요.'; return; }
    cfg.mqttUrl = mu || DEFAULT_MQTT;
    cfg.fbUrl = fu;
    store(KEY.cfg, cfg);
    if ($('dbMsg')) $('dbMsg').textContent = '저장했어요. 다시 연결하는 중…';
    connectMqtt();
    startFirebase();
    setTimeout(function () {
      if ($('dbMsg')) $('dbMsg').textContent = '연결 상태 — MQTT: ' + (net.mqttOn ? '연결됨' : '연결 안 됨') + ' / Firebase: ' + (net.fbOn ? '연결됨' : (cfg.fbUrl ? '연결 안 됨' : '꺼짐'));
      setSvcList();
    }, 2600);
  }

  function testDb() {
    var f = $('setFbUrl');
    var url = f ? f.value.trim() : '';
    if (!url) { if ($('dbMsg')) $('dbMsg').textContent = 'Firebase 주소를 먼저 넣어주세요. (선택 사항이에요)'; return; }
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
    url = url.replace(/\/+$/, '');
    if ($('dbMsg')) $('dbMsg').textContent = '테스트 중…';
    fetch(url + '/.json?shallow=true', { cache: 'no-store' })
      .then(function (r) {
        if (r.status === 401 || r.status === 403) throw new Error('권한이 막혀 있어요 (규칙을 .read/.write true 로)');
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function () { if ($('dbMsg')) $('dbMsg').textContent = '✅ 연결 성공! 저장하면 이 DB로 동기화돼요.'; })
      .catch(function (e) { if ($('dbMsg')) $('dbMsg').textContent = '❌ ' + (e && e.message ? e.message : '연결 실패'); });
  }

  /* ───────────── 18. 부팅 ───────────── */
  function boot() {
    var roomTag = $('chatRoomTag');
    if (roomTag) roomTag.textContent = '#' + ROOM;
    if ($('roomCode')) $('roomCode').textContent = ROOM;

    startLocalChannel();
    loadState();

    var saved = store(KEY.me);
    if (saved && saved.id) {
      me = {
        id: saved.id, name: saved.name || '꼬꼬', glyph: saved.glyph || 'ㄱ', emoji: saved.emoji || '🥒',
        color: saved.color || '#e4573d', isKoko: (saved.glyph || 'ㄱ') === 'ㄱ',
        x: saved.x || WP.center.x, y: saved.y || WP.center.y, tx: null, ty: null,
        moving: false, face: 1, state: saved.state || 'work', joinedAt: saved.joinedAt || now()
      };
    }

    if (NEW_ROOM && emptyRoom()) seedRoom();

    bind();
    bindJoinOnce();
    renderAll();
    detectNewMessages();

    if ($('setRoomCode')) $('setRoomCode').value = ROOM;

    var lastView = store('pickle.view');
    if (lastView && (lastView === 'meeting' || lastView === 'work' || lastView === 'office')) {
      if (lastView !== 'office') switchView(lastView);
    }

    connectMqtt();
    startFirebase();
    setInterval(refreshNet, 5000);
    // 10초마다 생존 신고 (자리에서 멈춰 있어도 다른 기기에 보이도록)
    setInterval(function () { if (me) publishPresence(true); }, 10000);

    if (!me) {
      openJoin();
    } else {
      publishPresence(true);
      if (me.state) goState(me.state);
    }

    // 시계
    function clock() {
      var d = new Date();
      var el = $('officeClock');
      if (el) el.textContent = pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    }
    clock();
    setInterval(clock, 15000);

    // 새 메시지 알림(탭 비활성 시)
    setInterval(function () {
      var t = now();
      var cnt = 0;
      for (var id in state.members) {
        var m = state.members[id];
        if (!m.seenAt || t - m.seenAt > 32000) continue;
        cnt++;
      }
      if (cnt > 0) refreshNet();
      if (document.getElementById('view-meeting').classList.contains('is-active')) markRead();
      detectNewMessages();
    }, 6000);

    requestAnimationFrame(loop);
    window.__appReady = true;
    window.__pickle = { room: ROOM, state: state, net: net, me: function () { return me; } };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
