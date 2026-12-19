/**
 * <summary>
 * [Tool hub] Công cụ ẩn: chỉ tài khoản đã đăng nhập và có quyền (role / email, Worker kiểm tra trong D1) mới tải được.
 * - Mã công cụ KHÔNG nằm trong repo: Worker đọc R2 tools/&lt;id&gt;/bundle.json, mã hoá AES-GCM bằng khoá riêng của tài khoản + công cụ + phiên bản.
 * - "Tải công cụ" = lưu nguyên gói ĐÃ MÃ HOÁ vào IndexedDB 'everlyn-tools' (không phải thư mục dự án). Khoá không lưu trên máy:
 *   mỗi lần mở Studio (đã đăng nhập) POST /tools/keys → Worker chỉ trả khoá cho công cụ còn quyền → giải mã trong bộ nhớ rồi chạy.
 *   Hết quyền (Worker trả lời nhưng không có khoá) thì gói bị xoá. Mạng lỗi thì giữ gói, lần sau thử lại.
 * - Gói web (mặc định): cả thư mục công cụ như một trang web con (index.html + .css, .js, ảnh…), chạy trong iframe ở một tab
 *   (ToolFrameService.js). Menu Tools tự có dòng mở tab, không cần đăng ký.
 * - Gói kiểu cũ: mọi .js nối lại, mọi .css nối lại, các .html giữ theo tên tệp (S.tools.html / S.tools.template);
 *   CSS vào &lt;style data-tool&gt;, JS qua Blob URL, mã tự đăng ký menu bằng
 *   Studio.tools.register({ id, label: 'Tên' | { en, vi }, icon: 'fa-solid fa-…', run: function(){…} }).
 * - Đăng xuất: xoá mọi gói trên máy, gỡ công cụ khỏi menu + CSS; JS đã chạy chỉ hết hẳn khi tải lại trang.
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';
  var t = S.i18n.t;
  var DB = 'everlyn-tools', STORE = 'bundles', te = new TextEncoder(), td = new TextDecoder();
  var registry = [], loaded = {}, subs = [], bootP = null;

  //#region [Author] tên tác giả: ký tự hợp lệ, một hệ chữ, không mạo danh tác giả chủ
  var OWNER_NAME = 'Lyra Everlyn';
  // Chữ trông giống chữ Latin (Cyrillic, Greek…) và số kiểu leet → chữ Latin, để "Lуrа" hay "3verlyn" vẫn bị nhận ra
  var LOOK = { 'а':'a','е':'e','ё':'e','о':'o','р':'p','с':'c','у':'y','х':'x','к':'k','м':'m','т':'t','в':'b','н':'h','і':'i','ї':'i','ј':'j','ѕ':'s','ӏ':'l','ԁ':'d','ү':'y','ʏ':'y','ɪ':'i','ʟ':'l','ɴ':'n','ʀ':'r','ᴇ':'e','ᴠ':'v',
    'α':'a','ε':'e','ο':'o','ρ':'p','υ':'u','ν':'v','ι':'i','κ':'k','η':'n','γ':'y','λ':'l','τ':'t','χ':'x','ℓ':'l','ı':'i','ł':'l','ø':'o','đ':'d','ß':'ss',
    '0':'o','1':'l','2':'z','3':'e','4':'a','5':'s','6':'g','7':'t','8':'b','9':'g','|':'l','!':'i','@':'a','$':'s' };
  var SCRIPTS = [['latin', /\p{Script=Latin}/u], ['cyrillic', /\p{Script=Cyrillic}/u], ['greek', /\p{Script=Greek}/u], ['cjk', /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u],
    ['hangul', /\p{Script=Hangul}/u], ['thai', /\p{Script=Thai}/u], ['arabic', /\p{Script=Arabic}/u], ['hebrew', /\p{Script=Hebrew}/u], ['devanagari', /\p{Script=Devanagari}/u]];
  function lev(a, b){
    var p = [], i, j;
    for (j = 0; j <= b.length; j++) p[j] = j;
    for (i = 1; i <= a.length; i++) {
      var c = [i];
      for (j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      p = c;
    }
    return p[b.length];
  }
  var COMMON = /^(evelin|beverli|everli|severin|eveline|evelina)$/; // tên phổ biến na ná (Evelyn, Beverly…) vẫn được dùng
  /** <summary>Tên có giống "Lyra Everlyn" không (hoa thường, dấu, cắt bớt, thêm chữ, chữ trông giống, sai 1–2 chữ).</summary> */
  function looksOwner(name){
    var k = Array.from(String(name).toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '')).map(function(ch){ return LOOK[ch] || ch; }).join('').replace(/[^a-z]/g, '');
    if (!k) return false;
    var ky = k.replace(/[iy]/g, 'i'); // y ↔ i (Lira Everlin)
    if (ky.indexOf('lira') >= 0 || ky.indexOf('everlin') >= 0 || lev(ky, 'liraeverlin') <= 2) return true;
    for (var n = 6; n <= 8; n++) for (var s = 0; s + n <= ky.length; s++) { var w = ky.substr(s, n); if (lev(w, 'everlin') <= 1 && !COMMON.test(ky)) return true; }
    return false;
  }
  function checkAuthor(name){
    name = String(name || '').normalize('NFC').trim();
    if (!name) return 'Enter an author name.';
    if (Array.from(name).length > 40) return 'The author name can have at most 40 characters.';
    if (!/^[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:(?:[.'’_-] ?| )[\p{L}\p{M}\p{N}]+)*\.?$/u.test(name)) return 'The author name can only use letters, numbers, single spaces and . \' _ - between words.';
    var used = SCRIPTS.filter(function(x){ return x[1].test(name); });
    if (used.length > 1) return 'The author name must use one writing system only (do not mix, for example, Latin and Cyrillic letters).';
    if (looksOwner(name)) return 'This author name belongs to Lyra Everlyn. Please choose your own name.';
    return '';
  }
  //#endregion

  //#region [Registry] công cụ đã chạy đăng ký vào menu Tools
  var htmlOf = {};
  S.tools = {
    /**
     * <summary>Nội dung một tệp .html trong thư mục công cụ (đường dẫn tương đối, vd. 'PixelArtTool.html'). Không có thì ''.</summary>
     */
    html: function(id, name){ return (htmlOf[id] && htmlOf[id][name]) || ''; },
    /**
     * <summary>Tệp .html của công cụ đã điền: [[English text]] → chữ đã dịch theo ngôn ngữ giao diện (đã escape),
     * {{key}} → vars.key (HTML thô, công cụ tự escape nếu cần).</summary>
     */
    template: function(id, name, vars){
      vars = vars || {};
      // Gói thiếu tệp .html (thường do đăng khi Worker chưa cập nhật): hiện lời nhắc thay vì trang trống
      if (!S.tools.html(id, name)) {
        console.warn('[tools] ' + id + ': missing ' + name + ' in the tool package');
        return '<div class="tool-missing"><i class="fa-solid fa-triangle-exclamation"></i><p>' + S.ui.esc(t('This tool’s package has no {0}. Ask an admin to publish the tool folder again (with a higher version), then click Update in Tool options.', name)) + '</p></div>';
      }
      return S.tools.html(id, name)
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/\[\[([\s\S]+?)\]\]/g, function(m, k){ return S.ui.esc(t(k.trim())); })
        .replace(/\{\{\s*([\w.-]+)\s*\}\}/g, function(m, k){ return vars[k] == null ? '' : String(vars[k]); });
    },
    /**
     * <summary>HTML icon của công cụ: ảnh (info.iconImg = data URL .ico/.png/.svg, vẽ bằng &lt;img&gt; nên SVG không chạy được mã)
     * hoặc lớp Font Awesome (info.icon).</summary>
     */
    iconHtml: function(info, cls){
      if (info && /^data:image\//.test(info.iconImg || '')) return '<img class="' + (cls || '') + ' tool-img" src="' + S.ui.esc(info.iconImg) + '" alt="">';
      return '<i class="' + S.ui.esc((info && info.icon) || 'fa-solid fa-puzzle-piece') + '"></i>';
    },
    /**
     * <summary>Kiểm tra tên tác giả (giống hệt Worker; Worker là nơi quyết định, sai thì đặt lại về tên tài khoản Google).
     * Tên "Lyra Everlyn" chỉ dành cho tài khoản chủ (email nằm trong danh sách của Worker, Worker so bằng email đã băm).
     * → '' nếu được, hoặc câu lỗi tiếng Anh (dịch bằng t).</summary>
     */
    checkAuthor: checkAuthor,
    OWNER_NAME: OWNER_NAME,
    /** <summary>Mã công cụ ẩn gọi hàm này để có một dòng trong menu Tools.</summary> */
    register: function(o){
      if (!o || !o.id || typeof o.run !== 'function') return;
      registry = registry.filter(function(x){ return x.id !== o.id; }).concat(o);
      emit();
    },
    /**
     * <summary>Các dòng menu của công cụ ẩn đã tải: [{ label, icon, run }]. Mỗi công cụ đã cài luôn có một dòng (tên, icon
     * lấy từ thông tin lúc đăng), kể cả khi mã chưa gọi register hoặc bị lỗi: bấm vào thì báo lý do thay vì im lặng.</summary>
     */
    menuItems: function(){
      var vi = S.i18n.lang() === 'vi', pick = function(v, d){ return v && typeof v === 'object' ? (vi ? v.vi || v.en : v.en || v.vi) || d : v || d; };
      var ids = Object.keys(loaded);
      registry.forEach(function(o){ if (ids.indexOf(o.id) < 0) ids.push(o.id); });
      return ids.map(function(id){
        var o = registry.filter(function(x){ return x.id === id; })[0], m = loaded[id] || {}, info = m.info || {};
        var l = pick(o && o.label, pick(info.name, id)), icon = (o && o.icon) || info.iconImg || info.icon || 'fa-solid fa-puzzle-piece';
        return { id: id, label: l, icon: icon, run: function(){
          if (m.web) return S.toolFrame.open(id);
          if (m.error) return S.ui.toast(t('The tool “{0}” could not start: {1}', l, m.error), 'err');
          if (!o) return S.ui.toast(t('The tool “{0}” has no action. Its code must call Studio.tools.register({ id: \'{1}\', run }).', l, id), 'err');
          try { o.run(); } catch (e) { console.error(e); S.ui.toast(t('The tool “{0}” hit an error: {1}', l, e.message), 'err'); }
        } };
      });
    }
  };
  //#endregion

  //#region [DB]
  var dbp = null;
  function open(){
    return dbp || (dbp = new Promise(function(res, rej){
      var r = indexedDB.open(DB, 1);
      r.onupgradeneeded = function(){ r.result.createObjectStore(STORE, { keyPath: 'id' }); };
      r.onsuccess = function(){ res(r.result); };
      r.onerror = r.onblocked = function(){ dbp = null; rej(r.error || new Error('indexedDB')); };
    }));
  }
  function run(mode, fn){
    return open().then(function(db){
      return new Promise(function(res, rej){
        var tx = db.transaction(STORE, mode), req = fn(tx.objectStore(STORE));
        tx.oncomplete = function(){ res(req ? req.result : undefined); };
        tx.onerror = tx.onabort = function(){ rej(tx.error); };
      });
    });
  }
  /** <summary>Công cụ đã tải về máy: [{ id, version, info, owner }] (không kèm gói).</summary> */
  function installed(){
    var u = S.auth.user();
    return run('readonly', function(s){ return s.getAll(); }).then(function(list){
      return (list || []).filter(function(b){ return u && b.owner === u.id; }).map(function(b){ return { id: b.id, version: b.version, info: b.info }; });
    }).catch(function(){ return []; });
  }
  //#endregion

  //#region [Load]
  function unb64u(s){ s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Uint8Array.from(atob(s), function(c){ return c.charCodeAt(0); }); }

  /** <summary>Giải mã một gói bằng khoá Worker cấp (CryptoKey không xuất ra được) rồi chạy.</summary> */
  function decryptRun(b, rawKey){
    var info = b.info;
    return crypto.subtle.importKey('raw', unb64u(rawKey), 'AES-GCM', false, ['decrypt']).then(function(key){
      var u8 = new Uint8Array(b.data);
      return crypto.subtle.decrypt({ name: 'AES-GCM', iv: u8.slice(0, 12), additionalData: te.encode('tool/' + b.id + '/' + b.version) }, key, u8.slice(12));
    }).then(function(plain){
      var o = JSON.parse(td.decode(plain));
      execute(o, info);
    });
  }

  // Lỗi khi chạy mã công cụ (cú pháp, ném lỗi lúc nạp): ghi lại để dòng menu báo đúng lý do
  var blobOf = {};
  window.addEventListener('error', function(e){
    var id = blobOf[e.filename];
    if (id && loaded[id]) { loaded[id].error = e.message || 'error'; emit(); }
  });

  function execute(o, info){
    unload(o.id);
    if (o.entry && o.files) { // web con: không chạy gì trong trang chính, chỉ đăng ký tab
      loaded[o.id] = { version: o.version, info: info || { id: o.id, version: o.version }, web: true };
      S.toolFrame.register(o.id, o, loaded[o.id].info);
      emit();
      return;
    }
    htmlOf[o.id] = o.html || {};
    if (o.css) {
      var st = document.createElement('style');
      st.dataset.tool = o.id; st.textContent = o.css;
      document.head.appendChild(st);
    }
    var url = URL.createObjectURL(new Blob([o.js + '\n//# sourceURL=everlyn-tool-' + o.id + '.js\n'], { type: 'text/javascript' }));
    var sc = document.createElement('script');
    sc.dataset.tool = o.id; sc.src = url;
    blobOf[url] = o.id;
    sc.onload = sc.onerror = function(){ setTimeout(function(){ URL.revokeObjectURL(url); delete blobOf[url]; }, 0); sc.remove(); emit(); };
    loaded[o.id] = { version: o.version, info: info || { id: o.id, version: o.version } };
    document.head.appendChild(sc);
  }

  function unload(id){
    S.toolFrame.unregister(id);
    document.querySelectorAll('style[data-tool="' + id + '"]').forEach(function(el){ el.remove(); });
    registry = registry.filter(function(x){ return x.id !== id; });
    delete loaded[id];
    emit();
  }

  /** <summary>Mở Studio / vừa đăng nhập: xin khoá cho mọi công cụ đã tải rồi chạy chúng.</summary> */
  function boot(){
    if (!S.auth.user()) return Promise.resolve();
    return bootP || (bootP = run('readonly', function(s){ return s.getAll(); }).then(function(all){
      var u = S.auth.user();
      var mine = (all || []).filter(function(b){ return u && b.owner === u.id && !loaded[b.id]; });
      if (!mine.length) return;
      return S.auth.call('/tools/keys', { method: 'POST', body: { ids: mine.map(function(b){ return b.id + '@' + b.version; }) } })
        .then(function(r){ if (!r.ok) throw new Error('keys ' + r.status); return r.json(); })
        .then(function(j){
          var keys = j.keys || {};
          return Promise.all(mine.map(function(b){
            var k = keys[b.id + '@' + b.version];
            if (!k) return remove(b.id); // Worker trả lời mà không có khoá = hết quyền
            return decryptRun(b, k).catch(function(e){ console.error('tool', b.id, e); });
          }));
        });
    }).catch(function(e){ console.warn('tools boot', e); }).then(function(){ bootP = null; }));
  }
  //#endregion

  //#region [Hub] danh sách, tải, gỡ, đăng (admin)
  function jsonOrThrow(r){ return r.json().catch(function(){ return {}; }).then(function(j){ if (!r.ok) { var e = new Error(j.error || 'http_' + r.status); e.code = j.error; throw e; } return j; }); }

  /** <summary>GET /tools/list: công cụ tài khoản này được tải. → { tools, admin }.</summary> */
  function list(){ return S.auth.call('/tools/list').then(jsonOrThrow); }

  /** <summary>Tải (hoặc cập nhật) một công cụ: lưu gói đã mã hoá rồi chạy luôn.</summary> */
  function install(info){
    var u = S.auth.user();
    return S.auth.call('/tools/get?id=' + encodeURIComponent(info.id)).then(function(r){
      if (!r.ok) return jsonOrThrow(r);
      var tag = (r.headers.get('X-Ely-Tool') || '').split('@');
      return r.arrayBuffer().then(function(buf){
        var b = { id: info.id, version: tag[1] || info.version, info: info, owner: u.id, data: buf, at: Date.now() };
        return run('readwrite', function(s){ return s.put(b); }).then(function(){ return b; });
      });
    }).then(function(b){
      return S.auth.call('/tools/keys', { method: 'POST', body: { ids: [b.id + '@' + b.version] } }).then(jsonOrThrow).then(function(j){
        var k = (j.keys || {})[b.id + '@' + b.version];
        if (!k) throw new Error('no_key');
        return decryptRun(b, k);
      });
    }).then(function(){ emit(); });
  }

  function remove(id){
    unload(id);
    return run('readwrite', function(s){ return s.delete(id); }).then(emit, emit);
  }

  /** <summary>GET /tools/readme: README của công cụ trên chợ { en, vi, img }. Nhớ theo id@version trong phiên.</summary> */
  var readmes = {};
  function readme(id, version){
    var k = id + '@' + version;
    if (!readmes[k]) readmes[k] = S.auth.call('/tools/readme?id=' + encodeURIComponent(id)).then(jsonOrThrow).catch(function(e){ delete readmes[k]; throw e; });
    return readmes[k];
  }
  function publish(o){ return S.auth.call('/tools/publish', { method: 'POST', body: o }).then(jsonOrThrow); }
  function unpublish(id){ return S.auth.call('/tools/unpublish', { method: 'POST', body: { id: id } }).then(jsonOrThrow); }
  //#endregion

  function emit(){ subs.forEach(function(f){ try { f(); } catch (e) { console.error(e); } }); }

  S.toolHub = {
    list: list, readme: readme, installed: installed, install: install, remove: remove, publish: publish, unpublish: unpublish, boot: boot,
    /** <summary>Phiên bản đang chạy của một công cụ (undefined = chưa chạy).</summary> */
    loadedVersion: function(id){ return loaded[id] && loaded[id].version; },
    on: function(fn){ subs.push(fn); }
  };

  // Đăng xuất / đổi tài khoản: gỡ công cụ đang chạy; đăng nhập: chạy công cụ đã tải
  var lastUid = S.auth.user() ? S.auth.user().id : null;
  S.auth.on(function(u){
    var uid = u ? u.id : null;
    if (uid !== lastUid) {
      Object.keys(loaded).forEach(unload);
      if (!uid) run('readwrite', function(s){ return s.clear(); }).catch(function(){}); // đăng xuất: xoá mọi gói trên máy
      lastUid = uid;
    }
    if (u) boot();
  });
  setTimeout(boot, 2500);
})(window.Studio = window.Studio || {});
