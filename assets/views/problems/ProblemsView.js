/**
 * <summary>
 * [Problems] Panel "Problems" dưới vùng editor (Ctrl+Shift+M) và nút đếm lỗi trên thanh trạng thái:
 * - Liệt kê lỗi / cảnh báo / thông tin / gợi ý của mọi script đang bật trong dự án (DiagnosticService.js), nhóm theo tệp,
 *   tệp ghi kèm phạm vi Mini World (Creative Tools, UI › tên UI). Bấm một dòng để mở tệp đúng vị trí.
 * - Lọc theo chữ (thông điệp, tên tệp, mã luật), bật/tắt từng mức độ, chỉ tệp đang mở; thu gọn từng tệp.
 * - Kéo mép trên để đổi chiều cao; trạng thái mở và chiều cao được nhớ.
 * Chữ giao diện và thông điệp theo ngôn ngữ giao diện (English / Tiếng Việt, I18nService.js).
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';
  var esc = S.ui.esc, t = S.i18n.t, tn = S.i18n.tn, D = S.diagnostics, E = S.editors;
  var $ = function(id){ return document.getElementById(id); };
  var panel = $('problems'), list = $('pbList'), filterEl = $('pbFilter'), stBtn = $('stProblems');
  var ICON = { error: 'fa-solid fa-circle-xmark', warning: 'fa-solid fa-triangle-exclamation', info: 'fa-solid fa-circle-info', hint: 'fa-regular fa-lightbulb' };
  var show = S.prefs.get('pbShow', { error: true, warning: true, info: true, hint: false });
  var onlyActive = false, folded = {}, data = {};

  //#region [Render]
  function matches(d, q){ return !q || (d.msg + ' ' + d.path + ' ' + d.rule).toLowerCase().indexOf(q) >= 0; }

  /** <summary>Vẽ lại danh sách theo kết quả mới nhất và bộ lọc.</summary> */
  function render(){
    status();
    if (panel.hidden) return;
    var q = filterEl.value.trim().toLowerCase(), cur = E.active(), html = '', total = 0;
    var paths = Object.keys(data).filter(function(p){ return !onlyActive || p === cur; });
    // Tệp đang mở lên đầu, rồi theo đường dẫn
    paths.sort(function(a, b){ return (b === cur) - (a === cur) || a.localeCompare(b, undefined, { numeric: true }); });
    paths.forEach(function(p){
      var items = data[p].filter(function(d){ return show[d.sev] && matches(d, q); });
      if (!items.length) return;
      total += items.length;
      var sc = S.scopes.scopeOf(p), n = { error: 0, warning: 0 };
      items.forEach(function(d){ if (d.sev in n) n[d.sev]++; });
      html += '<div class="pb-file' + (folded[p] ? ' folded' : '') + '" data-p="' + esc(p) + '" role="treeitem" aria-expanded="' + !folded[p] + '">' +
        '<i class="fa-solid fa-chevron-down pb-chev"></i><i class="' + S.ui.fileIcon(p).ic + ' pb-fic"></i>' +
        '<b>' + esc(p.split('/').pop()) + '</b><small>' + esc(sc.kind === 'other' ? p : sc.label + ' · ' + p) + '</small>' +
        '<span class="pb-badge">' + items.length + '</span></div>';
      if (folded[p]) return;
      items.forEach(function(d){
        html += '<button class="pb-item pb-' + d.sev + '" data-p="' + esc(p) + '" data-l="' + d.line + '" data-c="' + d.col + '" title="' + esc(d.msg) + '">' +
          '<i class="' + ICON[d.sev] + '"></i><span class="pb-msg">' + esc(d.msg) + '</span>' +
          '<code>' + d.rule + '</code><span class="pb-pos">[' + esc(t('Ln {0}, Col {1}', d.line, d.col)) + ']</span></button>';
      });
    });
    var ws = S.scopes.workspace(), all = 0;
    Object.keys(data).forEach(function(p){ all += data[p].length; });
    // Có vấn đề nhưng bộ lọc ẩn hết: nói rõ số bị ẩn, không báo "không có vấn đề"
    if (!html && ws && all) html = '<p class="pb-empty pb-hidden"><i class="fa-solid fa-filter"></i> ' + esc(tn(all, '{0} problem is hidden by the current filters.', '{0} problems are hidden by the current filters.')) +
      '<button class="btn btn-sm pb-showall" data-pb="showall">' + esc(t('Show all')) + '</button></p>';
    list.innerHTML = html || '<p class="pb-empty"><i class="fa-solid fa-circle-check"></i> ' +
      esc(t(!ws ? 'Open a project to see its problems.' : 'No problems have been detected in the project.')) + '</p>';
    $('pbCount').textContent = total ? total : '';
    panel.querySelectorAll('[data-sev]').forEach(function(b){ b.classList.toggle('on', !!show[b.dataset.sev]); });
    panel.querySelector('[data-pb=active]').classList.toggle('on', onlyActive);
  }

  /** <summary>Nút đếm lỗi / cảnh báo trên thanh trạng thái.</summary> */
  function status(){
    var ws = S.scopes.workspace(), n = D.counts();
    stBtn.hidden = !ws;
    stBtn.innerHTML = '<i class="fa-solid fa-circle-xmark"></i> ' + n.error + ' <i class="fa-solid fa-triangle-exclamation"></i> ' + n.warning +
      (n.info ? ' <i class="fa-solid fa-circle-info"></i> ' + n.info : '');
    stBtn.classList.toggle('has-err', n.error > 0);
    stBtn.title = (n.info ? t('{0} error(s), {1} warning(s), {2} info in the project.', n.error, n.warning, n.info) : t('{0} error(s), {1} warning(s) in the project.', n.error, n.warning)) + ' ' + t('Click to toggle Problems (Ctrl+Shift+M).');
  }
  //#endregion

  //#region [Open/close]
  function setOpen(on){
    panel.hidden = !on;
    document.querySelector('.workspace').classList.toggle('pb-open', on);
    S.prefs.set('pbOpen', on);
    if (on) { D.run(); render(); }
  }
  function toggle(){ setOpen(panel.hidden); if (!panel.hidden) filterEl.focus(); }
  //#endregion

  //#region [Events]
  D.on(function(r){ data = r; render(); });
  S.i18n.on(render);

  stBtn.addEventListener('click', toggle);
  filterEl.addEventListener('input', render);
  list.addEventListener('click', function(e){
    if (e.target.closest('[data-pb=showall]')) { show = { error: true, warning: true, info: true, hint: true }; S.prefs.set('pbShow', show); filterEl.value = ''; onlyActive = false; render(); return; }
    var f = e.target.closest('.pb-file'), it = e.target.closest('.pb-item');
    if (f) { var p = f.dataset.p; folded[p] ? delete folded[p] : (folded[p] = 1); render(); return; }
    if (it) E.open(it.dataset.p, { line: +it.dataset.l, col: +it.dataset.c });
  });
  // Mũi tên lên/xuống giữa các dòng, Enter để mở
  list.addEventListener('keydown', function(e){
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    var items = Array.prototype.slice.call(list.querySelectorAll('.pb-item')), i = items.indexOf(document.activeElement);
    var n = items[Math.max(0, Math.min(items.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
    if (n) { e.preventDefault(); n.focus(); }
  });
  panel.querySelector('.pb-head').addEventListener('click', function(e){
    var b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.sev) { show[b.dataset.sev] = !show[b.dataset.sev]; S.prefs.set('pbShow', show); render(); }
    else if (b.dataset.pb === 'active') { onlyActive = !onlyActive; render(); }
    else if (b.dataset.pb === 'collapse') { var all = Object.keys(data); var any = all.some(function(p){ return !folded[p]; }); folded = {}; if (any) all.forEach(function(p){ folded[p] = 1; }); render(); }
    else if (b.dataset.pb === 'settings') S.settings.open('problems');
    else if (b.dataset.pb === 'close') setOpen(false);
  });

  // Kéo mép trên để đổi chiều cao
  (function(){
    var rz = $('pbResizer'), h = S.prefs.get('pbHeight', 0);
    if (h) panel.style.setProperty('--pb-h', h + 'px');
    rz.addEventListener('pointerdown', function(e){
      e.preventDefault(); rz.setPointerCapture(e.pointerId); rz.classList.add('drag');
      var y0 = e.clientY, h0 = panel.offsetHeight, max = panel.parentNode.offsetHeight - 120;
      rz.onpointermove = function(ev){ panel.style.setProperty('--pb-h', Math.max(90, Math.min(max, h0 - (ev.clientY - y0))) + 'px'); };
      rz.onpointerup = function(){ rz.onpointermove = rz.onpointerup = null; rz.classList.remove('drag'); S.prefs.set('pbHeight', panel.offsetHeight); };
    });
  })();
  //#endregion

  if (S.prefs.get('pbOpen', false)) setOpen(true);
  status();

  S.problems = { toggle: toggle, open: function(){ setOpen(true); }, close: function(){ setOpen(false); }, render: render };
})(window.Studio = window.Studio || {});
