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

  function nameOf(info){ var vi = S.i18n.lang() === 'vi', n = info && info.name; return n ? (vi ? n.vi || n.en : n.en || n.vi) || info.id : (info && info.id) || ''; }
  function newer(a, b){ var x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (var i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; }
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
    ['id', 'version', 'icon', 'author'].forEach(function(k){ if (j[k]) o[k] = String(j[k]); });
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

  //#region [Icon] lớp Font Awesome, mã HTML (<i class> / <svg>), tệp trong thư mục công cụ, hoặc ảnh chọn từ máy
  var FA = /^fa-(solid|regular|brands) fa-[a-z0-9-]+$/;
  function b64utf8(s){ return btoa(String.fromCharCode.apply(null, new TextEncoder().encode(s))); }
  /**
   * <summary>Chữ trong ô Icon → { icon, iconImg } hoặc { err }. picked: ảnh đã chọn từ máy theo tên; files: tệp của thư mục công cụ.</summary>
   */
  /**
   * <summary>Thu nhỏ ảnh icon (cỡ nào cũng được) cho vừa 128×128 px, giữ tỉ lệ, ra PNG (quá 64 KB thì WebP, rồi 64 px).
   * → Promise&lt;data URL&gt;</summary>
   */
  function shrinkImg(src){
    return new Promise(function(res, rej){
      var im = new Image();
      im.onload = function(){
        var w = im.naturalWidth || 128, h = im.naturalHeight || 128, out = '';
        [[128, 'image/png'], [128, 'image/webp'], [64, 'image/png'], [64, 'image/webp'], [48, 'image/webp']].some(function(o){
          var k = Math.min(1, o[0] / Math.max(w, h)), c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
          var g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.width, c.height);
          out = c.toDataURL(o[1], 0.9);
          return out.length <= 65536 && out.indexOf('data:' + o[1]) === 0;
        });
        out.length <= 65536 ? res(out) : rej(new Error('size'));
      };
      im.onerror = function(){ rej(new Error('image')); };
      im.src = src;
    });
  }

  /** <summary>Phạm vi tải: [giá trị, tên, giải thích]. Admin luôn tải được.</summary> */
  var SCOPES = [
    ['all', 'Everyone', 'Every signed-in account (public)'],
    ['admin', 'Only me', 'Admin accounts only'],
    ['tester', 'Testers', 'Accounts with the tester role'],
    ['emails', 'Chosen accounts', 'Only the Google accounts you list']
  ];
  /** <summary>roles + emails cũ → một phạm vi.</summary> */
  function scopeOf(roles, emails){
    if (roles.indexOf('user') >= 0) return 'all';
    if (roles.indexOf('tester') >= 0) return 'tester';
    return emails ? 'emails' : 'admin';
  }

  /** <summary>Tệp icon ở gốc thư mục công cụ: icon.* / favicon.* / logo.* (svg, png, webp, ico, jpg, gif). → đường dẫn hoặc ''.</summary> */
  function rootIcon(files){
    var names = Object.keys(files).filter(function(k){ return k.indexOf('/') < 0; }), pick = '';
    ['icon', 'favicon', 'logo'].some(function(b){
      return ['svg', 'png', 'webp', 'ico', 'jpg', 'jpeg', 'gif'].some(function(e){
        var hit = names.filter(function(k){ return k.toLowerCase() === b + '.' + e; })[0];
        if (hit) pick = hit;
        return !!hit;
      });
    });
    return pick;
  }

  function resolveIcon(v, picked, files){
    v = (v || '').trim();
    if (!v) return { icon: 'fa-solid fa-puzzle-piece' };
    if (FA.test(v)) return { icon: v };
    var m = /^<i\s[^>]*class\s*=\s*["']([^"']+)["']/i.exec(v);
    if (m && FA.test(m[1].trim().split(/\s+/).slice(0, 2).join(' '))) return { icon: m[1].trim().split(/\s+/).slice(0, 2).join(' ') };
    var img = null;
    if (picked[v] === 'bad:') return { err: 'This image could not be read. Use a .png, .ico, .svg, .webp, .jpg or .gif image.' };
    if (picked[v]) img = picked[v];
    else if (/^<svg[\s>]/i.test(v)) img = 'data:image/svg+xml;base64,' + b64utf8(v);
    else if (files && files[v] != null) {
      var f = files[v];
      if (/\.ico$/i.test(v) && /^data:/.test(f)) img = f.replace(/^data:[^;,]*/, 'data:image/x-icon');
      else if (/^data:image\//.test(f)) img = f;
      else if (/\.svg$/i.test(v)) img = 'data:image/svg+xml;base64,' + b64utf8(f);
    }
    if (!img) return { err: 'The icon must be a Font Awesome class (fa-solid fa-…), HTML like <i class="fa-…"> or <svg>…</svg>, an image file in the tool folder, or an image you choose.' };
    if (img.length > 65536) return { big: img, key: v };
    if (!/^data:image\/(png|x-icon|svg\+xml|webp|jpeg|gif);base64,/.test(img)) return { err: 'Use a .png, .ico, .svg, .webp, .jpg or .gif image for the icon.' };
    return { icon: 'fa-solid fa-puzzle-piece', iconImg: img };
  }
  //#endregion

  /**
   * <summary>Form đăng / cập nhật công cụ lên chợ, vẽ vào el (tab "Publish" của trang Tool manager).
   * preset: thông tin công cụ trên chợ (cập nhật: điền sẵn, tăng phiên bản) hoặc null (công cụ mới). done(id): sau khi đăng xong.</summary>
   */
  function publishPane(el, preset, done, unpublish){
    var cur = S.tools.iconHtml;
    el.innerHTML = '<div class="tlo-form">' +
      '<h3 class="tlo-h">' + (preset ? cur(preset, '') + ' ' + esc(t('Update “{0}” on the market', nameOf(preset))) : '<i class="fa-solid fa-plus"></i> ' + esc(t('Publish a new tool'))) + '</h3>' +
      '<div class="tlo-folder" data-folder><input type="file" id="tpDir" webkitdirectory multiple hidden>' +
        '<span class="tlo-ic"><i class="fa-regular fa-folder-open"></i></span>' +
        '<div class="tlo-txt"><b data-fname>' + esc(t('Choose the tool folder')) + '</b><small data-fsum>' + esc(t('index.html + .css + .js + images, like a small website')) + '</small></div>' +
        '<button type="button" class="btn btn-sm" data-pick><i class="fa-regular fa-folder-open"></i>' + esc(t('Choose folder…')) + '</button></div>' +
      '<div class="tlo-flist" data-flist hidden></div>' +
      // Nhắc (không chặn): công cụ thiếu js/standalone.js thì mở riêng ngoài Studio sẽ không chạy đúng
      '<div class="tlo-sa" data-sa hidden><i class="fa-solid fa-circle-info"></i><span data-satx></span>' +
        '<button type="button" class="btn btn-sm" data-saget><i class="fa-solid fa-download"></i>standalone.js</button></div>' +
      '<div class="tlo-2">' +
        '<div><label class="field-lab" for="tpId">' + esc(t('Tool id (a-z, 0-9, -)')) + '</label><div class="field"><input id="tpId" spellcheck="false" placeholder="map-scanner"' + (preset ? ' readonly' : '') + '></div></div>' +
        '<div><label class="field-lab" for="tpVer">' + esc(t('Version')) + '</label><div class="field"><input id="tpVer" spellcheck="false" value="1.0.0"></div></div>' +
      '</div>' +
      // Tên + mô tả: một ô theo ngôn ngữ đang viết (mặc định = ngôn ngữ giao diện), nút EN/VI để viết thêm ngôn ngữ kia
      '<div class="tlo-lhead"><label class="field-lab" for="tpN">' + esc(t('Name')) + '</label>' +
        '<div class="tlo-lang" role="tablist" aria-label="' + esc(t('Language of name and description')) + '">' +
        '<button type="button" data-tl="en">EN<i></i></button><button type="button" data-tl="vi">VI<i></i></button></div></div>' +
      '<div class="field"><input id="tpN" maxlength="60"></div>' +
      '<label class="field-lab" for="tpD">' + esc(t('Description')) + '</label><div class="field"><textarea id="tpD" rows="2" maxlength="240"></textarea></div>' +
      '<small class="tlo-hint" data-lhint></small>' +
      '<label class="field-lab" for="tpAu">' + esc(t('Author')) + '</label><div class="field"><input id="tpAu" maxlength="40" spellcheck="false"></div>' +
      '<small class="tlo-hint" data-auhint></small>' +
      '<label class="field-lab" for="tpIc">' + esc(t('Icon')) + '</label>' +
      '<div class="tlo-icrow"><span class="tlo-ic" data-icpv></span><div class="field"><input id="tpIc" spellcheck="false" placeholder="fa-solid fa-flask"></div>' +
        '<button type="button" class="btn btn-sm" data-icpick><i class="fa-regular fa-image"></i>' + esc(t('Choose image…')) + '</button>' +
        '<input type="file" id="tpIcF" accept=".ico,.png,.svg,.webp,.jpg,.jpeg,.gif,image/*" hidden></div>' +
      '<small class="tlo-hint">' + esc(t('A Font Awesome class (fa-solid fa-flask), HTML such as <i class="fa-solid fa-flask"></i> or <svg>…</svg>, an image file in the tool folder (icon.png, favicon.ico), or an image from your computer. Images of any size are shrunk automatically.')) + '</small>' +
      // Ai được tải: mặc định công khai (mọi tài khoản đã đăng nhập); admin thu hẹp: chỉ admin / tester / tài khoản chỉ định
      '<label class="field-lab">' + esc(t('Who can download')) + '</label>' +
      '<div class="tlo-scope" role="radiogroup">' + SCOPES.map(function(x){
        return '<label><input type="radio" name="tpScope" value="' + x[0] + '"' + (x[0] === 'all' ? ' checked' : '') + '><span><b>' + esc(t(x[1])) + '</b><small>' + esc(t(x[2])) + '</small></span></label>';
      }).join('') + '</div>' +
      '<div data-emails hidden><label class="field-lab" for="tpEm">' + esc(t('Accounts (Google email), one per line')) + '</label><div class="field"><textarea id="tpEm" rows="3" spellcheck="false" placeholder="name@gmail.com"></textarea></div></div>' +
      '<p class="field-err" id="tpErr" hidden></p>' +
      '<div class="tlo-foot">' + (preset && unpublish ? '<button type="button" class="btn danger" data-unpub><i class="fa-regular fa-trash-can"></i>' + esc(t('Unpublish')) + '</button>' : '') + '<button type="button" class="btn" data-clear>' + esc(t('Clear')) + '</button><button type="button" class="btn btn-primary" data-go><i class="fa-solid fa-upload"></i>' + esc(t(preset ? 'Publish update' : 'Publish to market')) + '</button></div></div>';
    var pack = null, picked = {}, q = function(s){ return el.querySelector(s); };
    var me = S.auth.user() || {}, owner = !!me.owner;
    function scope(){ var r = el.querySelector('[name=tpScope]:checked'); return r ? r.value : 'all'; }
    function setScope(v){ el.querySelectorAll('[name=tpScope]').forEach(function(r){ r.checked = r.value === v; }); q('[data-emails]').hidden = v !== 'emails'; }
    el.querySelectorAll('[name=tpScope]').forEach(function(r){ r.addEventListener('change', function(){ setScope(scope()); if (scope() === 'emails') q('#tpEm').focus(); }); });
    // Chữ đang soạn của cả hai ngôn ngữ; ô trên màn hình chỉ hiện ngôn ngữ wl
    var txt = { name: { en: '', vi: '' }, desc: { en: '', vi: '' } }, wl = S.i18n.lang() === 'vi' ? 'vi' : 'en';
    function keep(){ txt.name[wl] = q('#tpN').value.trim(); txt.desc[wl] = q('#tpD').value.trim(); }
    function showLang(l){
      wl = l;
      q('#tpN').value = txt.name[l]; q('#tpD').value = txt.desc[l];
      var other = l === 'vi' ? 'en' : 'vi';
      el.querySelectorAll('[data-tl]').forEach(function(b){
        var k = b.getAttribute('data-tl');
        b.classList.toggle('on', k === l); b.setAttribute('aria-pressed', k === l);
        b.classList.toggle('has', !!(txt.name[k] || txt.desc[k]));
      });
      q('#tpN').placeholder = txt.name[other] || ''; q('#tpD').placeholder = txt.desc[other] || '';
      q('[data-lhint]').textContent = l === 'vi' ? t('Writing in Vietnamese. Left empty, the English text is shown.') : t('Writing in English. Left empty, the Vietnamese text is shown.');
    }
    el.querySelectorAll('[data-tl]').forEach(function(b){ b.onclick = function(){ keep(); showLang(b.getAttribute('data-tl')); q('#tpN').focus(); }; });
    ['#tpN', '#tpD'].forEach(function(s){ q(s).addEventListener('input', function(){ keep(); el.querySelector('[data-tl="' + wl + '"]').classList.toggle('has', !!(txt.name[wl] || txt.desc[wl])); }); });
    // Tác giả: tài khoản chủ luôn là "Lyra Everlyn" (Worker cũng ép); người khác kiểm tra ngay khi gõ
    var au = q('#tpAu');
    function auCheck(){
      var m = owner ? '' : S.tools.checkAuthor(au.value);
      q('[data-auhint]').textContent = owner ? t('Your account always publishes as {0}.', S.tools.OWNER_NAME) : m ? t(m) : t('Letters of one writing system, numbers, spaces and . \' _ -. A name that copies Lyra Everlyn is replaced by your Google name.');
      q('[data-auhint]').classList.toggle('bad', !!m);
      return m;
    }
    if (owner) { au.value = me.authorName || S.tools.OWNER_NAME; au.readOnly = true; }
    au.addEventListener('input', auCheck);

    function preview(){
      var r = resolveIcon(q('#tpIc').value, picked, pack && pack.files);
      if (r.big) {
        // Ảnh to (cỡ nào cũng được): thu nhỏ còn 128 px rồi vẽ lại
        var key = r.key;
        shrinkImg(r.big).then(function(d){ picked[key] = d; }, function(){ picked[key] = 'bad:'; }).then(preview);
        q('[data-icpv]').innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i>';
        return;
      }
      q('[data-icpv]').innerHTML = r.err ? '<i class="fa-solid fa-circle-question"></i>' : S.tools.iconHtml(r);
      q('[data-icpv]').classList.toggle('bad', !!r.err);
    }
    function fill(o){
      var set = function(sel, v){ if (v != null && v !== '') q(sel).value = v; };
      if (!preset) set('#tpId', o.id);
      set('#tpVer', o.version); set('#tpIc', o.icon); if (!owner) set('#tpAu', o.author);
      keep();
      var put = function(f, l, v){ if (v != null && v !== '') txt[f][l] = String(v).trim(); };
      put('name', 'en', o['name.en'] || o.name); put('name', 'vi', o['name.vi']); put('desc', 'en', o['desc.en'] || o.desc); put('desc', 'vi', o['desc.vi']);
      showLang(wl); auCheck();
      if (o.emails != null) q('#tpEm').value = o.emails.split(/[\s,;]+/).filter(Boolean).join('\n');
      if (o.roles != null || o.emails != null) setScope(scopeOf((o.roles || '').split(/[\s,]+/), q('#tpEm').value.trim()));
      preview();
    }
    // Cập nhật công cụ trên chợ: điền từ thông tin hiện có, tăng số phiên bản
    if (preset) {
      var bump = String(preset.version).split('.').map(Number); bump[2] = (bump[2] || 0) + 1;
      var icv = preset.icon;
      if (preset.iconImg) { icv = t('(current image)'); picked[icv] = preset.iconImg; }
      q('#tpId').value = preset.id;
      fill({ author: preset.author, version: bump.join('.'), 'name.en': preset.name && preset.name.en, 'name.vi': preset.name && preset.name.vi, 'desc.en': preset.desc && preset.desc.en, 'desc.vi': preset.desc && preset.desc.vi, icon: icv, roles: (preset.roles || []).join(','), emails: (preset.emails || []).join(',') });
    } else { if (!owner) au.value = me.name || ''; showLang(wl); auCheck(); preview(); }

    q('#tpIc').addEventListener('input', preview);
    q('[data-icpick]').onclick = function(){ q('#tpIcF').click(); };
    q('#tpIcF').addEventListener('change', function(){
      var f = this.files[0]; this.value = '';
      if (!f) return;
      var r = new FileReader();
      r.onload = function(){ picked[f.name] = String(r.result).replace(/^data:image\/vnd\.microsoft\.icon/, 'data:image/x-icon').replace(/^data:application\/octet-stream(?=;base64,)/, /\.ico$/i.test(f.name) ? 'data:image/x-icon' : 'data:application/octet-stream'); q('#tpIc').value = f.name; preview(); };
      r.readAsDataURL(f);
    });
    q('[data-clear]').onclick = function(){ publishPane(el, preset, done, unpublish); };
    if (q('[data-unpub]')) q('[data-unpub]').onclick = unpublish;
    q('[data-pick]').onclick = function(){ q('#tpDir').click(); };
    q('[data-saget]').onclick = function(){ S.toolKit.standalone().then(function(n){ S.ui.toast(t('Saved {0}.', n), 'ok'); }, function(e){ S.ui.toast(e.message, 'err'); }); };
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
        Object.keys(files).forEach(function(k){ delete picked[k]; }); // ảnh đã thu nhỏ của thư mục cũ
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
        // standalone.js: thiếu tệp, hoặc có mà trang đầu không nạp → nhắc kèm nút tải bản dự phòng
        var sa = pack.web ? pack.list.filter(function(p){ return /(^|\/)standalone\.js$/i.test(p); })[0] : null;
        var saMsg = !pack.web ? '' : !sa ? t('This tool has no js/standalone.js, so it will not work opened on its own, outside Studio. You can still publish it.') :
          String(files[pack.entry] || '').indexOf('standalone.js') < 0 ? t('{0} does not load standalone.js, so the tool will not work opened on its own. Add it right before app.js.', pack.entry) : '';
        q('[data-sa]').hidden = !saMsg;
        q('[data-satx]').textContent = saMsg;
        var man = pack.manifest && !pack.manifest._bad ? flatManifest(pack.manifest) : pack.web ? {} : readHeader(pack.firstJs);
        // Cập nhật: giữ phiên bản đã tăng nếu tool.json chưa tăng
        if (preset && man.version && !(newer(man.version, preset.version))) delete man.version;
        if (preset && man.id && man.id !== preset.id) S.ui.toast(t('tool.json says “{0}”, but you are updating “{1}”.', man.id, preset.id), 'err');
        // Icon: tệp icon ở gốc thư mục (cùng cấp README) được dùng, trừ khi tool.json đã chỉ một ảnh/HTML cụ thể
        var icf = rootIcon(files);
        if (icf && !(man.icon && !FA.test(man.icon))) man.icon = icf;
        fill(man);
        preview();
      });
    });
    q('[data-go]').onclick = function(){
      var v = function(id){ return q(id).value.trim(); }, er = q('#tpErr'), ic = resolveIcon(v('#tpIc'), picked, pack && pack.files), go = this;
      // Ảnh icon lớn: thu nhỏ trước rồi bấm lại
      if (ic.big) { go.disabled = true; shrinkImg(ic.big).then(function(d){ picked[ic.key] = d; go.disabled = false; preview(); go.onclick(); }, function(){ go.disabled = false; picked[ic.key] = 'bad:'; preview(); go.onclick(); }); return; }
      keep();
      var o = {
        id: v('#tpId'), version: v('#tpVer'), icon: ic.icon, iconImg: ic.iconImg,
        name: { en: txt.name.en, vi: txt.name.vi }, desc: { en: txt.desc.en, vi: txt.desc.vi }, author: v('#tpAu').normalize('NFC'),
        roles: { all: ['user', 'tester'], tester: ['tester'], admin: [], emails: [] }[scope()],
        emails: scope() === 'emails' ? v('#tpEm').split(/[\s,;]+/).filter(Boolean) : []
      };
      if (pack && pack.web) { o.entry = pack.entry; o.files = pack.files; }
      else { o.js = pack ? pack.js : ''; o.css = pack ? pack.css : ''; o.html = pack ? pack.html : {}; }
      var msg = !pack ? 'Choose the tool folder.' : !/^[a-z0-9][a-z0-9-]{1,39}$/.test(o.id) ? 'The id must be 2–40 characters: a-z, 0-9 and -.' :
        !/^\d+\.\d+\.\d+$/.test(o.version) ? 'The version must look like 1.0.0.' : preset && !newer(o.version, preset.version) ? t('The new version must be higher than v{0}.', preset.version) :
        !o.name.en && !o.name.vi ? 'Give the tool a name.' : scope() === 'emails' && !o.emails.length ? 'Add at least one account email.' : ic.err || auCheck() || '';
      if (!msg && pack.web) msg = pack.bad.length ? t('Rename these files (use a-z, 0-9, space, . _ - ( ) only): {0}', pack.bad.slice(0, 5).join(', ')) :
        pack.list.length > 300 ? 'A tool can have at most 300 files.' : pack.size > 5.5 * 1024 * 1024 ? 'The tool folder is too big (5.5 MB at most, images count about 1.3×).' : '';
      else if (!msg) msg = !o.js.trim() ? 'The folder has no index.html or .js file.' :
        o.js.indexOf("'" + o.id + "'") < 0 && o.js.indexOf('"' + o.id + '"') < 0 ? t('tool.js never mentions the id “{0}”. It must call Studio.tools.register({ id: \'{0}\', … }).', o.id) : '';
      if (msg) { er.textContent = t(msg); er.hidden = false; er.scrollIntoView({ block: 'nearest' }); return; }
      er.hidden = true;
      var b = this; b.disabled = true; b.firstChild.className = 'fa-solid fa-circle-notch fa-spin';
      S.toolHub.publish(o).then(function(){ S.ui.toast(t('Published “{0}” v{1}.', o.id, o.version), 'ok'); b.disabled = false; b.firstChild.className = 'fa-solid fa-upload'; if (done) done(o.id); },
        function(e){ S.ui.toast(t('Could not publish ({0}).', e.code || e.message), 'err'); b.disabled = false; b.firstChild.className = 'fa-solid fa-upload'; });
    };
  }
  //#endregion

  S.toolOptions = { open: function(){ S.toolManager.open(); }, publish: function(){ S.toolManager.open('publish'); }, publishPane: publishPane, accountMenu: accountMenu };
  S.auth.on(paintButton);
  S.i18n.on(paintButton);
  paintButton();
})(window.Studio = window.Studio || {});
