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
    if (ext === 'lua') return { ic: 'fa-solid fa-moon', cls: 'lua' };
    if (ext === 'json' || ext === 'mwproj') return { ic: 'fa-solid fa-code', cls: 'json' };
    return { ic: 'fa-regular fa-file-lines', cls: 'txt' };
  }

  S.ui = { esc: esc, fileIcon: fileIcon };
  // Nhãn truyền vào toast / dialog / menu là chuỗi gốc tiếng Anh: tự dịch theo ngôn ngữ giao diện (_i18n.js).
  // Chuỗi đã dịch sẵn (có tham số) đi qua t() lần nữa vẫn giữ nguyên.
  var t = S.i18n.t;
  //#endregion

  //#region [Toast]
  /**
   * <summary>Hiện thông báo ngắn ở góc dưới phải, tự ẩn sau 3,2 giây.</summary>
   * <param name="msg">Nội dung.</param>
   * <param name="type">'' | 'ok' | 'err'.</param>
   */
  S.ui.toast = function(msg, type){
    var box = document.getElementById('toasts'), t = document.createElement('div');
    t.className = 'toast ' + (type || '');
    t.textContent = S.i18n.t(msg);
    box.appendChild(t);
    setTimeout(function(){ t.classList.add('out'); setTimeout(function(){ t.remove(); }, 300); }, 3200);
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
      dlg.innerHTML = o.bare ? (o.html || '') : '<h3>' + esc(t(o.title)) + '</h3>' + (o.html || '') +
        '<div class="dlg-acts">' +
          (o.extra ? '<button class="btn" data-x="' + esc(o.extra.x) + '">' + esc(t(o.extra.label)) + '</button>' : '') +
          (o.ok ? '<button class="btn" data-x="cancel">' + esc(t(o.cancel || 'Cancel')) + '</button><button class="btn btn-primary" data-x="ok">' + esc(t(o.ok)) + '</button>'
                : '<button class="btn btn-primary" data-x="cancel">' + esc(t('Close')) + '</button>') +
        '</div>';
      wrap.hidden = false;

      // force = đóng do hộp khác mở đè lên: không hỏi canClose
      closeDlg = function(v, force){
        if (!force && v === null && o.canClose && o.canClose() === false) return;
        closeDlg = null; wrap.hidden = true; dlg.innerHTML = ''; dlg.classList.remove('bare');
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
      var first = o.bare ? null : dlg.querySelector('input:not([type=radio]),select') || dlg.querySelector('[data-x=ok]') || dlg.querySelector('[data-x]');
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
      return '<button role="menuitem" data-i="' + i + '"' + (it.danger ? ' class="danger"' : '') + '><i class="' + (it.icon || '') + '"></i><span>' + esc(t(it.label)) + '</span>' + (it.kbd ? '<kbd>' + esc(it.kbd) + '</kbd>' : '') + '</button>';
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
