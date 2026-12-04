// 你好：最小的狸猫机 app（例子）。一页，一个按钮，点了手机弹一句话。
(function () {
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
  }
  var app = {
    id: 'hello',
    name: '你好',
    icon: '👋',
    color: '#F3C7CD',
    note: '最小的例子：点一下按钮，手机弹一句话',
    open: function (screen, phone) {
      screen.el.innerHTML =
        '<div class="tp-card">' +
          '<div class="tp-title">你好，' + esc(phone.user().name) + '</div>' +
          '<p class="tp-hint">这是一个最小的狸猫机 app。</p>' +
          '<div class="tp-btns"><button class="tp-btn pri" data-act="hi">打个招呼</button></div>' +
        '</div>';
      screen.el.querySelector('[data-act="hi"]').addEventListener('click', function () {
        phone.ui.toast('你好呀！');
      });
    }
  };
  (window.parent.TanukiPhoneApps = window.parent.TanukiPhoneApps || []).push(app);
})();
