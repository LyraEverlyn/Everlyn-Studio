/**
 * <summary>
 * [Tool options] Nút tài khoản ở góc dưới thanh activity (trên Themes, Settings, Get started) + hộp "Tool options":
 * - Nút tài khoản: chưa đăng nhập = icon người; đã đăng nhập = ảnh Google. Bấm → menu: Sign in with Google | tên, Tool options…, Sign out.
 * - Hộp Tool options (Tools › Tool options… hoặc menu tài khoản):
 *   chưa đăng nhập = lời giải thích + nút Sign in with Google;
 *   đã đăng nhập = thẻ tài khoản (ảnh, tên, email, role), mục "Installed" (Remove), nút "Load tool list" → thẻ từng công cụ có quyền
 *   (Download / Installed / Update). Admin có thêm "Publish a tool…" và Unpublish (ToolHubService.js).
 *   Đổi role người dùng: làm tay bằng SQL trong D1 Console (theo ý người dùng, không có màn hình trong Studio).
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';
  var t = S.i18n.t, esc = S.ui.esc;
  var state = { list: null, admin: false, loading: false, busy: {} };

  //#region [Account button]
  function avatar(u, cls){
    if (u && u.avtUrl) return '<img class="' + cls + '" src="' + esc(u.avtUrl) + '" alt="" referrerpolicy="no-referrer">';
    if (u) return '<span class="' + cls + ' acc-ini">' + esc((u.name || u.email || '?').trim().charAt(0).toUpperCase()) + '</span>';
    return '<i class="fa-regular fa-circle-user"></i>';
  }
  function paintButton(){
    var b = document.querySelector('.ac-account');
    if (!b) return;
    var u = S.auth.user();
    b.innerHTML = avatar(u, 'acc-avt');
    b.title = u ? t('Account: {0} ({1})', u.name, u.email) : t('Sign in with Google (optional)');
    b.classList.toggle('signed', !!u);
  }
  function accountMenu(btn){
    var r = btn.getBoundingClientRect(), u = S.auth.user();
    // menu tài khoản chỉ lo tài khoản; Tool options nằm ở menu Tools
    var items = u ? [
      { label: u.name + ' · ' + roleName(u.role), icon: 'fa-regular fa-user' },
      '-',
      { label: 'Sign out', icon: 'fa-solid fa-arrow-right-from-bracket', danger: true, run: function(){ S.auth.signOut(); } }
    ] : [
      { label: 'Sign in with Google', icon: 'fa-brands fa-google', run: S.auth.signIn }
    ];
    S.ui.menu(r.right + 6, r.top, items);
    // menu mở cạnh nút, đáy menu ngang đáy nút
    var m = document.getElementById('menu'), h = m.getBoundingClientRect().height;
    m.style.top = Math.max(4, r.bottom - h) + 'px';
  }
  function roleName(r){ return t({ admin: 'Admin', tester: 'Tester' }[r] || 'Member'); }
  //#endregion

  //#region [Dialog]
  function openOptions(){
    state.list = null; state.admin = false;
    S.ui.dialog({ title: 'Tool options', wide: true, html: '<div class="tlo" id="tlo"></div>', onOpen: function(){ draw(); }, onClose: function(){ state.list = null; } });
    if (S.auth.user()) S.auth.refresh().then(draw);
  }

  function box(){ return document.getElementById('tlo'); }

  function nameOf(info){ var vi = S.i18n.lang() === 'vi'; return info.name ? (vi ? info.name.vi || info.name.en : info.name.en || info.name.vi) : info.id; }
  function descOf(info){ var vi = S.i18n.lang() === 'vi'; return info.desc ? (vi ? info.desc.vi || info.desc.en : info.desc.en || info.desc.vi) || '' : ''; }
  function kb(n){ return n ? (n < 1024 ? n + ' B' : Math.round(n / 1024) + ' KB') : ''; }
  function newer(a, b){ var x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (var i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; }

  function card(info, right, extra){
    return '<div class="tlo-card" data-id="' + esc(info.id) + '"><span class="tlo-ic"><i class="' + esc(info.icon || 'fa-solid fa-puzzle-piece') + '"></i></span>' +
      '<div class="tlo-txt"><b>' + esc(nameOf(info)) + '</b><small>' + esc([descOf(info), 'v' + info.version, kb(info.size)].filter(Boolean).join(' · ')) + '</small>' + (extra || '') + '</div>' +
      '<div class="tlo-acts">' + right + '</div></div>';
  }

  function draw(){
    var el = box();
    if (!el) return;
    var u = S.auth.user();
    if (!u) {
      el.innerHTML = '<div class="tlo-empty"><i class="fa-solid fa-toolbox"></i><p>' + esc(t('Some extra tools are only for signed-in accounts that have access. Signing in is optional: everything else in Studio works without it.')) + '</p>' +
        '<button class="btn btn-primary" data-tlo="signin"' + (S.auth.busy() ? ' disabled' : '') + '><i class="fa-brands fa-google"></i>' + esc(t('Sign in with Google')) + '</button></div>';
      return;
    }
    S.toolHub.installed().then(function(inst){
      if (!box()) return;
      var have = {}; inst.forEach(function(x){ have[x.id] = x; });
      // MỘT danh sách: công cụ đã tải (luôn hiện) + công cụ trên máy chủ (sau khi bấm Load tool list), không lặp
      var avail = state.list || [], byId = {}, rows = [];
      inst.forEach(function(x){ byId[x.id] = { info: x.info || x, have: x }; rows.push(x.id); });
      avail.forEach(function(info){ if (byId[info.id]) byId[info.id].info = info, byId[info.id].remote = true; else { byId[info.id] = { info: info, remote: true }; rows.push(info.id); } });
      var list = rows.map(function(id){
        var r = byId[id], info = r.info, h = r.have, busy = state.busy[id], btn = '';
        if (busy) btn = '<button class="btn btn-sm" disabled><i class="fa-solid fa-circle-notch fa-spin"></i>' + esc(t(busy)) + '</button>';
        else if (!h) btn = '<button class="btn btn-sm btn-primary" data-tlo="install"><i class="fa-solid fa-download"></i>' + esc(t('Download tool')) + '</button>';
        else {
          if (r.remote && newer(info.version, h.version)) btn = '<button class="btn btn-sm btn-primary" data-tlo="install"><i class="fa-solid fa-rotate"></i>' + esc(t('Update to v{0}', info.version)) + '</button>';
          else btn = '<span class="tlo-tag"><i class="fa-solid fa-check"></i>' + esc(t('Installed')) + '</span>';
          btn += '<button class="btn btn-sm" data-tlo="remove">' + esc(t('Remove')) + '</button>';
        }
        if (state.admin && r.remote && !busy) btn += '<button class="icon-btn" data-tlo="unpublish" title="' + esc(t('Unpublish (admin)')) + '"><i class="fa-regular fa-trash-can"></i></button>';
        var who = state.admin && r.remote ? '<small class="tlo-who"><i class="fa-solid fa-lock"></i>' + esc([].concat((info.roles || []).map(roleName), info.emails || []).join(', ') || t('Admins only')) + '</small>' : '';
        return card(info, btn, who);
      }).join('');
      var note = state.loading ? '<p class="tlo-none"><i class="fa-solid fa-circle-notch fa-spin"></i> ' + esc(t('Loading…')) + '</p>'
        : !state.list ? '<p class="tlo-none">' + esc(t(rows.length ? 'Click “Load tool list” to see new tools and updates.' : 'Click “Load tool list” to see the tools your account can download.')) + '</p>'
        : !rows.length ? '<p class="tlo-none">' + esc(t('There are no tools for your account yet.')) + '</p>' : '';
      el.innerHTML =
        '<div class="tlo-sec"><span>' + esc(t('Tools')) + '</span>' +
          (state.admin || u.role === 'admin' ? '<button class="btn btn-sm" data-tlo="publish"><i class="fa-solid fa-upload"></i>' + esc(t('Publish a tool…')) + '</button>' : '') +
          '<button class="btn btn-sm" data-tlo="load"' + (state.loading ? ' disabled' : '') + '><i class="fa-solid fa-rotate"></i>' + esc(t('Load tool list')) + '</button></div>' + list + note;
    });
  }

  function loadList(){
    state.loading = true; draw();
    return S.toolHub.list().then(function(j){ state.list = j.tools || []; state.admin = !!j.admin; }, function(e){
      state.list = null; S.ui.toast(e.code === 'auth' ? t('Please sign in again.') : t('Could not load the tool list ({0}).', e.code || e.message), 'err');
    }).then(function(){ state.loading = false; draw(); });
  }

  function onClick(e){
    var b = e.target.closest('[data-tlo]');
    if (!b || !box() || !box().contains(b)) return;
    var a = b.dataset.tlo, c = b.closest('.tlo-card'), id = c && c.dataset.id;
    if (a === 'signin') { S.auth.signIn().then(function(u){ if (u) openOptions(); }); return; }
    if (a === 'signout') { S.auth.signOut(); return; }
    if (a === 'load') return loadList();
    if (a === 'publish') return publishForm();
    if (a === 'install') {
      var info = state.list.filter(function(x){ return x.id === id; })[0];
      state.busy[id] = 'Downloading…'; draw();
      S.toolHub.install(info).then(function(){ S.ui.toast(t('“{0}” is ready in the Tools menu.', nameOf(info)), 'ok'); },
        function(e){ S.ui.toast(t('Could not download the tool ({0}).', e.code || e.message), 'err'); })
        .then(function(){ delete state.busy[id]; draw(); });
      return;
    }
    if (a === 'remove') {
      state.busy[id] = 'Removing…';
      S.toolHub.remove(id).then(function(){ delete state.busy[id]; draw(); });
      return;
    }
    if (a === 'unpublish') {
      S.ui.confirm('Unpublish tool', t('Remove “{0}” from the server? Nobody will be able to download it, and it stops working for everyone at their next start.', id), 'Unpublish').then(function(ok){
        if (!ok) return openOptions();
        S.toolHub.unpublish(id).then(function(){ S.ui.toast(t('Unpublished.'), 'ok'); }, function(e){ S.ui.toast(t('Could not unpublish ({0}).', e.code || e.message), 'err'); })
          .then(function(){ openOptions(); loadList(); });
      });
    }
  }
  document.addEventListener('click', onClick);
  //#endregion

  //#region [Publish] admin đăng / cập nhật công cụ: chọn CẢ THƯ MỤC công cụ
  /**
   * <summary>Thư mục công cụ dạng web con (có index.html, hoặc tool.json "entry"): gửi NGUYÊN thư mục, mỗi tệp giữ đường dẫn
   *   (chữ giữ nguyên, ảnh/phông thành data URL), chạy như một trang web trong tab (ToolFrameService.js).
   *   tool.json  { id, version, name: {en, vi}, desc: {en, vi}, icon, roles: ["tester"], emails: [], entry?: "index.html" }
   *   index.html trang đầu vào, có &lt;!DOCTYPE html&gt; như web thường; .css, .js, ảnh… gọi bằng đường dẫn tương đối
   *   lang/vi.json chữ tiếng Việt riêng { "English": "Tiếng Việt" }
   * Kiểu cũ (không có index.html):
   *   tool.json  { …, scripts?: [...], styles?: [...] }
   *   *.js       nối lại theo "scripts" (không có thì theo tên tệp) → chạy như một tệp
   *   *.css      nối lại theo "styles" (không có thì theo tên tệp)
   *   *.html     giữ nguyên theo đường dẫn tương đối, công cụ lấy bằng Studio.tools.template(id, 'Tên.html', vars)
   * Không có tool.json thì đọc khối chú thích "@everlyn-tool" ở đầu tệp .js đầu tiên (id: …, version: …, name.en: …).</summary>
   */
  function readHeader(js){
    var m = /\/\*\s*@everlyn-tool([\s\S]*?)\*\//.exec(js || ''), o = {};
    if (!m) return o;
    m[1].split('\n').forEach(function(line){
      var x = /^\s*\*?\s*([a-z.]+)\s*:\s*(.+?)\s*$/i.exec(line);
      if (x) o[x[1].toLowerCase()] = x[2];
    });
    return o;
  }
  /** <summary>tool.json → cùng dạng phẳng với readHeader để điền form.</summary> */
  function flatManifest(j){
    var o = {};
    ['id', 'version', 'icon'].forEach(function(k){ if (j[k]) o[k] = String(j[k]); });
    if (j.name) { o['name.en'] = j.name.en || (typeof j.name === 'string' ? j.name : ''); o['name.vi'] = j.name.vi; }
    if (j.desc) { o['desc.en'] = j.desc.en || (typeof j.desc === 'string' ? j.desc : ''); o['desc.vi'] = j.desc.vi; }
    if (Array.isArray(j.roles)) o.roles = j.roles.join(',');
    if (Array.isArray(j.emails)) o.emails = j.emails.join(',');
    return o;
  }
  var TEXT = /\.(html?|css|m?js|json|txt|md|svg|xml|csv|lua|map)$/i, FILE = /^[\w.\/ ()-]{1,160}$/;
  /** <summary>Gom các tệp đã đọc thành gói: web { web, entry, files, manifest, list, size } hoặc kiểu cũ { js, css, html, manifest, list }.</summary> */
  function packFolder(files){
    var man = files['tool.json'] ? (function(){ try { return JSON.parse(files['tool.json']); } catch (e) { return { _bad: true }; } })() : null;
    var paths = Object.keys(files).sort();
    var entry = man && !man._bad && typeof man.entry === 'string' && files[man.entry] != null ? man.entry : files['index.html'] != null ? 'index.html' : '';
    if (entry) {
      var web = {};
      paths.forEach(function(p){ if (p !== 'tool.json') web[p] = files[p]; });
      return { web: true, entry: entry, files: web, manifest: man, list: paths,
        size: paths.reduce(function(n, p){ return n + files[p].length; }, 0),
        bad: paths.filter(function(p){ return !FILE.test(p) || p.indexOf('..') >= 0; }) };
    }
    function ordered(ext, list){
      var all = paths.filter(function(p){ return new RegExp('\\.' + ext + '$', 'i').test(p); });
      if (!Array.isArray(list)) return all;
      return list.filter(function(p){ return all.indexOf(p) >= 0; }).concat(all.filter(function(p){ return list.indexOf(p) < 0; }));
    }
    var js = ordered('js', man && man.scripts), css = ordered('css', man && man.styles), html = {};
    paths.filter(function(p){ return /\.html?$/i.test(p); }).forEach(function(p){ html[p] = files[p]; });
    return {
      manifest: man, js: js.map(function(p){ return '/* ' + p + ' */\n' + files[p]; }).join('\n;\n'), css: css.map(function(p){ return files[p]; }).join('\n'), html: html,
      list: [].concat(man ? ['tool.json'] : [], Object.keys(html), css, js),
      firstJs: js.length ? files[js[0]] : ''
    };
  }

  function publishForm(){
    var html = '<div class="tlo-form">' +
      '<div class="tlo-folder" data-folder><input type="file" id="tpDir" webkitdirectory multiple hidden>' +
        '<span class="tlo-ic"><i class="fa-regular fa-folder-open"></i></span>' +
        '<div class="tlo-txt"><b data-fname>' + esc(t('Choose the tool folder')) + '</b><small data-fsum>' + esc(t('index.html + .css + .js + images, like a small website')) + '</small></div>' +
        '<button type="button" class="btn btn-sm" data-pick><i class="fa-regular fa-folder-open"></i>' + esc(t('Choose folder…')) + '</button></div>' +
      '<div class="tlo-flist" data-flist hidden></div>' +
      '<div class="tlo-2">' +
        '<div><label class="field-lab" for="tpId">' + esc(t('Tool id (a-z, 0-9, -)')) + '</label><div class="field"><input id="tpId" spellcheck="false" placeholder="map-scanner"></div></div>' +
        '<div><label class="field-lab" for="tpVer">' + esc(t('Version')) + '</label><div class="field"><input id="tpVer" spellcheck="false" value="1.0.0"></div></div>' +
        '<div><label class="field-lab" for="tpNe">' + esc(t('Name in English')) + '</label><div class="field"><input id="tpNe"></div></div>' +
        '<div><label class="field-lab" for="tpNv">' + esc(t('Name in Vietnamese')) + '</label><div class="field"><input id="tpNv"></div></div>' +
        '<div><label class="field-lab" for="tpDe">' + esc(t('Description in English')) + '</label><div class="field"><input id="tpDe"></div></div>' +
        '<div><label class="field-lab" for="tpDv">' + esc(t('Description in Vietnamese')) + '</label><div class="field"><input id="tpDv"></div></div>' +
      '</div>' +
      '<label class="field-lab" for="tpIc">' + esc(t('Icon (Font Awesome class)')) + '</label><div class="field tlo-icf"><span class="tlo-ic"><i id="tpIcPv" class="fa-solid fa-puzzle-piece"></i></span><input id="tpIc" spellcheck="false" value="fa-solid fa-puzzle-piece"></div>' +
      '<label class="field-lab">' + esc(t('Who can download (admins always can)')) + '</label>' +
      '<div class="tlo-roles"><label><input type="checkbox" id="tpRt" checked><span>' + esc(t('Tester')) + '</span></label><label><input type="checkbox" id="tpRu"><span>' + esc(t('Every signed-in account')) + '</span></label></div>' +
      '<label class="field-lab" for="tpEm">' + esc(t('Extra emails, one per line')) + '</label><div class="field"><textarea id="tpEm" rows="2" spellcheck="false"></textarea></div>' +
      '<p class="field-err" id="tpErr" hidden></p></div>';
    var pack = null;
    S.ui.dialog({
      title: 'Publish a tool', ok: 'Publish', html: html, wide: true,
      onOpen: function(d){
        var q = function(s){ return d.querySelector(s); };
        function fill(o){
          var set = function(sel, v){ if (v != null && v !== '') q(sel).value = v; };
          set('#tpId', o.id); set('#tpVer', o.version); set('#tpNe', o['name.en'] || o.name); set('#tpNv', o['name.vi']);
          set('#tpDe', o['desc.en'] || o.desc); set('#tpDv', o['desc.vi']); set('#tpIc', o.icon);
          if (o.roles != null) { var r = o.roles.split(/[\s,]+/); q('#tpRt').checked = r.indexOf('tester') >= 0; q('#tpRu').checked = r.indexOf('user') >= 0; }
          if (o.emails != null) q('#tpEm').value = o.emails.split(/[\s,;]+/).filter(Boolean).join('\n');
          q('#tpIcPv').className = q('#tpIc').value;
        }
        // Sửa công cụ đã có: gõ id → điền từ danh sách, tăng số phiên bản
        q('#tpId').addEventListener('change', function(){
          var cur = (state.list || []).filter(function(x){ return x.id === this.value.trim(); }, this)[0];
          if (!cur || pack) return;
          var bump = String(cur.version).split('.').map(Number); bump[2] = (bump[2] || 0) + 1;
          fill({ version: bump.join('.'), 'name.en': cur.name && cur.name.en, 'name.vi': cur.name && cur.name.vi, 'desc.en': cur.desc && cur.desc.en, 'desc.vi': cur.desc && cur.desc.vi, icon: cur.icon, roles: (cur.roles || []).join(','), emails: (cur.emails || []).join(',') });
        });
        q('#tpIc').addEventListener('input', function(){ q('#tpIcPv').className = this.value.trim(); });
        q('[data-pick]').onclick = function(){ q('#tpDir').click(); };
        q('#tpDir').addEventListener('change', function(){
          // Bỏ tệp/thư mục ẩn (.git, .vscode…) và tệp quá lớn
          var list = [].filter.call(this.files, function(f){ var rp = f.webkitRelativePath || f.name; return !/(^|\/)\./.test(rp) && !/(^|\/)node_modules\//.test(rp) && f.size < 3000000; });
          if (!list.length) return;
          var root = (list[0].webkitRelativePath || '').split('/')[0];
          var read = function(f){
            if (TEXT.test(f.name)) return f.text();
            return new Promise(function(res, rej){ var r = new FileReader(); r.onload = function(){ res(r.result); }; r.onerror = rej; r.readAsDataURL(f); });
          };
          Promise.all(list.map(function(f){ return read(f).then(function(s){ return [(f.webkitRelativePath || f.name).split('/').slice(1).join('/') || f.name, s]; }); })).then(function(pairs){
            var files = {}; pairs.forEach(function(p){ files[p[0]] = p[1]; });
            pack = packFolder(files);
            var size = pack.web ? pack.size : pack.js.length + pack.css.length + Object.keys(pack.html).reduce(function(n, k){ return n + pack.html[k].length; }, 0);
            q('[data-folder]').classList.add('on');
            q('[data-fname]').textContent = root || t('Tool folder');
            q('[data-fsum]').textContent = (pack.web ? t('Web page · {0} files · starts at {1} · {2}', pack.list.length, pack.entry, kb(size)) : t('Old style (no index.html) · {0} files · {1}', pack.list.length, kb(size))) + (pack.manifest ? '' : ' · ' + t('no tool.json'));
            var fl = q('[data-flist]');
            fl.hidden = false;
            fl.innerHTML = pack.list.map(function(p){
              var ic = /\.json$/.test(p) ? 'fa-solid fa-gear' : /\.html?$/.test(p) ? 'fa-brands fa-html5' : /\.css$/.test(p) ? 'fa-brands fa-css3-alt' : /\.m?js$/.test(p) ? 'fa-brands fa-js' : /\.(png|jpe?g|gif|webp|svg|ico|bmp)$/i.test(p) ? 'fa-regular fa-image' : 'fa-regular fa-file';
              return '<span><i class="' + ic + '"></i>' + esc(p) + '</span>';
            }).join('');
            if (pack.manifest && pack.manifest._bad) S.ui.toast(t('tool.json is not valid JSON.'), 'err');
            fill(pack.manifest && !pack.manifest._bad ? flatManifest(pack.manifest) : pack.web ? {} : readHeader(pack.firstJs));
          });
        });
      },
      onOk: function(d){
        var v = function(id){ return d.querySelector(id).value.trim(); }, er = d.querySelector('#tpErr');
        var o = {
          id: v('#tpId'), version: v('#tpVer'), icon: v('#tpIc'),
          name: { en: v('#tpNe'), vi: v('#tpNv') }, desc: { en: v('#tpDe'), vi: v('#tpDv') },
          roles: [d.querySelector('#tpRt').checked && 'tester', d.querySelector('#tpRu').checked && 'user'].filter(Boolean),
          emails: v('#tpEm').split(/[\s,;]+/).filter(Boolean)
        };
        if (pack && pack.web) { o.entry = pack.entry; o.files = pack.files; }
        else { o.js = pack ? pack.js : ''; o.css = pack ? pack.css : ''; o.html = pack ? pack.html : {}; }
        var msg = !pack ? 'Choose the tool folder.' : !/^[a-z0-9][a-z0-9-]{1,39}$/.test(o.id) ? 'The id must be 2–40 characters: a-z, 0-9 and -.' :
          !/^\d+\.\d+\.\d+$/.test(o.version) ? 'The version must look like 1.0.0.' : !o.name.en && !o.name.vi ? 'Give the tool a name.' : '';
        if (!msg && pack.web) msg = pack.bad.length ? t('Rename these files (use a-z, 0-9, space, . _ - ( ) only): {0}', pack.bad.slice(0, 5).join(', ')) :
          pack.list.length > 300 ? 'A tool can have at most 300 files.' : pack.size > 5.5 * 1024 * 1024 ? 'The tool folder is too big (5.5 MB at most, images count about 1.3×).' : '';
        else if (!msg) msg = !o.js.trim() ? 'The folder has no index.html or .js file.' :
          o.js.indexOf("'" + o.id + "'") < 0 && o.js.indexOf('"' + o.id + '"') < 0 ? t('tool.js never mentions the id “{0}”. It must call Studio.tools.register({ id: \'{0}\', … }).', o.id) : '';
        if (msg) { er.textContent = t(msg); er.hidden = false; return false; }
        S.toolHub.publish(o).then(function(){ S.ui.toast(t('Published “{0}” v{1}.', o.id, o.version), 'ok'); openOptions(); loadList(); },
          function(e){ S.ui.toast(t('Could not publish ({0}).', e.code || e.message), 'err'); });
        return true;
      }
    }).then(function(v){ if (!v) { openOptions(); loadList(); } });
  }
  //#endregion

  S.toolOptions = { open: openOptions, accountMenu: accountMenu };
  S.auth.on(function(){ paintButton(); draw(); });
  S.toolHub.on(function(){ draw(); });
  S.i18n.on(paintButton);
  paintButton();
})(window.Studio = window.Studio || {});
