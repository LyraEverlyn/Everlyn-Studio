/**
 * <summary>
 * [Recent] Danh sách dự án gần đây trên màn hình Get started:
 * mỗi mục là một thẻ (tên, nhãn loại/nơi lưu/số script, ngày giờ, nút Open), xếp lưới 2 cột,
 * chia nhóm theo thời gian (Pinned, Today, Yesterday, This week, This month, Older), thu gọn nhóm,
 * lọc theo loại (All, Projects, Folders, Scripts), tìm kiếm (Alt+S), điều hướng bằng phím, ghim, xóa và menu chuột phải.
 * Thẻ "Resume" trên đầu: mở lại dự án lần trước bằng một cú bấm khi trình duyệt cần xin lại quyền (index.js gọi S.recent.resume).
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';
  var t = S.i18n.t, tn = S.i18n.tn, esc = S.ui.esc;
  var box = document.getElementById('recentList'), search = document.getElementById('recentSearch');
  var filtersEl = document.getElementById('recentFilters'), countEl = document.getElementById('recentCount');
  var list = [], shut = S.prefs.get('shutGroups', {}), filter = S.prefs.get('recentFilter', 'all');
  var FILTERS = [['all', 'All'], ['project', 'Projects'], ['folder', 'Folders'], ['file', 'Scripts']];
  var KIND_LAB = { project: 'Project', folder: 'Folder', file: 'Lua file' };
  var DAY = 864e5;
  var KIND_IC = { project: 'fa-solid fa-cube', folder: 'fa-regular fa-folder', file: 'fa-solid fa-moon' };

  //#region [Group]
  /**
   * <summary>Tên nhóm thời gian của một mốc mở.</summary>
   * <param name="t">Thời điểm (ms).</param>
   */
  function groupOf(t){
    var today = new Date(); today.setHours(0, 0, 0, 0);
    var d = today.getTime() - t;
    if (d <= 0) return 'Today';
    if (d <= DAY) return 'Yesterday';
    if (d <= 6 * DAY) return 'This week';
    if (d <= 29 * DAY) return 'This month';
    return 'Older';
  }
  var ORDER = ['Pinned', 'Today', 'Yesterday', 'This week', 'This month', 'Older'];

  /** <summary>Ngày "12/11/2026" và giờ "3:46 PM" (hai dòng trên thẻ).</summary> */
  function loc(){ return S.i18n.lang() === 'vi' ? 'vi-VN' : 'en-US'; }
  function fmtDate(ms){ return new Date(ms).toLocaleDateString(loc()); }
  function fmtTime(ms){ return new Date(ms).toLocaleTimeString(loc(), { hour: 'numeric', minute: '2-digit' }); }

  /** <summary>Nơi lưu / ghi chú được lưu bằng tiếng Anh trong bản ghi ("This computer › ...", "Imported from ..."): dịch lúc hiện.</summary> */
  function disp(s){
    s = String(s || '');
    if (s.indexOf('This computer › ') === 0) return t('This computer') + ' › ' + s.slice(16);
    if (s.indexOf('Imported from ') === 0) return t('Imported from {0}', s.slice(14));
    return t(s);
  }

  /** <summary>Các nhãn (chip) của một mục: nơi lưu, số script, ghi chú.</summary> */
  function chips(p, q){
    var out = [], n = p.files ? Object.keys(p.files).filter(function(f){ return /\.lua$/i.test(f); }).length : -1;
    out.push('<span class="chip-s ' + p.kind + '">' + esc(t(KIND_LAB[p.kind])) + '</span>');
    out.push(p.handle ? '<span class="chip-s disk"><i class="fa-solid fa-hard-drive"></i> ' + esc(t('This computer')) + '</span>'
      : p.files ? '<span class="chip-s browser"><i class="fa-solid fa-triangle-exclamation"></i> ' + esc(t('In browser – move it to your computer')) + '</span>'
      : '<span class="chip-s browser"><i class="fa-solid fa-link-slash"></i> ' + esc(t('Not available')) + '</span>');
    if (n >= 0 && p.kind !== 'file') out.push('<span class="chip-s">' + esc(tn(n, '{0} script', '{0} scripts')) + '</span>');
    if (p.note) out.push('<span class="chip-s note">' + hl(disp(p.note), q) + '</span>');
    return out.join('');
  }

  /** <summary>Vẽ các nút lọc theo loại kèm số lượng.</summary> */
  function renderFilters(){
    filtersEl.innerHTML = FILTERS.map(function(f){
      var n = f[0] === 'all' ? list.length : list.filter(function(p){ return p.kind === f[0]; }).length;
      return '<button class="fchip' + (filter === f[0] ? ' on' : '') + '" role="radio" aria-checked="' + (filter === f[0]) + '" data-f="' + f[0] + '">' + esc(t(f[1])) + ' <b>' + n + '</b></button>';
    }).join('');
  }
  //#endregion

  //#region [Render]
  /** <summary>Tô đậm phần khớp từ khóa (đã escape).</summary> */
  function hl(text, q){
    var s = S.ui.esc(text);
    if (!q) return s;
    var i = text.toLowerCase().indexOf(q);
    if (i < 0) return s;
    return S.ui.esc(text.slice(0, i)) + '<mark>' + S.ui.esc(text.slice(i, i + q.length)) + '</mark>' + S.ui.esc(text.slice(i + q.length));
  }

  /** <summary>Vẽ lại danh sách theo từ khóa đang nhập.</summary> */
  function render(){
    var q = search.value.trim().toLowerCase();
    renderFilters();
    var shown = list.filter(function(p){
      return (filter === 'all' || p.kind === filter) && (!q || (p.name + ' ' + p.location + ' ' + disp(p.location) + ' ' + (p.note || '') + ' ' + disp(p.note)).toLowerCase().indexOf(q) >= 0);
    });
    countEl.textContent = tn(shown.length, '{0} item', '{0} items');

    if (!list.length) {
      box.innerHTML = '<div class="rc-empty"><i class="fa-solid fa-moon"></i><b>' + esc(t('No recent projects yet')) + '</b><span>' + esc(t('Create a new project or open a folder of Mini World scripts to get started.')) + '</span></div>';
      return;
    }
    if (!shown.length) {
      box.innerHTML = q ? '<div class="rc-empty"><b>' + esc(t('No results for “{0}”', search.value.trim())) + '</b><span>' + esc(t('Try another name or path.')) + '</span></div>'
                        : '<div class="rc-empty"><b>' + esc(t('Nothing here yet')) + '</b><span>' + esc(t('No recent items of this kind.')) + '</span></div>';
      return;
    }

    var groups = {};
    shown.forEach(function(p){ var g = p.pinned ? 'Pinned' : groupOf(p.openedAt); (groups[g] = groups[g] || []).push(p); });

    box.innerHTML = ORDER.filter(function(g){ return groups[g]; }).map(function(g){
      var isShut = !q && shut[g];
      return '<button class="rc-group' + (isShut ? ' shut' : '') + '" data-g="' + g + '" aria-expanded="' + !isShut + '"><i class="fa-solid fa-chevron-down"></i>' + esc(t(g)) + ' <em>' + groups[g].length + '</em></button>' +
        '<div class="rc-list" role="group">' + groups[g].map(function(p){
          return '<div class="rc-item" role="treeitem" tabindex="-1" data-id="' + S.ui.esc(p.id) + '" title="' + esc(disp(p.location)) + '">' +
            '<i class="rc-ic ' + p.kind + ' ' + KIND_IC[p.kind] + '"></i>' +
            '<span class="rc-main"><span class="rc-name">' + hl(p.name, q) + '</span><span class="rc-path">' + hl(disp(p.location), q) + '</span><span class="rc-chips">' + chips(p, q) + '</span></span>' +
            '<span class="rc-date">' + fmtDate(p.openedAt) + '<small>' + fmtTime(p.openedAt) + '</small></span>' +
            '<span class="rc-open" aria-hidden="true">' + esc(t('Open')) + ' <i class="fa-solid fa-chevron-right"></i></span>' +
            '<span class="rc-tools">' +
              '<button class="icon-btn rc-pin' + (p.pinned ? ' on' : '') + '" data-do="pin" title="' + esc(t(p.pinned ? 'Unpin' : 'Pin to top')) + '"><i class="fa-solid fa-thumbtack"></i></button>' +
              '<button class="icon-btn" data-do="remove" title="' + esc(t('Remove from list')) + '"><i class="fa-solid fa-xmark"></i></button>' +
            '</span>' +
          '</div>';
        }).join('') + '</div>';
    }).join('');
  }

  /** <summary>Tải lại danh sách từ kho rồi vẽ.</summary> */
  function refresh(){
    return S.store.all().then(function(l){ list = l; render(); notices(); });
  }

  /**
   * <summary>Thông báo trên đầu Get started: trình duyệt không ghi được ra máy (kèm cách bật),
   * và dự án cũ còn lưu trong trình duyệt (kèm nút chuyển ra máy).</summary>
   */
  function notices(){
    var el = document.getElementById('stNotices'), html = '';
    if (!S.disk.supported) {
      var i = S.disk.blockedInfo();
      html += '<div class="st-notice err"><i class="fa-solid fa-hard-drive"></i><div><b>' + esc(t('{0} can’t save to your computer.', i.browser)) + '</b> ' +
        esc(t('Everlyn Studio keeps code only in files on your computer, never inside the browser, so creating and opening projects is turned off here.')) + ' ' + esc(i.cause) +
        '<ol>' + i.steps.map(function(s){ return '<li>' + s + '</li>'; }).join('') + '</ol></div></div>';
    }
    var old = list.filter(function(p){ return !p.handle && p.files; });
    if (old.length) {
      html += '<div class="st-notice"><i class="fa-solid fa-box-archive"></i><div><b>' + esc(tn(old.length, '{0} project is still stored inside this browser.', '{0} projects are still stored inside this browser.')) + '</b> ' +
        esc(t('The browser can delete them when it clears its data.')) + ' ' + esc(t(S.disk.supported ? 'Move them to your computer to keep editing.' : 'Download a backup (.mwproj) now and import it in Chrome, Edge or Opera.')) +
        '</div><button class="btn btn-primary" id="stMigrate">' + (S.disk.supported ? '<i class="fa-solid fa-hard-drive"></i> ' + esc(t('Move to my computer')) : '<i class="fa-solid fa-file-export"></i> ' + esc(t('Download backups'))) + '</button></div>';
    }
    el.innerHTML = html; el.hidden = !html;
    document.body.classList.toggle('no-fs', !S.disk.supported); // nút tạo/mở mờ đi (bấm vẫn hiện cách bật)
    var b = document.getElementById('stMigrate');
    if (b) b.onclick = function(){ S.actions.migrateAll(); };
  }
  //#endregion

  //#region [Actions]
  function byId(id){ return list.filter(function(p){ return p.id === id; })[0]; }

  function togglePin(p){ p.pinned = !p.pinned; S.store.put(p).then(refresh); }

  /**
   * <summary>Gỡ một mục khỏi danh sách. Tệp trên máy KHÔNG bị đụng tới;
   * chỉ dự án lưu trong trình duyệt (không có handle) mới mất nội dung, nên hỏi trước.</summary>
   */
  function askRemove(p){
    var inBrowser = !p.handle && !!p.files;
    var go = function(){
      S.store.del(p.id).then(function(){
        refresh();
        S.ui.toast(t(inBrowser ? 'Deleted “{0}” from this browser.' : 'Removed “{0}” from the list. Its files on this computer were not touched.', p.name));
      });
    };
    if (!inBrowser) return go();
    S.ui.confirm(t('Delete “{0}”?', p.name), 'This item was saved inside the browser by an older version and is not on your computer, so removing it deletes its scripts for good. Open it first to move it to your computer or download a backup.', 'Delete').then(function(ok){ if (ok) go(); });
  }

  function rename(p){
    S.ui.prompt('Rename', 'Name shown in the recent list', p.name).then(function(v){
      if (!v) return;
      p.name = v;
      S.store.put(p).then(refresh);
    });
  }

  function itemMenu(p, x, y){
    S.ui.menu(x, y, [
      { label: 'Open', icon: 'fa-regular fa-folder-open', run: function(){ S.actions.openRecent(p); } },
      { label: p.pinned ? 'Unpin' : 'Pin to top', icon: 'fa-solid fa-thumbtack', run: function(){ togglePin(p); } },
      { label: 'Rename', icon: 'fa-solid fa-i-cursor', run: function(){ rename(p); } },
      { label: 'Copy path', icon: 'fa-regular fa-copy', run: function(){ navigator.clipboard && navigator.clipboard.writeText(p.location).then(function(){ S.ui.toast('Path copied.'); }); } },
      '-',
      { label: 'Remove from list', icon: 'fa-solid fa-xmark', danger: true, run: function(){ askRemove(p); } }
    ]);
  }
  //#endregion

  //#region [Events]
  box.addEventListener('click', function(e){
    var g = e.target.closest('.rc-group');
    if (g) {
      var on = !g.classList.contains('shut');
      g.classList.toggle('shut', on); g.setAttribute('aria-expanded', !on);
      shut[g.dataset.g] = on; S.prefs.set('shutGroups', shut);
      return;
    }
    var it = e.target.closest('.rc-item');
    if (!it) return;
    var p = byId(it.dataset.id), tool = e.target.closest('[data-do]');
    if (!p) return;
    if (!tool) S.actions.openRecent(p);
    else if (tool.dataset.do === 'pin') togglePin(p);
    else askRemove(p);
  });

  box.addEventListener('contextmenu', function(e){
    var it = e.target.closest('.rc-item');
    if (!it) return;
    e.preventDefault();
    itemMenu(byId(it.dataset.id), e.clientX, e.clientY);
  });

  /** <summary>Các mục đang hiện (không nằm trong nhóm thu gọn).</summary> */
  function visibleItems(){ return [].slice.call(box.querySelectorAll('.rc-group:not(.shut)+.rc-list .rc-item')); }

  function move(dir){
    var items = visibleItems(), i = items.indexOf(document.activeElement);
    if (!items.length) return;
    var n = i < 0 ? (dir > 0 ? 0 : items.length - 1) : i + dir;
    if (n < 0) { search.focus(); return; }
    items[Math.min(n, items.length - 1)].focus();
  }

  box.addEventListener('keydown', function(e){
    var it = e.target.closest('.rc-item');
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (it && e.key === 'Enter') { e.preventDefault(); S.actions.openRecent(byId(it.dataset.id)); }
    else if (it && e.key === 'Delete') askRemove(byId(it.dataset.id));
    else if (it && (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))) { e.preventDefault(); var r = it.getBoundingClientRect(); itemMenu(byId(it.dataset.id), r.left + 40, r.bottom); }
  });

  filtersEl.addEventListener('click', function(e){
    var b = e.target.closest('[data-f]');
    if (!b) return;
    filter = b.dataset.f; S.prefs.set('recentFilter', filter);
    render();
  });

  search.addEventListener('input', render);
  search.addEventListener('keydown', function(e){
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'Enter') { var f = visibleItems()[0]; if (f) S.actions.openRecent(byId(f.dataset.id)); }
    else if (e.key === 'Escape' && search.value) { e.stopPropagation(); search.value = ''; render(); }
  });
  //#endregion

  //#region [Resume] Thẻ "Pick up where you left off"
  var resumeEl = document.getElementById('stResume');

  /** <summary>Số tab đang mở lần trước của dự án (đọc bố cục đã lưu, không mở tệp).</summary> */
  function tabCount(id){
    var seen = {};
    (function walk(x){ if (!x) return; if (x.kids) x.kids.forEach(walk); else (x.tabs || []).forEach(function(t){ if (t && t.p) seen[t.p] = 1; }); })(S.prefs.get('layout.' + id, null));
    return Object.keys(seen).length;
  }

  /**
   * <summary>Hiện thẻ mở lại dự án lần trước. Nút Resume là cú bấm mà trình duyệt cần để cho xin lại quyền sửa thư mục.</summary>
   * <param name="rec">Bản ghi dự án.</param>
   */
  function resume(rec){
    var n = tabCount(rec.id);
    resumeEl.innerHTML = '<span class="rs-ic"><i class="' + (KIND_IC[rec.kind] || KIND_IC.project) + '"></i></span>' +
      '<div class="rs-txt"><small>' + esc(t('Pick up where you left off')) + '</small><b>' + esc(rec.name) + '</b>' +
      '<span>' + (n ? esc(tn(n, '{0} open file, with your cursor and scroll position.', '{0} open files, with your cursor and scroll position.')) + ' ' : '') +
      t(rec.kind === 'file' ? 'The browser asks once more for permission to edit this file. Choose <b>Allow on every visit</b> to skip this next time.' : 'The browser asks once more for permission to edit this folder. Choose <b>Allow on every visit</b> to skip this next time.') + '</span></div>' +
      '<button class="btn-pill btn-gold" data-rs="go"><span class="ic"><i class="fa-solid fa-clock-rotate-left"></i></span>' + esc(t('Resume')) + '</button>' +
      '<button class="rs-x" data-rs="x" title="' + esc(t('Dismiss')) + '" aria-label="' + esc(t('Dismiss')) + '"><i class="fa-solid fa-xmark"></i></button>';
    resumeRec = rec;
    resumeEl.hidden = false;
    resumeEl.onclick = function(e){
      var b = e.target.closest('[data-rs]');
      if (!b) return;
      hideResume();
      if (b.dataset.rs === 'go') S.actions.openRecent(rec);
    };
    resumeEl.querySelector('[data-rs=go]').focus();
  }
  function hideResume(){ resumeEl.hidden = true; resumeEl.innerHTML = ''; resumeRec = null; }

  // Đổi ngôn ngữ giao diện: vẽ lại danh sách, thông báo và thẻ Resume
  var resumeRec = null;
  S.i18n.on(function(){ render(); notices(); if (resumeRec && !resumeEl.hidden) resume(resumeRec); });
  //#endregion

  S.recent = { refresh: refresh, resume: resume, hideResume: hideResume, focusSearch: function(){ search.focus(); search.select(); } };
})(window.Studio = window.Studio || {});
