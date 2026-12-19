/**
 * <summary>
 * [Tool options] Nút tài khoản ở góc dưới thanh activity (trên Themes, Settings, Get started) + form "Publish a tool" của admin.
 * - Nút tài khoản: chưa đăng nhập = icon người; đã đăng nhập = ảnh Google. Bấm → menu: Sign in with Google | tên · role, Sign out.
 * - Danh sách / tải / gỡ công cụ nằm ở trang Tool manager (views/tool-manager/ToolManagerView.js).
 * - Form đăng: chọn cả thư mục công cụ (ToolHubService.js publish).
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';
  var t = S.i18n.t, esc = S.ui.esc;
  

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

  function kb(n){ return n ? (n < 1024 ? n + ' B' : n < 1048576 ? Math.round(n / 1024) + ' KB' : (n / 1048576).toFixed(1) + ' MB') : ''; }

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
          var cur = (S.toolManager.list() || []).filter(function(x){ return x.id === this.value.trim(); }, this)[0];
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
        S.toolHub.publish(o).then(function(){ S.ui.toast(t('Published “{0}” v{1}.', o.id, o.version), 'ok'); S.toolManager.refresh(); },
          function(e){ S.ui.toast(t('Could not publish ({0}).', e.code || e.message), 'err'); });
        return true;
      }
    });
  }
  //#endregion

  S.toolOptions = { open: function(){ S.toolManager.open(); }, publish: publishForm, accountMenu: accountMenu };
  S.auth.on(paintButton);
  S.i18n.on(paintButton);
  paintButton();
})(window.Studio = window.Studio || {});
