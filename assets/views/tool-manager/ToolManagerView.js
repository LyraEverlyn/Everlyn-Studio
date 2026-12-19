/**
 * <summary>
 * [Tool manager] Trang quản lý công cụ ẩn, mở thành tab 'view:tool-manager' trong vùng editor
 * (nút hộp đồ nghề trên thanh activity, dưới Search; menu Tools trên cùng đã gỡ). Bố cục kiểu trình quản lý gói:
 * - Đầu trang như hộp Themes: tiêu đề trái, ô tìm dạng viên thuốc ở giữa, nút làm mới / Đăng công cụ (admin) / tài khoản bên phải.
 * - Hàng tab: Browse = chợ (mọi công cụ tài khoản được tải) · Installed (đã tải về máy) · Updates (có bản mới hơn)
 *   · Publish (admin): đăng công cụ mới hoặc cập nhật công cụ trên chợ, form của ToolOptionsView.js publishPane.
 * - Hai khung: danh sách bên trái, chi tiết công cụ đang chọn bên phải (Tải / Cập nhật / Mở / Gỡ; admin: ai được tải, Gỡ khỏi máy chủ).
 * - Chưa đăng nhập: một khung giải thích + nút Sign in with Google.
 * Đổi role người dùng: làm tay bằng SQL trong D1 Console (theo ý người dùng, không có màn hình trong Studio).
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';
  var t = S.i18n.t, esc = S.ui.esc, PATH = 'view:tool-manager';
  var st = { tab: 'browse', q: '', sel: null, pub: '', list: null, admin: false, loading: false, busy: {}, inst: [], dtab: 'overview' };
  var pubEl = null, pubKey = null; // form đăng đang mở: giữ nguyên khi vẽ lại trang (không mất chữ đang gõ, thư mục đã chọn)
  var root = null;

  //#region [Data]
  function nameOf(info){ var vi = S.i18n.lang() === 'vi', n = info && info.name; return n ? (vi ? n.vi || n.en : n.en || n.vi) || info.id : (info && info.id) || ''; }
  function descOf(info){ var vi = S.i18n.lang() === 'vi', d = info && info.desc; return d ? (vi ? d.vi || d.en : d.en || d.vi) || '' : ''; }
  function kb(n){ return n ? (n < 1024 ? n + ' B' : n < 1048576 ? Math.round(n / 1024) + ' KB' : (n / 1048576).toFixed(1) + ' MB') : ''; }
  function newer(a, b){ var x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (var i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; }
  function date(s){ return s ? new Date(s * 1000).toLocaleDateString(S.i18n.lang() === 'vi' ? 'vi-VN' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : ''; }

  /** <summary>Mọi công cụ biết được: gộp danh sách máy chủ + đã cài. → [{ id, info, remote, have, update }]</summary> */
  function rows(){
    var by = {}, out = [];
    st.inst.forEach(function(x){ by[x.id] = { id: x.id, info: x.info || x, have: x }; out.push(by[x.id]); });
    (st.list || []).forEach(function(info){
      var r = by[info.id];
      if (r) { r.info = info; r.remote = info; } else { r = by[info.id] = { id: info.id, info: info, remote: info }; out.push(r); }
    });
    out.forEach(function(r){ r.update = !!(r.have && r.remote && newer(r.remote.version, r.have.version)); });
    return out;
  }
  function visible(){
    var q = st.q.trim().toLowerCase();
    return rows().filter(function(r){
      if ((st.tab === 'browse' || st.tab === 'publish') && !r.remote) return false;
      if (st.tab === 'installed' && !r.have) return false;
      if (st.tab === 'updates' && !r.update) return false;
      return !q || (nameOf(r.info) + ' ' + r.id + ' ' + descOf(r.info) + ' ' + (r.info.author || '')).toLowerCase().indexOf(q) >= 0;
    }).sort(function(a, b){ return nameOf(a.info).localeCompare(nameOf(b.info)); });
  }

  function refresh(){
    if (!S.auth.user()) { st.list = null; draw(); return Promise.resolve(); }
    st.loading = true; draw();
    return S.toolHub.list().then(function(j){ st.list = j.tools || []; st.admin = !!j.admin; }, function(e){
      S.ui.toast(e.code === 'auth' ? t('Please sign in again.') : t('Could not load the tool list ({0}).', e.code || e.message), 'err');
    }).then(function(){ st.loading = false; return reloadInstalled(); });
  }
  function reloadInstalled(){ return S.toolHub.installed().then(function(l){ st.inst = l; draw(); }); }
  //#endregion

  //#region [View]
  function icon(info, cls){ return '<span class="tm-ic ' + (cls || '') + '">' + S.tools.iconHtml(info) + '</span>'; }
  /** <summary>"của Tên" + tick xanh nếu tác giả đã xác minh (Worker quyết định: Claude, Lyra Everlyn).</summary> */
  function by(info, tag){
    if (!info.author) return '';
    return '<' + tag + ' class="tm-by">' + esc(t('by {0}', info.author)) + (info.verified ? ' <i class="fa-solid fa-circle-check tm-ok" title="' + esc(t('Published by an admin account')) + '"></i>' : '') + '</' + tag + '>';
  }
  function isAdmin(){ var u = S.auth.user(); return !!u && (st.admin || u.role === 'admin'); }

  function head(){
    var u = S.auth.user(), admin = isAdmin();
    return '<div class="sd-head tm-head"><h3>' + esc(t('Tool manager')) + '</h3>' +
      '<div class="field sd-find"><i class="fa-solid fa-magnifying-glass"></i><input data-tm-q type="search" spellcheck="false" autocomplete="off" placeholder="' + esc(t('Search tools')) + '" aria-label="' + esc(t('Search tools')) + '"' + (u ? '' : ' disabled') + '></div>' +
      '<div class="tm-acts">' +
        (u ? '<button class="icon-btn" data-tm="refresh" title="' + esc(t('Refresh')) + '"' + (st.loading ? ' disabled' : '') + '><i class="fa-solid fa-rotate' + (st.loading ? ' fa-spin' : '') + '"></i></button>' : '') +
      '</div></div>';
  }

  function tabs(){
    var all = rows(), n = { browse: all.filter(function(r){ return r.remote; }).length, installed: all.filter(function(r){ return r.have; }).length, updates: all.filter(function(r){ return r.update; }).length };
    var list = [['browse', 'Browse', 'fa-solid fa-store'], ['installed', 'Installed', 'fa-solid fa-box-open'], ['updates', 'Updates', 'fa-solid fa-arrows-rotate']];
    if (isAdmin()) list.push(['publish', 'Publish', 'fa-solid fa-upload']);
    return '<div class="th-tabs tm-tabs" role="tablist">' + list.map(function(x){
      return '<button role="tab" data-tm-tab="' + x[0] + '"' + (st.tab === x[0] ? ' class="on"' : '') + '><i class="' + x[2] + '"></i> ' + esc(t(x[1])) +
        (n[x[0]] ? '<em class="tm-n' + (x[0] === 'updates' ? ' up' : '') + '">' + n[x[0]] + '</em>' : '') + '</button>';
    }).join('') + '</div>';
  }

  function listRow(r){
    var tag = st.busy[r.id] ? '<span class="tm-tag"><i class="fa-solid fa-circle-notch fa-spin"></i></span>'
      : r.update ? '<span class="tm-tag up"><i class="fa-solid fa-arrow-up"></i>v' + esc(r.remote.version) + '</span>'
      : r.have ? '<span class="tm-tag ok"><i class="fa-solid fa-check"></i></span>' : '';
    return '<button class="tm-row' + (r.id === st.sel ? ' on' : '') + '" data-tm-id="' + esc(r.id) + '">' + icon(r.info) +
      '<span class="tm-txt"><span class="tm-name"><b>' + esc(nameOf(r.info)) + '</b>' + by(r.info, 'em') + '<small>' + esc(r.id) + '</small></span><small>' + esc(descOf(r.info)) + '</small></span>' +
      '<span class="tm-side"><span class="tm-ver">v' + esc((r.have || r.info).version) + '</span>' + tag + '</span></button>';
  }

  function empty(){
    var msg = st.loading ? t('Loading…') : st.q ? t('No tools match “{0}”.', st.q)
      : st.tab === 'updates' ? t('Every installed tool is up to date.') : st.tab === 'installed' ? t('No tools downloaded yet. Find them in Browse.')
      : !st.list ? t('Could not load the tool list.') : t('There are no tools for your account yet.');
    return '<div class="tm-empty"><i class="fa-solid ' + (st.loading ? 'fa-circle-notch fa-spin' : st.tab === 'updates' && !st.q ? 'fa-circle-check' : 'fa-box-open') + '"></i><p>' + esc(msg) + '</p></div>';
  }

  function detail(r){
    if (!r) return '<div class="tm-empty"><i class="fa-regular fa-hand-pointer"></i><p>' + esc(t('Choose a tool on the left to see its details.')) + '</p></div>';
    var info = r.info, busy = st.busy[r.id], btns = '';
    if (busy) btns = '<button class="btn btn-primary" disabled><i class="fa-solid fa-circle-notch fa-spin"></i>' + esc(t(busy)) + '</button>';
    else if (!r.have) btns = '<button class="btn btn-primary" data-tm="install"><i class="fa-solid fa-download"></i>' + esc(t('Download tool')) + '</button>';
    else {
      btns = (r.update ? '<button class="btn btn-primary" data-tm="install"><i class="fa-solid fa-arrows-rotate"></i>' + esc(t('Update to v{0}', r.remote.version)) + '</button>' : '') +
        '<button class="btn' + (r.update ? '' : ' btn-primary') + '" data-tm="open"><i class="fa-solid fa-arrow-up-right-from-square"></i>' + esc(t('Open')) + '</button>' +
        '<button class="btn" data-tm="remove"><i class="fa-regular fa-trash-can"></i>' + esc(t('Remove')) + '</button>';
    }
    var meta = [
      [t('Author'), info.author || ''],
      [t('Installed version'), r.have ? 'v' + r.have.version : t('Not downloaded')],
      [t('Latest version'), r.remote ? 'v' + r.remote.version : t('Not on the server any more')],
      [t('Size'), kb(info.size)],
      [t('Updated'), date(info.updatedAt)]
    ];
    // Ai được tải: công khai thì ẩn, chỉ hiện khi bị giới hạn
    if (st.admin && r.remote && (info.roles || []).indexOf('user') < 0) {
      var ro = info.roles || [], em = info.emails || [];
      meta.push([t('Who can download'), ro.indexOf('tester') >= 0 ? [t('Testers')].concat(em).join(', ') : em.length ? em.join(', ') : t('Only me (admins)')]);
    }
    return '<div class="tm-dhead">' + icon(info, 'big') + '<div><h2>' + esc(nameOf(info)) + '</h2>' + by(info, 'span') + '<small>' + esc(r.id) + '</small></div></div>' +
      '<div class="tm-btns">' + btns + '</div>' +
      // Hai tab: Tổng quan (mô tả + README) / Thông tin (tác giả, phiên bản, kích thước…)
      '<div class="tm-dtabs" role="tablist">' + [['overview', 'Overview'], ['info', 'Info']].map(function(x){
        return '<button role="tab" data-tm-dtab="' + x[0] + '" aria-selected="' + (st.dtab === x[0]) + '"' + (st.dtab === x[0] ? ' class="on"' : '') + '>' + esc(t(x[1])) + '</button>';
      }).join('') + '</div>' +
      (st.dtab === 'info'
        ? '<dl class="tm-meta">' + meta.filter(function(m){ return m[1]; }).map(function(m){ return '<dt>' + esc(m[0]) + '</dt><dd>' + esc(m[1]) + '</dd>'; }).join('') + '</dl>'
        : (descOf(info) ? '<p class="tm-desc">' + esc(descOf(info)) + '</p>' : '') + (readme(r) || (descOf(info) ? '' : '<p class="tm-rd-msg">' + esc(t('This tool has no description yet.')) + '</p>'))) +
      ''; // Quản trị (đăng bản cập nhật, gỡ khỏi máy chủ) chỉ nằm ở tab Publish, không đặt ở Browse cho đỡ bấm nhầm
  }

  /**
   * <summary>README của công cụ trên chợ (README.md / README.vi.md trong thư mục công cụ), theo ngôn ngữ giao diện,
   * thiếu thì dùng ngôn ngữ còn lại. Tải một lần mỗi phiên bản rồi vẽ lại.</summary>
   */
  var rdCache = {};
  function readme(r){
    var info = r.remote;
    if (!info || !info.readme) return '';
    var k = info.id + '@' + info.version, d = rdCache[k];
    if (d === undefined) {
      rdCache[k] = null;
      S.toolHub.readme(info.id, info.version).then(function(j){ rdCache[k] = j; }, function(){ rdCache[k] = false; }).then(function(){ if (st.sel === info.id) draw(); });
    }
    var body = d === false ? '<p class="tm-rd-msg">' + esc(t('Could not load the README.')) + '</p>' : !d ? '<p class="tm-rd-msg"><i class="fa-solid fa-circle-notch fa-spin"></i></p>' :
      S.markdown.html(S.i18n.lang() === 'vi' ? d.vi || d.en : d.en || d.vi, { img: d.img });
    return '<section class="tm-readme"><div class="md">' + body + '</div></section>';
  }

  /**
   * <summary>Mục "Template & guide" ở tab Publish: nút tải template (có phiên bản) + hướng dẫn viết công cụ (Markdown,
   * theo ngôn ngữ giao diện; ToolKitService.js).</summary>
   */
  var GUIDE = '@guide', guideMd = {};
  function guidePane(el){
    var l = S.i18n.lang(), md = guideMd[l];
    el.classList.add('tm-guide-pane');
    el.innerHTML = '<div class="tm-dhead"><span class="tm-ic big"><i class="fa-solid fa-book-open"></i></span><div><h2>' + esc(t('Template & guide')) + '</h2>' +
        '<small>' + esc(t('Template v{0}', S.toolKit.VERSION)) + '</small></div></div>' +
      '<div class="tm-btns"><button class="btn btn-primary" data-kit="zip"><i class="fa-solid fa-file-zipper"></i>' + esc(t('Download template v{0}', S.toolKit.VERSION)) + '</button>' +
        '<button class="btn" data-kit="sa" title="' + esc(t('Backup copy of js/standalone.js: put it in an older tool, or replace a broken one')) + '"><i class="fa-brands fa-js"></i>standalone.js</button></div>' +
      '<section class="tm-readme"><div class="md">' + (md == null ? '<p class="tm-rd-msg"><i class="fa-solid fa-circle-notch fa-spin"></i></p>' : md === false ? '<p class="tm-rd-msg">' + esc(t('Could not load the guide.')) + '</p>' : S.markdown.html(md)) + '</div></section>';
    el.querySelectorAll('[data-kit]').forEach(function(btn){ btn.onclick = function(){
      var b = this; b.disabled = true;
      (b.dataset.kit === 'sa' ? S.toolKit.standalone() : S.toolKit.download()).then(function(n){ S.ui.toast(t('Saved {0}.', n), 'ok'); }, function(e){ S.ui.toast(t('Could not make the template ({0}).', e.message), 'err'); }).then(function(){ b.disabled = false; });
    }; });
    if (md === undefined) {
      guideMd[l] = null;
      S.toolKit.guide(l).then(function(x){ guideMd[l] = x; }, function(){ guideMd[l] = false; }).then(function(){ if (st.tab === 'publish' && st.pub === GUIDE) draw(); });
    }
  }

  /** <summary>Vẽ lại cả trang, giữ chữ đang gõ + con trỏ trong ô tìm.</summary> */
  function draw(){
    if (!root) return;
    var q = root.querySelector('[data-tm-q]'), focus = q && document.activeElement === q, pos = q && q.selectionStart;
    var u = S.auth.user(), body;
    if (!u) body = '<div class="tm-card tm-signin"><div class="tm-empty"><i class="fa-solid fa-toolbox"></i><p>' + esc(t('Some extra tools are only for signed-in accounts that have access. Signing in is optional: everything else in Studio works without it.')) + '</p>' +
      '<button class="btn btn-primary" data-tm="signin"' + (S.auth.busy() ? ' disabled' : '') + '><i class="fa-brands fa-google"></i>' + esc(t('Sign in with Google')) + '</button></div></div>';
    else if (st.tab === 'publish' && isAdmin()) {
      var pv = visible();
      if (st.pub && st.pub !== GUIDE && !st.loading && st.list && !pv.some(function(r){ return r.id === st.pub; })) st.pub = '';
      body = '<div class="tm-cols"><div class="tm-card tm-list">' +
        '<button class="tm-row tm-new' + (!st.pub ? ' on' : '') + '" data-tm-pub=""><span class="tm-ic"><i class="fa-solid fa-plus"></i></span><span class="tm-txt"><span class="tm-name"><b>' + esc(t('New tool')) + '</b></span><small>' + esc(t('Publish a tool folder to the market')) + '</small></span></button>' +
        '<button class="tm-row tm-guide' + (st.pub === GUIDE ? ' on' : '') + '" data-tm-pub="' + GUIDE + '"><span class="tm-ic"><i class="fa-solid fa-book-open"></i></span><span class="tm-txt"><span class="tm-name"><b>' + esc(t('Template & guide')) + '</b><em>v' + esc(S.toolKit.VERSION) + '</em></span><small>' + esc(t('Create your own tool and publish it to Studio')) + '</small></span></button>' +
        '<p class="tm-sub">' + esc(t('On the market')) + '</p>' +
        pv.map(function(r){ return listRow(r).replace('class="tm-row' + (r.id === st.sel ? ' on' : ''), 'class="tm-row' + (r.id === st.pub ? ' on' : '')).replace('data-tm-id=', 'data-tm-pub='); }).join('') +
        '</div><div class="tm-card tm-detail tm-pub"></div></div>';
    }
    else {
      if (st.tab === 'publish') st.tab = 'browse';
      var vis = visible();
      if (!vis.some(function(r){ return r.id === st.sel; })) st.sel = vis.length ? vis[0].id : null;
      var cur = rows().filter(function(r){ return r.id === st.sel; })[0];
      body = '<div class="tm-cols"><div class="tm-card tm-list">' + (vis.length ? vis.map(listRow).join('') : empty()) + '</div>' +
        '<div class="tm-card tm-detail">' + detail(cur) + '</div></div>';
    }
    root.innerHTML = head() + (u ? tabs() : '') + body;
    var slot = root.querySelector('.tm-pub');
    if (slot && st.pub === GUIDE) { guidePane(slot); slot = null; pubEl = pubKey = null; }
    else if (slot) {
      var pre = st.pub ? (st.list || []).filter(function(x){ return x.id === st.pub; })[0] : null, key = st.pub + '@' + (pre ? pre.version : '');
      if (pubEl && pubKey === key) slot.replaceWith(pubEl);
      else {
        pubEl = slot; pubKey = key;
        S.toolOptions.publishPane(slot, pre, function(id){ st.pub = id; pubEl = pubKey = null; refresh(); }, pre ? function(){ act('unpublish', pre.id); } : null);
      }
    } else { pubEl = null; pubKey = null; }
    q = root.querySelector('[data-tm-q]');
    q.value = st.q;
    if (focus) { q.focus(); q.setSelectionRange(pos, pos); }
  }
  //#endregion

  //#region [Actions]
  function act(a, id){
    var r = rows().filter(function(x){ return x.id === id; })[0];
    if (a === 'signin') return S.auth.signIn();
    if (a === 'refresh') return refresh();
    if (a === 'publish') { st.tab = 'publish'; st.pub = ''; return draw(); }
    if (!r) return;
    if (a === 'open') {
      var it = S.tools.menuItems().filter(function(m){ return m.id === id; })[0];
      return it ? it.run() : S.toolFrame.open(id);
    }
    if (a === 'install') {
      st.busy[id] = r.have ? 'Updating…' : 'Downloading…'; draw();
      return S.toolHub.install(r.remote).then(function(){ S.ui.toast(t('“{0}” is installed. Open it from the Installed tab.', nameOf(r.remote)), 'ok'); },
        function(e){ S.ui.toast(t('Could not download the tool ({0}).', e.code || e.message), 'err'); })
        .then(function(){ delete st.busy[id]; return reloadInstalled(); });
    }
    if (a === 'remove') {
      st.busy[id] = 'Removing…'; draw();
      return S.toolHub.remove(id).then(function(){ delete st.busy[id]; return reloadInstalled(); });
    }
    if (a === 'unpublish') {
      return S.ui.confirm('Unpublish tool', t('Remove “{0}” from the server? Nobody will be able to download it, and it stops working for everyone at their next start.', id), 'Unpublish').then(function(ok){
        if (!ok) return;
        return S.toolHub.unpublish(id).then(function(){ S.ui.toast(t('Unpublished.'), 'ok'); }, function(e){ S.ui.toast(t('Could not unpublish ({0}).', e.code || e.message), 'err'); }).then(refresh);
      });
    }
  }

  function create(){
    root = document.createElement('div');
    root.className = 'tm';
    root.addEventListener('click', function(e){
      var tb = e.target.closest('[data-tm-tab]');
      if (tb) { st.tab = tb.dataset.tmTab; st.sel = null; draw(); return; }
      var dt = e.target.closest('[data-tm-dtab]');
      if (dt) { st.dtab = dt.dataset.tmDtab; draw(); return; }
      var pb = e.target.closest('[data-tm-pub]');
      if (pb) { st.pub = pb.dataset.tmPub; draw(); return; }
      var row = e.target.closest('[data-tm-id]');
      if (row) { st.sel = row.dataset.tmId; draw(); return; }
      var b = e.target.closest('[data-tm]');
      if (b) act(b.dataset.tm, st.sel);
    });
    root.addEventListener('input', function(e){ if (e.target.matches('[data-tm-q]')) { st.q = e.target.value; draw(); } });
    // ↑ ↓ trong danh sách
    root.addEventListener('keydown', function(e){
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      var vis = visible(), i = vis.findIndex(function(r){ return r.id === st.sel; });
      if (!vis.length || st.tab === 'publish' || e.target.closest('input:not([data-tm-q]),textarea')) return;
      e.preventDefault();
      st.sel = vis[Math.max(0, Math.min(vis.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))].id;
      draw();
      var el = root.querySelector('.tm-row.on'); if (el) { el.focus(); el.scrollIntoView({ block: 'nearest' }); }
    });
    draw();
    refresh();
    return root;
  }
  //#endregion

  S.editors.registerView(PATH, { title: function(){ return t('Tool manager'); }, icon: 'fa-solid fa-toolbox', create: create, onShow: function(){ if (root) reloadInstalled(); } });
  S.auth.on(function(){ if (root) refresh(); });
  S.toolHub.on(function(){ if (root) reloadInstalled(); });
  S.i18n.on(function(){ draw(); });

  S.toolManager = {
    /** <summary>Mở trang quản lý công cụ (đã mở thì chuyển tới). tab: 'browse' | 'installed' | 'updates'.</summary> */
    open: function(tab){ if (tab) { st.tab = tab; st.sel = null; if (tab === 'publish') st.pub = ''; } S.editors.open(PATH); if (root) refresh(); },
    refresh: refresh,
    /** <summary>Danh sách công cụ máy chủ trả về lần gần nhất (null = chưa tải).</summary> */
    list: function(){ return st.list; }
  };
})(window.Studio = window.Studio || {});
