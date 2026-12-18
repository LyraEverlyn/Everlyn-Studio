/**
 * <summary>
 * [Tool hub] Công cụ ẩn: chỉ tài khoản đã đăng nhập và có quyền (role / email, Worker kiểm tra trong D1) mới tải được.
 * - Mã công cụ KHÔNG nằm trong repo: Worker đọc R2 tools/&lt;id&gt;/bundle.json, mã hoá AES-GCM bằng khoá riêng của tài khoản + công cụ + phiên bản.
 * - "Tải công cụ" = lưu nguyên gói ĐÃ MÃ HOÁ vào IndexedDB 'everlyn-tools' (không phải thư mục dự án). Khoá không lưu trên máy:
 *   mỗi lần mở Studio (đã đăng nhập) POST /tools/keys → Worker chỉ trả khoá cho công cụ còn quyền → giải mã trong bộ nhớ rồi chạy.
 *   Hết quyền (Worker trả lời nhưng không có khoá) thì gói bị xoá. Mạng lỗi thì giữ gói, lần sau thử lại.
 * - Chạy: CSS vào &lt;style data-tool&gt;, JS qua Blob URL. Mã công cụ tự đăng ký vào menu Tools bằng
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

  //#region [Registry] công cụ đã chạy đăng ký vào menu Tools
  S.tools = {
    /** <summary>Mã công cụ ẩn gọi hàm này để có một dòng trong menu Tools.</summary> */
    register: function(o){
      if (!o || !o.id || typeof o.run !== 'function') return;
      registry = registry.filter(function(x){ return x.id !== o.id; }).concat(o);
      emit();
    },
    /** <summary>Các dòng menu của công cụ ẩn đang chạy: [{ label, icon, run }].</summary> */
    menuItems: function(){
      var vi = S.i18n.lang() === 'vi';
      return registry.map(function(o){
        var l = typeof o.label === 'object' && o.label ? (vi ? o.label.vi || o.label.en : o.label.en || o.label.vi) : o.label || o.id;
        return { label: l, icon: o.icon || 'fa-solid fa-puzzle-piece', run: function(){ try { o.run(); } catch (e) { console.error(e); S.ui.toast(t('The tool “{0}” hit an error.', l), 'err'); } } };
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
    return crypto.subtle.importKey('raw', unb64u(rawKey), 'AES-GCM', false, ['decrypt']).then(function(key){
      var u8 = new Uint8Array(b.data);
      return crypto.subtle.decrypt({ name: 'AES-GCM', iv: u8.slice(0, 12), additionalData: te.encode('tool/' + b.id + '/' + b.version) }, key, u8.slice(12));
    }).then(function(plain){
      var o = JSON.parse(td.decode(plain));
      execute(o);
    });
  }

  function execute(o){
    unload(o.id);
    if (o.css) {
      var st = document.createElement('style');
      st.dataset.tool = o.id; st.textContent = o.css;
      document.head.appendChild(st);
    }
    var url = URL.createObjectURL(new Blob([o.js + '\n//# sourceURL=everlyn-tool-' + o.id + '.js\n'], { type: 'text/javascript' }));
    var sc = document.createElement('script');
    sc.dataset.tool = o.id; sc.src = url;
    sc.onload = sc.onerror = function(){ URL.revokeObjectURL(url); sc.remove(); };
    document.head.appendChild(sc);
    loaded[o.id] = o.version;
  }

  function unload(id){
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

  function publish(o){ return S.auth.call('/tools/publish', { method: 'POST', body: o }).then(jsonOrThrow); }
  function unpublish(id){ return S.auth.call('/tools/unpublish', { method: 'POST', body: { id: id } }).then(jsonOrThrow); }
  /** <summary>(admin) Danh sách tài khoản đã đăng nhập, q = tìm theo email / tên. → { users, me }.</summary> */
  function users(q){ return S.auth.call('/users/list?q=' + encodeURIComponent(q || '')).then(jsonOrThrow); }
  /** <summary>(admin) Đổi role một tài khoản: 'user' | 'tester' | 'admin'.</summary> */
  function setRole(id, role){ return S.auth.call('/users/role', { method: 'POST', body: { id: id, role: role } }).then(jsonOrThrow); }
  //#endregion

  function emit(){ subs.forEach(function(f){ try { f(); } catch (e) { console.error(e); } }); }

  S.toolHub = {
    list: list, installed: installed, install: install, remove: remove, publish: publish, unpublish: unpublish, users: users, setRole: setRole, boot: boot,
    /** <summary>Phiên bản đang chạy của một công cụ (undefined = chưa chạy).</summary> */
    loadedVersion: function(id){ return loaded[id]; },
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
