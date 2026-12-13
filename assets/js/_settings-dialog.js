/**
 * <summary>
 * [Settings dialog] Khung chung cho các hộp cài đặt (Editor settings, Themes):
 * - Đầu hộp: tiêu đề bên trái, ô tìm ở giữa (tìm qua mọi tab), nút X bên phải.
 * - Tab dọc bên trái, nội dung bên phải.
 * - Bản nháp (S.prefs.begin): đổi gì cũng xem trước ngay nhưng chưa lưu. Có thay đổi thì hiện thanh
 *   "Don't forget to save your changes!" với Reset / Save changes (kiểu Discord). Đóng khi chưa lưu: thanh rung và đỏ lên.
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';
  var esc = S.ui.esc, t = S.i18n.t;

  var SAVE_MSG = 'Don’t forget to save your changes!', WARN_MSG = 'Careful, you have unsaved changes!';

  //#region [Search]
  // Một "mục" cài đặt: hiện/ẩn theo ô tìm. Tiêu đề nhóm (.fs-h) khớp thì hiện cả nhóm.
  var ITEMS = '.fs-toggle, .th-card, .sx-row, .dg-rule';

  /** <summary>Bỏ dấu tiếng Việt + chữ thường, để tìm "mau" ra "màu".</summary> */
  function norm(s){ return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd'); }
  /** <summary>Mọi từ trong câu tìm đều có trong chữ của phần tử (cả title, data-find).</summary> */
  function hit(el, words){
    var t = norm(el.textContent + ' ' + (el.getAttribute('title') || '') + ' ' + (el.dataset.find || '') + ' ' +
      [].map.call(el.querySelectorAll('[title]'), function(x){ return x.getAttribute('title'); }).join(' '));
    return words.every(function(w){ return t.indexOf(w) >= 0; });
  }
  /** <summary>Hiện cả khối (tiêu đề nhóm hoặc tên tab khớp).</summary> */
  function showAll(el){ el.classList.remove('sd-hide'); el.querySelectorAll('.sd-hide').forEach(function(x){ x.classList.remove('sd-hide'); }); }

  /**
   * <summary>Lọc các con của box: mục khớp thì hiện, khối không chứa mục nào khớp thì ẩn. Trả số mục còn hiện.</summary>
   */
  function filterBox(box, words){
    var n = 0, head = null, headHit = false, headN = 0;
    function closeHead(){ if (head) head.classList.toggle('sd-hide', !headN); }
    [].forEach.call(box.children, function(ch){
      if (ch.matches('.fs-h')) { closeHead(); head = ch; headHit = hit(ch, words); headN = 0; return; }
      var c = 0;
      if (headHit) { showAll(ch); c = ch.matches(ITEMS) ? 1 : Math.max(1, ch.querySelectorAll(ITEMS).length); }
      else if (ch.matches(ITEMS)) c = hit(ch, words) ? 1 : 0;
      else if (ch.querySelector(ITEMS)) c = filterBox(ch, words);
      ch.classList.toggle('sd-hide', !c);
      n += c; headN += c;
    });
    closeHead();
    return n;
  }
  //#endregion

  /**
   * <summary>Mở một hộp cài đặt.</summary>
   * <param name="o">{ title, tabs: [{ id, name, icon }], tab: tab mở sẵn, render(tabId) → HTML của tab,
   *   onShow(tabId): khi đổi tab, onOpen(dlg, api): gắn sự kiện; api = { pane, draw(), show(id), tab() } }</param>
   */
  function open(o){
    var tab = o.tab, q = '', pane = null, bar = null, timer = 0, dlgEl = null;
    S.prefs.begin();

    // Mọi sự kiện gắn vào .sd-root (mất theo hộp), không gắn vào #dlg dùng chung: tránh sự kiện của hộp cũ chạy ở hộp sau
    var html = '<div class="sd-root"><div class="sd-head"><h3>' + esc(t(o.title)) + '</h3>' +
        '<div class="field sd-find"><i class="fa-solid fa-magnifying-glass"></i><input id="sdFind" type="search" spellcheck="false" autocomplete="off" placeholder="' + esc(t('Search settings')) + '" aria-label="' + esc(t('Search settings')) + '"></div>' +
        '<button class="sd-x" data-sd-close title="' + esc(t('Close (Esc)')) + '" aria-label="' + esc(t('Close')) + '"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div class="side-dlg"><div class="th-tabs side-tabs" role="tablist" aria-orientation="vertical">' + o.tabs.map(function(tb){
          return '<button role="tab" data-sdtab="' + tb.id + '"><i class="' + tb.icon + '"></i> <span>' + esc(t(tb.name)) + '</span><em class="sd-n" hidden></em></button>';
        }).join('') + '</div><div class="fs-pane sd-pane" role="tabpanel"></div></div>' +
      '<div class="sd-bar" role="status" aria-live="polite"><span>' + esc(t(SAVE_MSG)) + '</span>' +
        '<button class="btn sd-reset" data-sd-reset>' + esc(t('Reset')) + '</button><button class="btn btn-primary sd-save" data-sd-save>' + esc(t('Save changes')) + '</button></div></div>';

    /** <summary>Vẽ một tab, hoặc (đang tìm) mọi tab xếp nối nhau rồi lọc.</summary> */
    function render(){
      if (!q) { pane.classList.remove('searching'); pane.innerHTML = o.render(tab); marks(); return; }
      pane.classList.add('searching');
      pane.innerHTML = o.tabs.map(function(tb){
        return '<section class="sd-sec" data-sd-sec="' + tb.id + '"><h3 class="sd-sec-h"><i class="' + tb.icon + '"></i> ' + esc(t(tb.name)) + '</h3>' + o.render(tb.id) + '</section>';
      }).join('') + '<p class="sd-none" hidden>' + t('No settings match “{0}”.', '<b></b>') + '</p>';
      var words = norm(q).split(/\s+/).filter(Boolean), total = 0;
      pane.querySelectorAll('.sd-sec').forEach(function(sec){
        var tb = o.tabs.filter(function(x){ return x.id === sec.dataset.sdSec; })[0], n;
        n = filterBox(sec, words);
        // Không mục nào khớp nhưng tên tab khớp (vd. "syntax"): hiện cả tab
        if (!n && words.every(function(w){ return norm(tb.name + ' ' + t(tb.name)).indexOf(w) >= 0; })) { showAll(sec); n = Math.max(1, sec.querySelectorAll(ITEMS).length); }
        sec.querySelector('.sd-sec-h').classList.remove('sd-hide');
        sec.classList.toggle('sd-hide', !n);
        total += n;
        var b = dlgEl.querySelector('[data-sdtab="' + tb.id + '"] .sd-n');
        b.hidden = false; b.textContent = n; b.parentNode.classList.toggle('sd-empty', !n);
      });
      var none = pane.querySelector('.sd-none');
      none.hidden = !!total; none.querySelector('b').textContent = q;
      marks();
    }
    /** <summary>Tô tab đang mở (khi tìm: không tab nào "đang mở", tab hiện số mục khớp).</summary> */
    function marks(){
      dlgEl.querySelectorAll('[data-sdtab]').forEach(function(b){
        var on = !q && b.dataset.sdtab === tab;
        b.classList.toggle('on', on); b.setAttribute('aria-selected', on);
        if (!q) { b.querySelector('.sd-n').hidden = true; b.classList.remove('sd-empty'); }
      });
    }
    function draw(){ var y = pane.scrollTop; render(); pane.scrollTop = y; check(); }
    function show(id){
      tab = id; if (o.onShow) o.onShow(id);
      if (q) { q = ''; dlgEl.querySelector('#sdFind').value = ''; }
      render(); pane.scrollTop = 0;
    }

    /** <summary>Hiện/ẩn thanh lưu theo bản nháp.</summary> */
    function check(){
      var d = S.prefs.dirty();
      dlgEl.classList.toggle('sd-dirty', d);
      if (!d) bar.classList.remove('sd-warn');
    }
    /** <summary>Đóng khi chưa lưu: thanh rung và đỏ lên, hộp vẫn mở.</summary> */
    function nudge(){
      bar.classList.remove('sd-shake', 'sd-warn'); void bar.offsetWidth;
      bar.classList.add('sd-shake', 'sd-warn');
      bar.querySelector('span').textContent = t(WARN_MSG);
    }

    /** <summary>Đổi ngôn ngữ giao diện khi hộp đang mở (chọn ngay trong Settings): dịch lại khung rồi vẽ lại tab.</summary> */
    function relabel(){
      dlgEl.querySelector('.sd-head h3').textContent = t(o.title);
      var find = dlgEl.querySelector('#sdFind');
      find.placeholder = t('Search settings'); find.setAttribute('aria-label', t('Search settings'));
      var x = dlgEl.querySelector('.sd-x'); x.title = t('Close (Esc)'); x.setAttribute('aria-label', t('Close'));
      o.tabs.forEach(function(tb){ dlgEl.querySelector('[data-sdtab="' + tb.id + '"] span').textContent = t(tb.name); });
      var msg = bar.querySelector('span');
      msg.textContent = t(bar.classList.contains('sd-warn') ? WARN_MSG : SAVE_MSG);
      bar.querySelector('.sd-reset').textContent = t('Reset');
      bar.querySelector('.sd-save').textContent = t('Save changes');
      draw();
    }

    S.ui.dialog({
      title: o.title, wide: true, bare: true, html: html,
      canClose: function(){
        if (S.prefs.dirty()) { nudge(); return false; }
        return true;
      },
      onClose: function(){
        clearInterval(timer);
        S.i18n.off(relabel);
        S.prefs.revert(false); // còn nháp chưa lưu (bị hộp khác đè): bỏ, không lưu gì
      },
      onOpen: function(dlg){
        var d = dlg.querySelector('.sd-root');
        dlgEl = d; pane = d.querySelector('.sd-pane'); bar = d.querySelector('.sd-bar');
        var api = { pane: pane, draw: draw, show: show, tab: function(){ return tab; }, check: check };
        render();
        var find = d.querySelector('#sdFind');
        setTimeout(function(){ find.focus({ preventScroll: true }); pane.scrollTop = 0; }, 0);
        find.addEventListener('input', function(){ q = find.value.trim(); pane.scrollTop = 0; render(); });
        find.addEventListener('keydown', function(e){
          if (e.key === 'Escape' && find.value) { e.preventDefault(); e.stopPropagation(); find.value = ''; q = ''; render(); }
        });
        d.addEventListener('click', function(e){
          var tb = e.target.closest('[data-sdtab]');
          if (tb) {
            // Đang tìm: nhảy tới phần của tab đó trong kết quả
            var sec = q && pane.querySelector('[data-sd-sec="' + tb.dataset.sdtab + '"]:not(.sd-hide)');
            if (sec) pane.scrollTo({ top: sec.offsetTop - pane.offsetTop, behavior: 'smooth' });
            else show(tb.dataset.sdtab);
            return;
          }
          if (e.target.closest('[data-sd-close]')) { if (!S.prefs.dirty()) { S.ui.closeDialog(); } else nudge(); return; }
          if (e.target.closest('[data-sd-save]')) { S.prefs.commit(true); bar.querySelector('span').textContent = t(SAVE_MSG); draw(); S.ui.toast('Settings saved.', 'ok'); return; }
          if (e.target.closest('[data-sd-reset]')) { S.prefs.revert(true); bar.querySelector('span').textContent = t(SAVE_MSG); draw(); return; }
          setTimeout(check, 0);
        });
        d.addEventListener('change', function(){ setTimeout(check, 0); });
        d.addEventListener('input', function(){ setTimeout(check, 0); });
        // Thay đổi đến muộn (nhập file, đổi theme chờ CSS nạp): kiểm tra định kỳ, rất nhẹ
        timer = setInterval(check, 400);
        S.i18n.on(relabel);
        if (o.onOpen) o.onOpen(d, api);
      }
    });
  }

  S.ui.settingsDialog = open;
})(window.Studio = window.Studio || {});
