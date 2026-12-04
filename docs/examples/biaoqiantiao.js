// 标签条：狸猫机 app 例子。玩家在一块共用的板上贴标签条（自己写的字，标签机打出来的样子）；
// 手机下一次本来就要找 AI 的时候（和 TA 私聊、刷动态），顺带让共用这块板的那个人拿笔改一改：划掉几个字，旁边手写一句。不另外消耗回复。
// 用到：phone.ai.later（顺带写）+ 「later」事件、.tp-hand（手写字）、phone.data（跟着聊天存）、phone.ui.pickContact、badge。
(function () {
  var W = window.parent;
  var MAX_STRIPS = 12, MAX_LEN = 20, HAND_MAX = 16;
  var TAPES = [
    { bg: '#26344f', fg: '#f4f1ea' },   // 藏青
    { bg: '#b8453a', fg: '#fff4ec' },   // 砖红
    { bg: '#f1c453', fg: '#3a2c12' },   // 柠檬黄
    { bg: '#6fa889', fg: '#f6fff8' },   // 薄荷
    { bg: '#e9a3b4', fg: '#4a2330' }    // 粉
  ];
  var P = null;                 // 手机给的 phone
  var D = { with: '', strips: [], last: null };   // 这个聊天的存档
  var maps = {};                // 顺带要求的原文 → 那次带上的标签条 id（写回来时按编号找回去）
  var openScreen = null, picked = '', color = 0, draft = '';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
  }
  function today() { try { return P.storyTime().day || ''; } catch (e) { return ''; } }
  function person() {
    var cs = P.contacts(), i;
    for (i = 0; i < cs.length; i++) if (cs[i].id === D.with) return cs[i];
    return cs[0] || null;
  }
  function load() {
    var all = P.data.all() || {};
    D.with = typeof all.with === 'string' ? all.with : '';
    D.strips = Array.isArray(all.strips) ? all.strips : [];
    D.last = all.last && typeof all.last === 'object' ? all.last : null;
  }
  function save() {
    return Promise.all([P.data.set('with', D.with || null), P.data.set('strips', D.strips), P.data.set('last', D.last)]);
  }
  function unseen() { var n = 0; D.strips.forEach(function (s) { if (s.mod && !s.mod.seen) n++; }); return n; }

  // ── 顺带写：有没改过的标签条，而且（上次改过以后又贴了新的，或者故事里已经换了一天）就挂一条要求 ──
  function arm() {
    var who = person();
    var fresh = D.strips.filter(function (s) { return !s.mod; });
    if (!who || !fresh.length) { P.ai.cancelLater(); return; }
    var last = D.last, day = today();
    var due = !last || fresh.some(function (s) { return s.at > last.at; }) || (day && last.day && day !== last.day);
    if (!due) { P.ai.cancelLater(); return; }
    var pick = fresh.slice(-6);
    var ask = '{{user}}和' + who.name + '共用一块贴标签条的板，{{user}}在上面贴了这些标签条（每条一行，前面是编号）：\n' +
      pick.map(function (s, i) { return (i + 1) + '. ' + s.t; }).join('\n') + '\n' +
      who.name + '看到了，挑其中一两条，拿笔改一改：可以划掉其中几个字或者整条，再在旁边手写一句' + who.name + '自己的话（不超过 ' + HAND_MAX + ' 个字）。' +
      '要像' + who.name + '会做的事，和最近的故事接得上；可以是回应、吐槽、答应、偷偷改主意。\n' +
      '每改一条写一行，格式：编号｜要划掉的字（必须是那一条里原样连着的一段，整条划掉就写整条；不划就空着）｜手写的话\n只写这一两行。';
    maps[ask] = pick.map(function (s) { return s.id; });
    P.ai.later(ask, { contact: who.id });
  }

  // ── 写回来了：照编号找到那一条，记下划掉的字和手写的话 ──
  function onLater(r) {
    var ids = maps[r.ask]; if (!ids) return;
    var who = person(), n = 0;
    String(r.text || '').split(/\r?\n/).forEach(function (ln) {
      var m = ln.replace(/^[\s*\-•·]+/, '').match(/^(\d{1,2})\s*[.、．:：)]?\s*[|｜]\s*([^|｜]*?)\s*[|｜]\s*(.+)$/);
      if (!m || n >= 2) return;
      var id = ids[Number(m[1]) - 1], s = null;
      D.strips.forEach(function (x) { if (x.id === id) s = x; });
      if (!s || s.mod) return;
      var cross = m[2].replace(/^[「“"']+|[」”"']+$/g, '').trim();
      if (cross && s.t.indexOf(cross) === -1) cross = '';
      if (/^(空|无|不划|没有|-+|—+)$/.test(cross)) cross = '';
      var hand = m[3].replace(/^[「“"']+|[」”"']+$/g, '').trim();
      if (hand.length > HAND_MAX + 8) hand = hand.slice(0, HAND_MAX + 8);
      if (!hand && !cross) return;
      s.mod = { by: who ? who.id : '', name: who ? who.name : '', cross: cross, hand: hand, day: today(), seen: false };
      n++;
    });
    delete maps[r.ask];
    if (!n) { arm(); return; }                       // 写坏了：再挂一次，等下一回
    D.last = { day: today(), at: Date.now() };
    save().then(function () {
      P.refreshBadge();
      if (openScreen && openScreen.isOpen()) render(openScreen);
      else P.ui.toast('标签条上多了' + (who ? who.name : 'TA') + '的字');
      arm();
    });
  }

  // ── 画 ──
  var CSS =
    '.bq-top{display:flex;align-items:center;gap:8px;margin:0 0 10px}' +
    '.bq-with{display:flex;align-items:center;gap:6px;padding:4px 10px 4px 4px;border-radius:999px;background:#fff;border:1px solid var(--tp-line);font-size:12.5px;cursor:pointer}' +
    '.bq-with i{width:22px;height:22px;border-radius:50%;background:#ddd center/cover;flex:none;font-style:normal;display:flex;align-items:center;justify-content:center;font-size:11px;color:#fff}' +
    '.bq-wait{margin-left:auto;font-size:11px;color:var(--tp-ink3)}' +
    '.bq-board{position:relative;padding:16px 12px 10px;border-radius:16px;min-height:180px;' +
      'background:radial-gradient(circle at 20% 30%,rgba(255,255,255,.25) 0 2px,transparent 3px) 0 0/18px 18px,linear-gradient(160deg,#d9b98c,#c9a273);' +
      'box-shadow:inset 0 0 0 6px #b98d5a,inset 0 2px 10px rgba(60,30,0,.35)}' +
    '.bq-empty{color:#5b4123;font-size:12.5px;line-height:1.7;padding:26px 10px;text-align:center}' +
    '.bq-s{position:relative;margin:0 0 18px;display:flex;flex-direction:column;align-items:flex-start}' +
    '.bq-s:nth-child(even){align-items:flex-end}' +
    '.bq-tape{position:relative;display:inline-block;max-width:92%;padding:7px 14px 6px;border-radius:3px;font-weight:700;font-size:14px;letter-spacing:.14em;' +
      'box-shadow:0 2px 0 rgba(0,0,0,.18),0 4px 8px rgba(40,20,0,.25);text-shadow:0 1px 0 rgba(255,255,255,.28),0 -1px 0 rgba(0,0,0,.25);cursor:pointer;' +
      '-webkit-mask:radial-gradient(circle at 0 50%,transparent 3px,#000 3.5px) left/51% 100% no-repeat,radial-gradient(circle at 100% 50%,transparent 3px,#000 3.5px) right/51% 100% no-repeat;' +
      'mask:radial-gradient(circle at 0 50%,transparent 3px,#000 3.5px) left/51% 100% no-repeat,radial-gradient(circle at 100% 50%,transparent 3px,#000 3.5px) right/51% 100% no-repeat}' +
    '.bq-tape s{text-decoration:none;position:relative}' +
    '.bq-tape s::after{content:"";position:absolute;left:-3px;right:-3px;top:46%;height:2.5px;border-radius:2px;background:#14204a;box-shadow:0 0 0 1px rgba(255,255,255,.6);transform:rotate(-2deg)}' +
    '.bq-hand{margin:4px 10px 0;color:#15306e;font-size:19px;line-height:1.25;transform:rotate(-2.5deg);max-width:88%}' +
    '.bq-s:nth-child(even) .bq-hand{transform:rotate(2deg)}' +
    '.bq-hand small{font-size:13px;opacity:.75;margin-left:6px}' +
    '.bq-new .bq-hand{animation:bqin 1.2s ease-out both}' +
    '@keyframes bqin{from{opacity:0;clip-path:inset(0 100% 0 0)}to{opacity:1;clip-path:inset(0 0 0 0)}}' +
    '.bq-rip{margin:6px 4px 0;font-size:11.5px;padding:3px 10px;border-radius:999px;border:1px solid rgba(0,0,0,.15);background:#fff8ef;color:#7a4a2a;cursor:pointer}' +
    '.bq-add{margin:12px 0 0}' +
    '.bq-add .tp-row{flex-wrap:nowrap}' +
    '.bq-add input{flex:1;min-width:0}' +
    '.bq-dots{display:flex;gap:7px;margin:8px 0 0}' +
    '.bq-dot{width:22px;height:22px;border-radius:50%;border:2px solid #fff;box-shadow:0 0 0 1px rgba(0,0,0,.15);cursor:pointer;padding:0}' +
    '.bq-dot.on{box-shadow:0 0 0 2px var(--tp-ink)}' +
    '@media (prefers-reduced-motion:reduce){.bq-new .bq-hand{animation:none}}';

  function stripHtml(s, i) {
    var tp = TAPES[s.c % TAPES.length], txt = esc(s.t);
    if (s.mod && s.mod.cross) {
      var k = s.t.indexOf(s.mod.cross);
      if (k !== -1) txt = esc(s.t.slice(0, k)) + '<s>' + esc(s.mod.cross) + '</s>' + esc(s.t.slice(k + s.mod.cross.length));
    }
    var rot = ((i * 37) % 5 - 2) * 0.7;
    return '<div class="bq-s' + (s.mod && !s.mod.seen ? ' bq-new' : '') + '" data-id="' + esc(s.id) + '">' +
      '<span class="bq-tape" style="background:' + tp.bg + ';color:' + tp.fg + ';transform:rotate(' + rot + 'deg)">' + txt + '</span>' +
      (s.mod && s.mod.hand ? '<div class="bq-hand tp-hand">' + esc(s.mod.hand) + '</div>' : '') +
      (picked === s.id ? '<button class="bq-rip" data-a="rip">撕掉这条</button>' : '') +
      '</div>';
  }
  function render(screen) {
    openScreen = screen;
    var who = person(), pend = !!P.ai.laterPending();
    var av = who && who.avatar ? 'style="background-image:url(&quot;' + esc(who.avatar) + '&quot;)"' : 'style="background:#9a8f84"';
    screen.el.innerHTML = '<div class="bq-top">' +
        (who ? '<span class="bq-with" data-a="who"><i ' + av + '>' + (who.avatar ? '' : esc(who.name.slice(0, 1))) + '</i>和 ' + esc(who.name) + ' 共用 ›</span>' : '<span class="tp-hint">通讯录里还没有人</span>') +
        (pend && who ? '<span class="bq-wait">✎ 等' + esc(who.name) + '看到</span>' : '') +
      '</div>' +
      '<div class="bq-board">' +
        (D.strips.length ? D.strips.map(stripHtml).join('')
          : '<div class="bq-empty">板上还空着。<br>写一条贴上去，' + (who ? esc(who.name) : 'TA') + '看到了，可能会拿笔改一改。</div>') +
      '</div>' +
      '<div class="bq-add">' +
        '<div class="tp-row"><input data-a="text" maxlength="' + MAX_LEN + '" placeholder="写一条（最多 ' + MAX_LEN + ' 个字）">' +
        '<button class="tp-btn pri" data-a="stick" style="flex:none;min-width:64px">贴上</button></div>' +
        '<div class="bq-dots">' + TAPES.map(function (t, i) { return '<button class="bq-dot' + (i === color ? ' on' : '') + '" data-a="color" data-c="' + i + '" style="background:' + t.bg + '" aria-label="颜色 ' + (i + 1) + '"></button>'; }).join('') + '</div>' +
        '<p class="tp-hint" style="margin-top:8px">手机下一次本来就要找 AI 的时候（和 TA 私聊、刷动态）顺带改，不另外消耗回复。</p>' +
      '</div>';
    var inp = screen.el.querySelector('[data-a="text"]');
    inp.value = draft;
    inp.addEventListener('input', function () { draft = inp.value; });
    inp.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); stick(screen, inp); } });
    // 看过了：新写的字这一次带着动画，之后就是平常的样子
    if (unseen()) {
      D.strips.forEach(function (s) { if (s.mod) s.mod.seen = true; });
      save().then(function () { P.refreshBadge(); });
    }
  }
  function stick(screen, inp) {
    var t = String(inp.value || '').replace(/\s+/g, ' ').trim().slice(0, MAX_LEN);
    if (!t) { P.ui.toast('先写点什么'); return; }
    if (D.strips.length >= MAX_STRIPS) { P.ui.toast('板上贴满了，撕掉一条再贴'); return; }
    D.strips.push({ id: 's' + Date.now().toString(36), t: t, c: color, at: Date.now(), day: today(), mod: null });
    draft = '';
    save().then(function () { arm(); if (screen.isOpen()) render(screen); });
  }

  var app = {
    id: 'biaoqiantiao',
    name: '标签条',
    icon: '<svg viewBox="0 0 60 60"><rect width="60" height="60" fill="#d8b98e"/><g transform="rotate(-8 30 30)"><rect x="6" y="15" width="44" height="12" rx="2" fill="#26344f"/><rect x="12" y="20" width="26" height="2.4" rx="1.2" fill="#f4f1ea"/></g><g transform="rotate(5 30 36)"><rect x="12" y="32" width="42" height="12" rx="2" fill="#b8453a"/><rect x="18" y="37" width="20" height="2.4" rx="1.2" fill="#fff4ec"/></g><path d="M16 52c6-4 12 2 18-2s9 1 12-1" stroke="#1d3a8f" stroke-width="2.4" fill="none" stroke-linecap="round"/></svg>',
    note: '一块共用的板，贴标签条；共用的那个人会拿笔在上面改一改',
    init: function (phone) {
      P = phone;
      phone.css(CSS);
      load(); arm();
      phone.on('later', onLater);
      phone.on('chat', function () { load(); maps = {}; arm(); });
      phone.on('floor', function () { arm(); });           // 故事里换了一天：又能改了
    },
    badge: function () { return P ? unseen() : 0; },
    open: function (screen, phone) {
      picked = '';
      render(screen);
      screen.el.addEventListener('click', function (ev) {
        var b = ev.target.closest('[data-a], .bq-s'); if (!b) return;
        var a = b.getAttribute('data-a');
        if (a === 'stick') { stick(screen, screen.el.querySelector('[data-a="text"]')); }
        else if (a === 'color') { color = Number(b.getAttribute('data-c')) || 0; render(screen); }
        else if (a === 'who') {
          phone.ui.pickContact('这块板和谁共用？').then(function (c) {
            if (!c) return;
            D.with = c.id; maps = {};
            save().then(function () { arm(); if (screen.isOpen()) render(screen); });
          });
        }
        else if (a === 'rip') {
          D.strips = D.strips.filter(function (s) { return s.id !== picked; }); picked = '';
          save().then(function () { arm(); if (screen.isOpen()) render(screen); });
        }
        else if (!a && b.classList.contains('bq-s')) { var id = b.getAttribute('data-id'); picked = picked === id ? '' : id; render(screen); }
      });
    },
    onClose: function () { openScreen = null; picked = ''; }
  };
  (W.TanukiPhoneApps = W.TanukiPhoneApps || []).push(app);
})();
