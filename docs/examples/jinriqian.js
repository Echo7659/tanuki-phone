// 今日签：每天在手机上摇一支签（狸猫机 app 例子）。
// 摇签在手机里自己抽，不消耗回复；「请 AI 解签」消耗 1 次回复；「发给 TA」攒进和 TA 的私聊（玩家点 ➤ 才发）；
// 「让它应验」：下一轮正文会写到它，不消耗回复。每个聊天记得故事里的今天摇到了哪一支。
(function () {
  // 签：[等级, 名字, 签诗, 一句白话]
  var LOTS = [
    ['上上签', '春风', '一夜东风吹客窗，门前桃李各成行', '等了很久的那件事，已经在路上了。'],
    ['上上签', '归雁', '雁字回时月满楼，故人书信到心头', '有人在想你，今天会有消息。'],
    ['上上签', '明灯', '夜行千里不须愁，前头自有一盏灯', '放心往前走，有人替你留着灯。'],
    ['上上签', '花开', '枝头含笑等春来，一朝风暖满园开', '你准备了很久的，到时候了。'],
    ['上签', '晴窗', '雨过山前天放晴，推窗一望万峰青', '烦心事今天会散开一些。'],
    ['上签', '同舟', '两人共渡一江水，风浪虽多不湿衣', '身边那个人，比你以为的更靠得住。'],
    ['上签', '新茶', '新茶一盏煮清泉，坐看云起不知年', '慢一点，好事会自己找上门。'],
    ['上签', '青鸟', '青鸟衔书过小桥，一声轻唤胜春潮', '主动说一句，会有回音。'],
    ['上签', '灯花', '昨夜灯花报喜来，今朝门外鹊声催', '留意今天的小巧合。'],
    ['上签', '长街', '长街十里尽灯红，偶遇旧人笑语中', '出门走走，会碰到想见的人。'],
    ['上签', '种豆', '春种一粒豆生芽，秋来满架挂云霞', '现在做的小事，以后会开花。'],
    ['上签', '渡口', '渡口船来正好时，不迟不早恰相逢', '时机刚好，别再犹豫。'],
    ['中签', '半月', '半轮明月半轮云，半是欢喜半是嗔', '有甜也有一点别扭，说开就好。'],
    ['中签', '落子', '棋到中盘莫急收，一招闲子转乾坤', '先别急着下结论。'],
    ['中签', '隔帘', '隔帘听雨不知声，心事千重说与谁', '心里那句话，找个人说出来。'],
    ['中签', '回廊', '回廊九曲路三叉，左右徘徊看落花', '有个选择要做，听听自己的第一反应。'],
    ['中签', '小舟', '小舟一叶泊寒汀，不进不退待潮生', '等一等，潮水会来的。'],
    ['中签', '旧信', '翻出旧信墨犹香，当时一笑已茫茫', '想起一个人，可以问候一声。'],
    ['中签', '晚风', '晚风吹散一天云，归鸟声中又黄昏', '今天就到这儿，对自己好一点。'],
    ['中签', '雾桥', '雾里看桥桥不见，脚下一步一分明', '看不清远处没关系，先走好眼前这一步。'],
    ['下签', '逆水', '逆水行舟力渐微，不如泊岸待风回', '今天别硬碰硬，退半步更好。'],
    ['下签', '残灯', '一盏残灯照夜长，风吹帘动影彷徨', '有点累了，歇一歇再说。'],
    ['下签', '迷途', '山深林密路难寻，回首来时是旧林', '绕回原点也不坏，换个方向试试。'],
    ['下签', '冷雨', '冷雨敲窗夜未央，炉边一碗热汤香', '再难的一天，也有一碗热汤等着你。']
  ];
  var ICON = '<svg viewBox="0 0 60 60"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F7C873"/><stop offset="1" stop-color="#D9822B"/></linearGradient></defs>' +
    '<rect width="60" height="60" fill="url(#g)"/><g stroke="#7A3B12" stroke-width="2.4" stroke-linecap="round"><path d="M24 12l3 18"/><path d="M31 9v21"/><path d="M38 13l-3 17"/></g>' +
    '<rect x="19" y="27" width="22" height="22" rx="4" fill="#B5462E"/><rect x="19" y="27" width="22" height="5" rx="2" fill="#8E3220"/>' +
    '<text x="30" y="44" text-anchor="middle" font-size="10" fill="#FBE3B8" font-family="serif">签</text></svg>';
  var CSS =
    '.jq-top{text-align:center;padding:22px 8px 4px}' +
    '.jq-tube{display:inline-block;font-size:64px;line-height:1;transform-origin:50% 90%}' +
    '.jq-tube.shake{animation:jq-shake .6s ease-in-out}' +
    '@keyframes jq-shake{0%,100%{transform:rotate(0)}20%{transform:rotate(-14deg)}40%{transform:rotate(12deg)}60%{transform:rotate(-8deg)}80%{transform:rotate(6deg)}}' +
    '.jq-day{margin:12px 0 4px;font-size:12px;color:var(--tp-ink2)}' +
    '.jq-card{margin:6px auto 12px;max-width:270px;padding:18px 16px 16px;border-radius:16px;text-align:center;background:linear-gradient(180deg,#fff8ec,#fbe9d4);border:1px solid #edd3b1;box-shadow:0 6px 18px rgba(150,100,40,.14)}' +
    '.jq-lv{display:inline-block;padding:2px 12px;border-radius:999px;background:#b8432f;color:#fff;font-size:12px;letter-spacing:.2em}' +
    '.jq-card.mid .jq-lv{background:#9a7a3a}.jq-card.low .jq-lv{background:#6f6a78}' +
    '.jq-name{margin:10px 0 6px;font-size:22px;font-weight:600;letter-spacing:.1em;color:#5a3a22}' +
    '.jq-poem{font-size:14px;line-height:1.9;color:#4a3626}' +
    '.jq-say{margin-top:10px;padding-top:10px;border-top:1px dashed #e2c7a4;font-size:12.5px;color:#7a5a3a}' +
    '.jq-ai p{margin:0;font-size:13px;line-height:1.7}' +
    '.jq-pend{display:flex;align-items:center;gap:8px;margin:4px 0 8px;padding:8px 10px;border-radius:10px;background:var(--tp-accent-soft);font-size:12px}' +
    '.jq-pend span{flex:1;min-width:0}' +
    '.jq-pend button{flex:none;border:0;background:#fff;border-radius:999px;padding:3px 10px;font-size:12px;cursor:pointer}' +
    '@media (prefers-reduced-motion:reduce){.jq-tube.shake{animation:none}}';

  var P = null;   // init 时拿到的 phone，badge() 要用
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
  }
  function today() { return P.storyTime().day; }
  // 这个聊天里、故事里今天摇到的那一支：{ day, i, ai }；今天还没摇就是 null
  function drawn() { var t = P.data.get('today'); return t && t.day === today() ? t : null; }
  function lotText(L, t) { return '🎋 今日签 · ' + L[0] + '「' + L[1] + '」\n' + L[2] + (t.ai ? '\n解：' + t.ai : ''); }

  function render(screen) {
    var el = screen.el, t = drawn();
    if (!t) {
      el.innerHTML =
        '<div class="jq-top"><div class="jq-tube" id="tube">🎋</div>' +
        '<div class="jq-day">' + esc(P.storyTime().date) + '</div>' +
        '<p class="tp-hint">每天摇一支，看看今天的签。摇签不消耗回复。</p></div>' +
        '<div class="tp-btns"><button class="tp-btn pri" data-a="draw">摇一支</button></div>';
    } else {
      var L = LOTS[t.i] || LOTS[0], pend = P.story.pending();
      var lv = L[0] === '中签' ? ' mid' : L[0] === '下签' ? ' low' : '';
      el.innerHTML =
        '<div class="jq-card' + lv + '"><div class="jq-lv">' + esc(L[0]) + '</div><div class="jq-name">「' + esc(L[1]) + '」</div>' +
        '<div class="jq-poem">' + esc(L[2]) + '</div><div class="jq-say">' + esc(L[3]) + '</div></div>' +
        (t.ai ? '<div class="tp-card jq-ai"><div class="tp-title">解签</div><p>' + esc(t.ai) + '</p></div>' : '') +
        '<div class="tp-btns">' +
          (t.ai ? '' : '<button class="tp-btn pri" data-a="ask">请 AI 解签（消耗 1 次回复）</button>') +
          '<button class="tp-btn" data-a="send">发给 TA</button>' +
          '<button class="tp-btn" data-a="happen">' + (pend ? '换成这支应验' : '让它应验') + '</button>' +
        '</div>' +
        (pend ? '<div class="jq-pend"><span>下一轮正文会写到它</span><button data-a="cancel">算了</button></div>'
              : '<p class="tp-hint">「让它应验」：下一轮正文里，这支签会悄悄应验一点，不消耗回复。</p>') +
        '<p class="tp-hint">' + esc(t.day) + ' 摇到的；故事里到了明天，再来摇新的。</p>';
    }
    el.onclick = function (ev) {
      var b = ev.target.closest('[data-a]'); if (!b || b.disabled) return;
      var a = b.getAttribute('data-a'), cur = drawn();
      if (a === 'draw') {
        var tube = el.querySelector('#tube'); if (tube) tube.className = 'jq-tube shake';
        b.disabled = true;
        setTimeout(function () {
          P.data.set('today', { day: today(), i: Math.floor(Math.random() * LOTS.length), ai: '' }).then(function () {
            P.refreshBadge();
            if (screen.isOpen()) render(screen);
          });
        }, 600);
      } else if (a === 'ask' && cur) {
        var L = LOTS[cur.i] || LOTS[0];
        b.disabled = true; b.textContent = '在解…';
        P.ai.ask('{{user}}今天在「今日签」里摇到一支签：' + L[0] + '「' + L[1] + '」，签诗是「' + L[2] + '」。\n' +
          '请像一位说话温和的解签人那样，把这支签和{{user}}最近在故事里的事连起来解一解：三四句，一百字以内；话说七分，留一点让{{user}}自己想；' +
          '最后一句给一个今天就能做到的小建议。只写解签的话，不加标题。').then(function (txt) {
          cur.ai = txt.replace(/\s+/g, ' ').slice(0, 300);
          return P.data.set('today', cur);
        }).catch(function (e) {
          P.ui.toast(e.message);
        }).then(function () { if (screen.isOpen()) render(screen); });
      } else if (a === 'send' && cur) {
        P.ui.pickContact('把这支签发给谁？').then(function (c) {
          if (c) P.chat.stash(c.id, lotText(LOTS[cur.i] || LOTS[0], cur));
        });
      } else if (a === 'happen' && cur) {
        var L2 = LOTS[cur.i] || LOTS[0];
        P.story.happen('{{user}}今天在手机上摇到一支签，' + L2[0] + '「' + L2[1] + '」：' + L2[2] + '。' +
          '这支签说的事，在这一轮里悄悄应验一点：一个巧合、一句话、一个小插曲都行。').then(function () {
          if (screen.isOpen()) render(screen);
        }).catch(function (e) { P.ui.toast(e.message); });
      } else if (a === 'cancel') {
        P.story.cancel().then(function () { if (screen.isOpen()) render(screen); });
      }
    };
  }

  var app = {
    id: 'jinriqian',
    name: '今日签',
    icon: ICON,
    note: '每天摇一支签，可以请 AI 解签、发给 TA、让它在正文里应验',
    init: function (phone) {
      P = phone;
      phone.css(CSS);
      phone.on('floor', function () { phone.refreshBadge(); });   // 故事里可能到了第二天
      phone.on('chat', function () { phone.refreshBadge(); });
    },
    open: function (screen, phone) { P = phone; render(screen); },
    badge: function () { return P && !drawn() ? 1 : 0; }      // 今天还没摇：图标上亮个 1
  };
  (window.parent.TanukiPhoneApps = window.parent.TanukiPhoneApps || []).push(app);
})();
