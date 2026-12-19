/**
 * <summary>
 * [UI] Thành phần giao diện dùng chung: thông báo (toast), hộp thoại (dialog), menu nổi (menu chuột phải, menu thả xuống)
 * và vài hàm tiện ích (escape HTML, đổi tên tệp thành icon).
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';

  //#region [Util]
  /** <summary>Escape chuỗi để chèn vào HTML.</summary> */
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]; }); }

  /**
   * <summary>Icon và lớp màu theo đuôi tệp.</summary>
   * <param name="name">Tên tệp.</param>
   * <returns>{ ic: lớp Font Awesome, cls: lớp màu }</returns>
   */
  function fileIcon(name){
    var ext = (name.split('.').pop() || '').toLowerCase();
    if (ext === 'lua') return { ic: 'lua-logo', cls: 'lua' }; // biểu tượng Lua tự vẽ (mask SVG, views/shell/ExplorerView.css)
    if (ext === 'json' || ext === 'mwproj') return { ic: 'fa-solid fa-code', cls: 'json' };
    return { ic: 'fa-regular fa-file-lines', cls: 'txt' };
  }

  S.ui = { esc: esc, fileIcon: fileIcon };
  // Nhãn truyền vào toast / dialog / menu là chuỗi gốc tiếng Anh: tự dịch theo ngôn ngữ giao diện (I18nService.js).
  // Chuỗi đã dịch sẵn (có tham số) đi qua t() lần nữa vẫn giữ nguyên.
  var t = S.i18n.t;
  //#endregion

  //#region [Toast]
  var LOG_MAX = 200, log = [], logHooks = [], logSeen = 0, live = {}; // live: toast đang hiện theo nội dung (gộp trùng)

  /**
   * <summary>
   * Hiện thông báo ở góc dưới phải. Thanh dưới đáy co dần cho biết lúc nào nó biến mất; rê chuột vào thì dừng đếm.
   * Mọi thông báo được ghi vào nhật ký (S.ui.log, nút chuông ở thanh trạng thái), chỉ trong phiên này.
   * </summary>
   * <param name="msg">Nội dung.</param>
   * <param name="type">'' | 'ok' | 'err'.</param>
   * <param name="o">Tùy chọn { view: fn (nút Xem, nhãn 'See' vì 'View' đã là menu Hiển thị, còn trong nhật ký), undo: fn (nút Hoàn tác), actions: [{ label, icon, run }], ms }.</param>
   */
  S.ui.toast = function(msg, type, o){
    o = o || {};
    var box = document.getElementById('toasts'), el = document.createElement('div');
    var text = S.i18n.t(msg), ms = o.ms || (o.undo || o.view || (o.actions && o.actions.length) ? 6000 : 4000);
    var acts = (o.actions || []).slice();
    // Cùng nội dung đang hiện (không có nút): không xếp chồng thêm, chỉ đếm lại thời gian và hiện "×N"
    var key = (type || '') + '|' + text, same = !o.view && !o.undo && !acts.length && live[key];
    if (same) { same.bump(); return { close: same.close }; }
    if (o.view) acts.unshift({ label: 'See', icon: 'fa-regular fa-eye', run: o.view });
    if (o.undo) acts.push({ label: 'Undo', icon: 'fa-solid fa-rotate-left', run: o.undo });
    var entry = { at: new Date(), type: type || '', text: text, view: o.view || null };
    log.unshift(entry); if (log.length > LOG_MAX) log.length = LOG_MAX;
    logHooks.forEach(function(h){ h(); });
    el.className = 'toast ' + (type || '');
    el.setAttribute('role', type === 'err' ? 'alert' : 'status');
    el.innerHTML = '<div class="toast-row"><span class="toast-msg"></span><button class="toast-x" title="' + esc(t('Close')) + '" aria-label="' + esc(t('Close')) + '"><i class="fa-solid fa-xmark"></i></button></div>' +
      (acts.length ? '<div class="toast-acts">' + acts.map(function(a, i){ return '<button class="toast-act" data-i="' + i + '">' + (a.icon ? '<i class="' + a.icon + '"></i> ' : '') + esc(t(a.label)) + '</button>'; }).join('') + '</div>' : '') +
      '<span class="toast-bar" style="animation-duration:' + ms + 'ms"></span>';
    el.querySelector('.toast-msg').textContent = text;
    box.appendChild(el);
    var left = ms, start = Date.now(), timer = 0, gone = false;
    function go(){ start = Date.now(); timer = setTimeout(close, left); }
    function close(){ if (gone) return; gone = true; if (live[key] === api) delete live[key]; clearTimeout(timer); el.classList.add('out'); setTimeout(function(){ el.remove(); }, 300); }
    var count = 1, api = { close: close, bump: function(){
      if (gone) return;
      count++;
      var c = el.querySelector('.toast-count') || el.querySelector('.toast-msg').appendChild(document.createElement('b'));
      c.className = 'toast-count'; c.textContent = ' ×' + count;
      var bar = el.querySelector('.toast-bar'), nb = bar.cloneNode(); bar.replaceWith(nb); // chạy lại thanh thời gian
      clearTimeout(timer); left = ms; if (!el.classList.contains('hold')) go();
    } };
    if (!o.view && !o.undo && !acts.length) live[key] = api;
    // Rê chuột vào: dừng đếm (thanh cũng dừng) để kịp đọc / bấm nút
    el.addEventListener('mouseenter', function(){ clearTimeout(timer); left -= Date.now() - start; el.classList.add('hold'); });
    el.addEventListener('mouseleave', function(){ if (!gone) { el.classList.remove('hold'); go(); } });
    el.addEventListener('click', function(e){
      if (e.target.closest('.toast-x')) return close();
      var b = e.target.closest('.toast-act');
      if (!b) return;
      close();
      try { acts[+b.dataset.i].run(); } catch (err) { console.error(err); }
    });
    go();
    return { close: close };
  };

  /** <summary>Nhật ký thông báo của phiên này (mới nhất trước): [{ at, type, text, view }].</summary> */
  S.ui.log = {
    all: function(){ return log.slice(); },
    clear: function(){ log.length = 0; logSeen = 0; logHooks.forEach(function(h){ h(); }); },
    unseen: function(){ return Math.max(0, log.length - logSeen); },
    seen: function(){ logSeen = log.length; logHooks.forEach(function(h){ h(); }); },
    on: function(fn){ logHooks.push(fn); }
  };

  /** <summary>Bảng nhật ký thông báo (bấm chuông ở thanh trạng thái), mở/đóng.</summary> */
  S.ui.toggleLog = function(anchor){
    var old = document.getElementById('toastLog');
    if (old) { old.remove(); return; }
    var p = document.createElement('div');
    p.id = 'toastLog'; p.className = 'toast-log'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', t('Notifications'));
    function fmt(d){ return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2) + ':' + ('0' + d.getSeconds()).slice(-2); }
    function draw(){
      var items = log;
      p.innerHTML = '<div class="tl-head"><b><i class="fa-regular fa-bell"></i> ' + esc(t('Notifications')) + '</b>' +
        '<button class="tl-btn" data-tl="clear"' + (items.length ? '' : ' disabled') + '><i class="fa-solid fa-broom"></i> ' + esc(t('Clear all')) + '</button>' +
        '<button class="tl-btn" data-tl="close" title="' + esc(t('Close')) + '" aria-label="' + esc(t('Close')) + '"><i class="fa-solid fa-xmark"></i></button></div>' +
        '<div class="tl-list">' + (items.length ? items.map(function(x, i){
          return '<div class="tl-item ' + x.type + '"><span class="tl-time">' + fmt(x.at) + '</span><span class="tl-text">' + esc(x.text) + '</span>' +
            (x.view ? '<button class="tl-btn" data-view="' + i + '"><i class="fa-regular fa-eye"></i> ' + esc(t('See')) + '</button>' : '') + '</div>';
        }).join('') : '<p class="tl-empty">' + esc(t('No notifications in this session yet.')) + '</p>') + '</div>';
    }
    draw();
    S.ui.log.seen();
    p.addEventListener('click', function(e){
      var b = e.target.closest('[data-tl],[data-view]');
      if (!b) return;
      if (b.dataset.tl === 'close') return p.remove();
      if (b.dataset.tl === 'clear') { S.ui.log.clear(); draw(); return; }
      var x = log[+b.dataset.view];
      p.remove();
      if (x && x.view) try { x.view(); } catch (err) { console.error(err); }
    });
    document.body.appendChild(p);
    // Bấm ra ngoài / Esc: đóng
    setTimeout(function(){
      function off(e){ if (!document.body.contains(p)) return cleanup(); if (e.type === 'keydown' ? e.key === 'Escape' : !p.contains(e.target) && !(anchor && anchor.contains(e.target))) { p.remove(); cleanup(); } }
      function cleanup(){ document.removeEventListener('mousedown', off, true); document.removeEventListener('keydown', off, true); }
      document.addEventListener('mousedown', off, true); document.addEventListener('keydown', off, true);
    }, 0);
  };
  //#endregion

  //#region [Dialog]
  var wrap = document.getElementById('dlgWrap'), dlg = document.getElementById('dlg'), closeDlg = null;

  /**
   * <summary>
   * Mở hộp thoại. Trả Promise: giá trị của onOk (khi nhấn nút chính hoặc Enter) hoặc null (Hủy, Esc, bấm ra ngoài).
   * </summary>
   * <param name="o">{ title, html, ok: nhãn nút chính (bỏ trống = chỉ có nút Close), cancel,
   *   extra: { x, label } nút phụ bên trái (Promise trả về x khi nhấn), wide: hộp rộng hơn,
   *   onOk(dlg): trả giá trị hoặc false để giữ hộp thoại mở, onOpen(dlg) }</param>
   */
  S.ui.dialog = function(o){
    if (closeDlg) closeDlg(null, true);
    return new Promise(function(res){
      var prev = document.activeElement;
      dlg.classList.toggle('wide', !!o.wide);
      dlg.classList.toggle('bare', !!o.bare);
      dlg.classList.toggle('framed', !o.bare);
      // Tiêu đề + nút X và hàng nút dưới luôn đứng yên, chỉ phần giữa cuộn (danh sách dài như Phím tắt)
      dlg.innerHTML = o.bare ? (o.html || '') : '<div class="dlg-head"><h3>' + esc(t(o.title)) + '</h3>' +
          '<button class="dlg-x" data-x="cancel" title="' + esc(t('Close (Esc)')) + '" aria-label="' + esc(t('Close')) + '"><i class="fa-solid fa-xmark"></i></button></div>' +
        '<div class="dlg-body">' + (o.html || '') + '</div>' +
        '<div class="dlg-acts">' +
          (o.extra ? '<button class="btn" data-x="' + esc(o.extra.x) + '">' + esc(t(o.extra.label)) + '</button>' : '') +
          (o.ok ? '<button class="btn" data-x="cancel">' + esc(t(o.cancel || 'Cancel')) + '</button><button class="btn btn-primary" data-x="ok">' + esc(t(o.ok)) + '</button>'
                : '<button class="btn btn-primary" data-x="cancel">' + esc(t('Close')) + '</button>') +
        '</div>';
      wrap.hidden = false;

      // force = đóng do hộp khác mở đè lên: không hỏi canClose
      closeDlg = function(v, force){
        if (!force && v === null && o.canClose && o.canClose() === false) return;
        closeDlg = null; wrap.hidden = true; dlg.innerHTML = ''; dlg.classList.remove('bare', 'framed');
        if (o.onClose) o.onClose();
        if (prev && prev.focus) prev.focus();
        res(v);
      };
      function ok(){
        var v = o.onOk ? o.onOk(dlg) : true;
        if (v !== false && closeDlg) closeDlg(v);
      }
      dlg.onclick = function(e){
        var b = e.target.closest('[data-x]');
        if (!b) return;
        if (b.dataset.x === 'ok') ok();
        else closeDlg(b.dataset.x === 'cancel' ? null : b.dataset.x);
      };
      dlg.onkeydown = function(e){
        if (e.key === 'Enter' && o.ok && e.target.tagName === 'INPUT') { e.preventDefault(); ok(); }
      };
      if (o.onOpen) o.onOpen(dlg);
      var first = o.bare ? null : dlg.querySelector('input:not([type=radio]),select') || dlg.querySelector('[data-x=ok]') || dlg.querySelector('.dlg-acts [data-x]');
      if (first) { first.focus(); if (first.select) first.select(); }
    });
  };

  /** <summary>Đóng hộp thoại đang mở (như bấm Close; hộp có canClose vẫn được hỏi).</summary> */
  S.ui.closeDialog = function(){ if (closeDlg) closeDlg(null); };

  /** <summary>Hộp thoại xác nhận. Trả Promise&lt;boolean&gt;.</summary> */
  S.ui.confirm = function(title, text, ok){
    return S.ui.dialog({ title: title, html: '<p>' + esc(t(text)) + '</p>', ok: ok || 'OK' }).then(function(v){ return !!v; });
  };

  /**
   * <summary>Hộp thoại nhập một dòng. Trả Promise&lt;string|null&gt;.</summary>
   * <param name="validate">Hàm kiểm tra, trả chuỗi lỗi hoặc rỗng.</param>
   */
  S.ui.prompt = function(title, label, value, validate){
    return S.ui.dialog({
      title: title, ok: 'OK',
      html: '<label class="field-lab" for="dlgIn">' + esc(t(label)) + '</label><div class="field"><input id="dlgIn" spellcheck="false" value="' + esc(value || '') + '"></div><p class="field-err" id="dlgErr" hidden></p>',
      onOk: function(d){
        var v = d.querySelector('#dlgIn').value.trim(), err = validate ? validate(v) : (v ? '' : t('Please enter a value.'));
        var e = d.querySelector('#dlgErr');
        if (err) { e.textContent = t(err); e.hidden = false; return false; }
        return v;
      }
    });
  };

  wrap.addEventListener('mousedown', function(e){ if (e.target === wrap && closeDlg) closeDlg(null); });
  //#endregion

  //#region [Menu]
  var menu = document.getElementById('menu'), onMenuClose = null;

  /**
   * <summary>Mở menu nổi tại tọa độ (x, y). Tự đẩy vào trong màn hình.</summary>
   * <param name="items">[{ label, icon, kbd, danger, run }] hoặc '-' cho đường kẻ.</param>
   * <param name="onClose">Gọi khi menu đóng (tùy chọn).</param>
   */
  S.ui.menu = function(x, y, items, onClose){
    S.ui.closeMenu();
    menu.innerHTML = items.map(function(it, i){
      if (it === '-') return '<hr>';
      return '<button role="menuitem" data-i="' + i + '"' + (it.danger ? ' class="danger"' : '') + '>' + (/^data:image\//.test(it.icon || '') ? '<img class="mi-img" src="' + esc(it.icon) + '" alt="">' : '<i class="' + (it.icon || '') + '"></i>') + '<span>' + esc(t(it.label)) + '</span>' + (it.kbd ? '<kbd>' + esc(it.kbd) + '</kbd>' : '') + '</button>';
    }).join('');
    menu.hidden = false;
    var r = menu.getBoundingClientRect();
    menu.style.left = Math.max(4, Math.min(x, innerWidth - r.width - 4)) + 'px';
    menu.style.top = Math.max(4, Math.min(y, innerHeight - r.height - 4)) + 'px';
    onMenuClose = onClose || null;
    menu.onclick = function(e){
      var b = e.target.closest('[data-i]');
      if (!b) return;
      var it = items[+b.dataset.i];
      S.ui.closeMenu();
      if (it.run) it.run();
    };
    var f = menu.querySelector('button');
    if (f) f.focus({ preventScroll: true });
  };

  /** <summary>Đóng menu nổi nếu đang mở.</summary> */
  S.ui.closeMenu = function(){
    if (menu.hidden) return;
    menu.hidden = true;
    var cb = onMenuClose; onMenuClose = null;
    if (cb) cb();
  };
  // Đổi ngôn ngữ giao diện: menu đang mở mang nhãn cũ nên đóng lại
  S.i18n.on(function(){ S.ui.closeMenu(); });

  /** <summary>Mũi tên lên/xuống di chuyển trong menu, Esc đóng.</summary> */
  menu.addEventListener('keydown', function(e){
    var bs = [].slice.call(menu.querySelectorAll('button')), i = bs.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); bs[(i + 1) % bs.length].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); bs[(i - 1 + bs.length) % bs.length].focus(); }
  });
  document.addEventListener('mousedown', function(e){ if (!menu.contains(e.target)) S.ui.closeMenu(); });
  document.addEventListener('keydown', function(e){
    if (e.key !== 'Escape') return;
    if (!menu.hidden) S.ui.closeMenu();
    else if (closeDlg) closeDlg(null);
  });
  addEventListener('blur', S.ui.closeMenu);
  addEventListener('resize', S.ui.closeMenu);
  //#endregion
})(window.Studio = window.Studio || {});
