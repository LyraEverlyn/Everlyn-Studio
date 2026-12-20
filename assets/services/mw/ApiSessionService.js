/**
 * <summary>
 * [API session] Phiên dữ liệu API Mini World với Worker everlyn-api:
 * - Vào app: màn hình load (#apiGate) chạy Turnstile ẩn, gửi vân tay trình duyệt + deviceId + ngôn ngữ tài liệu → POST /session.
 *   Worker trả token (giữ trong bộ nhớ, gửi bằng header Authorization; cookie HttpOnly đi kèm nếu trình duyệt cho) và khoá phiên.
 *   Khoá phiên nạp vào WebCrypto dạng non-extractable; byte khoá bị xoá ngay sau khi nạp.
 * - Một phiên = một ngôn ngữ tài liệu. Đổi ngôn ngữ phải tải lại app; Worker chặn đổi tiếp trong LANG_COOLDOWN (Settings hiện đồng hồ).
 * - fetch(list): tải nhiều fragment một lần (/api/batch, tối đa 16 mỗi lần), giải mã AES-GCM (AAD = "lang/fragment"), trả JSON.
 *   Dữ liệu chỉ nằm trong bộ nhớ, không ghi localStorage / IndexedDB. Phiên hết hạn thì tự xin phiên mới (Turnstile lại) một lần.
 * - deviceId ngẫu nhiên lưu ở localStorage (chỉ là mã thiết bị, không phải dữ liệu API).
 * - Dùng lại phiên khi tải lại trang: token + CryptoKey (non-extractable) lưu trong IndexedDB 'everlyn-api' đến gần hết hạn.
 *   Lần vào sau chỉ cần GET /api/manifest, không chạy Turnstile (nhanh hơn và ít lỗi hơn). Worker không nhận phiên cũ
 *   (401/403) thì xoá và xin phiên mới như thường. Không lưu dữ liệu API, chỉ lưu phiên.
 * © Lyra Everlyn. Code theo giấy phép MIT; dữ liệu API bảo lưu mọi quyền.
 * </summary>
 */
(function(S){
  'use strict';
  //#region [Config]
  /** <summary>Worker everlyn-api và Site key Turnstile (công khai).</summary> */
  var API = 'https://everlyn-api.lyraeverlyn.workers.dev';
  var SITE_KEY = '0x4AAAAAAGt9C492Yv7xHtoz';
  var TURNSTILE_JS = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  var DEVICE_LS = 'everlyn.device';
  var MAX_BATCH = 16, TIMEOUT = 30000, TS_TRIES = 3;
  /** <summary>Phiên đã lưu chỉ dùng lại khi còn hơn REUSE_MIN ms trước khi hết hạn.</summary> */
  var REUSE_MIN = 10 * 60 * 1000, CACHE_DB = 'everlyn-api', CACHE_ID = 'session';
  //#endregion

  var t = S.i18n.t, te = new TextEncoder(), td = new TextDecoder();
  /** <summary>Phiên hiện tại: { token, key: CryptoKey, lang, exp, maxFragments } (null = chưa có).</summary> */
  var sess = null, manifest = null, startP = null, lastError = null, cooldown = { lang: null, until: 0 };

  //#region [Helpers]
  function b64u(u8){ var s = ''; for (var i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function unb64u(s){ s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Uint8Array.from(atob(s), function(c){ return c.charCodeAt(0); }); }
  function docLang(){ return S.settings && S.settings.get('docsLang') === 'vi' ? 'vi' : 'en'; }
  function err(code, extra){ var e = new Error(code); e.code = code; if (extra) Object.assign(e, extra); return e; }

  /** <summary>Mã thiết bị ngẫu nhiên (giữ lâu dài để Worker tính cooldown đổi ngôn ngữ).</summary> */
  function deviceId(){
    var id = null;
    try { id = localStorage.getItem(DEVICE_LS); } catch (e) {}
    if (!id || !/^[A-Za-z0-9_-]{16,64}$/.test(id)) {
      id = b64u(crypto.getRandomValues(new Uint8Array(24)));
      try { localStorage.setItem(DEVICE_LS, id); } catch (e) {}
    }
    return id;
  }

  /** <summary>Vân tay phía client; Worker đối chiếu với User-Agent, Sec-CH-UA*, Accept-Language, múi giờ của request.</summary> */
  function fingerprint(){
    var ud = navigator.userAgentData;
    return {
      ua: navigator.userAgent,
      brands: ud && ud.brands ? ud.brands.map(function(b){ return { brand: b.brand, version: b.version }; }) : [],
      platform: ud ? ud.platform : '',
      mobile: ud ? !!ud.mobile : false,
      tz: (Intl.DateTimeFormat().resolvedOptions().timeZone) || '',
      lang: navigator.language || '',
      screen: [screen.width, screen.height, window.devicePixelRatio || 1].join('x')
    };
  }

  function call(path, init){
    init = init || {};
    var h = Object.assign({}, init.headers || {});
    if (sess) h.Authorization = 'Bearer ' + sess.token;
    return fetch(API + path, { method: init.method || 'GET', body: init.body, headers: h, credentials: 'include', cache: 'no-store', referrerPolicy: 'strict-origin' });
  }
  function jsonOf(r){ return r.json().catch(function(){ return {}; }); }
  //#endregion

  //#region [Session cache] IndexedDB: { token, key: CryptoKey, lang, exp, maxFragments }
  var dbP = null;
  /** <summary>Mở DB lưu phiên (lỗi / trình duyệt chặn → null, coi như không có cache).</summary> */
  function cacheDb(){
    return dbP || (dbP = new Promise(function(res){
      try {
        var r = indexedDB.open(CACHE_DB, 1);
        r.onupgradeneeded = function(){ r.result.createObjectStore('kv'); };
        r.onsuccess = function(){ res(r.result); };
        r.onerror = r.onblocked = function(){ res(null); };
      } catch (e) { res(null); }
    }));
  }
  function cacheOp(mode, fn){
    return cacheDb().then(function(db){
      if (!db) return null;
      return new Promise(function(res){
        try {
          var q = fn(db.transaction('kv', mode).objectStore('kv'));
          q.onsuccess = function(){ res(q.result || null); };
          q.onerror = function(){ res(null); };
        } catch (e) { res(null); }
      });
    });
  }
  /** <summary>Phiên đã lưu còn dùng được cho ngôn ngữ lang (null = không có).</summary> */
  function cacheGet(lang){
    return cacheOp('readonly', function(st){ return st.get(CACHE_ID); }).then(function(c){
      return c && c.token && c.key && c.lang === lang && c.exp - Date.now() > REUSE_MIN ? c : null;
    });
  }
  function cacheSet(s){ return cacheOp('readwrite', function(st){ return st.put(s, CACHE_ID); }); }
  function cacheDrop(){ return cacheOp('readwrite', function(st){ return st.delete(CACHE_ID); }); }
  //#endregion

  //#region [Turnstile]
  var tsP = null, widget = null;
  /** <summary>Huỷ lần lấy token đang chạy (người dùng bấm vào app không chờ). null = không có lần nào đang chạy.</summary> */
  var cancelTs = null;
  function turnstileLib(){
    return tsP || (tsP = new Promise(function(res, rej){
      if (window.turnstile) return res(window.turnstile);
      var s = document.createElement('script');
      s.src = TURNSTILE_JS; s.async = true;
      s.onload = function(){ window.turnstile ? res(window.turnstile) : rej(err('turnstile_load')); };
      s.onerror = function(){ tsP = null; rej(err('turnstile_load')); };
      document.head.appendChild(s);
    }));
  }

  /** <summary>Lấy một token Turnstile (widget ẩn, tự giải).</summary> */
  function turnstileToken(){
    return turnstileLib().then(function(ts){
      return new Promise(function(res, rej){
        // Màn hình load còn hiện: ô kiểm tra nằm ngay trên đó; đã vào app (xin lại phiên): ô nổi ở góc phải dưới
        var onGate = !gateDone && document.getElementById('agTs');
        var box = onGate || document.getElementById('apiTs');
        if (!box) { box = document.createElement('div'); box.id = 'apiTs'; box.className = 'api-ts'; document.body.appendChild(box); }
        if (widget != null) { try { ts.remove(widget); } catch (e) {} widget = null; }
        box.innerHTML = '';
        // Hết giờ chỉ tính khi đang tự kiểm tra; lúc chờ người dùng bấm thì không. Lỗi lẻ (hay gặp ở lần vào đầu tiên)
        // thì để Turnstile tự thử lại, quá TS_TRIES lần mới báo lỗi.
        var timer = 0, fails = 0;
        function arm(){ clearTimeout(timer); timer = setTimeout(function(){ done(); rej(err('turnstile_timeout')); }, TIMEOUT); }
        arm();
        cancelTs = function(){ done(); rej(err('skipped')); };
        function done(){ cancelTs = null; clearTimeout(timer); box.classList.remove('ask'); setTimeout(function(){ if (widget != null) { try { ts.remove(widget); } catch (e) {} widget = null; } }, 0); }
        // Widget Managed + appearance interaction-only: thường tự qua, không hiện gì; chỉ khi Cloudflare chưa chắc
        // mới hiện ô "Tôi là người" để bấm. Lúc đó chờ người dùng, không tính hết giờ.
        widget = ts.render(box, {
          sitekey: SITE_KEY, action: 'session', 'refresh-expired': 'never', appearance: 'interaction-only', retry: 'never',
          language: S.settings && S.settings.get('uiLang') === 'vi' ? 'vi' : 'en',
          'before-interactive-callback': function(){
            clearTimeout(timer); box.classList.add('ask'); asking = true;
            if (onGate) { var m = document.querySelector('#apiGate .ag-msg'); if (m) m.textContent = t('Tick the box below to continue.'); var sp = document.querySelector('#apiGate .ag-spin'); if (sp) sp.hidden = true; }
            else S.ui.toast(t('Tick the box to keep the Mini World docs loading.'));
          },
          callback: function(tok){ done(); res(tok); },
          'error-callback': function(code){
            console.warn('[api-session] turnstile error', code);
            if (++fails < TS_TRIES) { box.classList.remove('ask'); arm(); setTimeout(function(){ try { ts.reset(widget); } catch (e) {} }, 1500); return true; }
            done(); rej(err('turnstile', { tsCode: code })); return true;
          },
          'unsupported-callback': function(){ done(); rej(err('turnstile_unsupported')); }
        });
      });
    });
  }
  //#endregion

  //#region [Session]
  /**
   * <summary>Xin phiên mới cho ngôn ngữ lang. Bị cooldown đổi ngôn ngữ thì lỗi code 'lang_cooldown' kèm { lang, retryAfter }.</summary>
   */
  function open(lang){
    return turnstileToken().then(function(tok){
      return fetch(API + '/session', {
        method: 'POST', credentials: 'include', cache: 'no-store', referrerPolicy: 'strict-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ turnstileToken: tok, deviceId: deviceId(), lang: lang, fp: fingerprint() })
      });
    }).then(function(r){
      return jsonOf(r).then(function(j){
        if (r.status === 429 && j.error === 'lang_cooldown') {
          cooldown = { lang: j.lang, until: Date.now() + j.retryAfter * 1000 };
          throw err('lang_cooldown', { lang: j.lang, retryAfter: j.retryAfter });
        }
        if (!r.ok) throw err(j.error || 'http_' + r.status);
        var raw = unb64u(j.key);
        return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']).then(function(key){
          raw.fill(0);
          sess = { token: j.token, key: key, lang: j.lang, exp: j.exp * 1000, maxFragments: j.maxFragments };
          cacheSet(sess);
          cooldown = { lang: j.lang, until: Math.max(cooldown.lang === j.lang ? cooldown.until : 0, 0) };
          return sess;
        });
      });
    });
  }

  /** <summary>Danh sách fragment của phiên (tên, tầng, tên module/hàm; không có nội dung).</summary> */
  function loadManifest(){
    return call('/api/manifest').then(function(r){
      return jsonOf(r).then(function(j){ if (!r.ok) throw err(j.error || 'http_' + r.status, { status: r.status }); manifest = j; return j; });
    });
  }

  /**
   * <summary>Mở phiên theo ngôn ngữ tài liệu. Nếu thiết bị còn đang trong cooldown với ngôn ngữ khác, chuyển cài đặt về
   * ngôn ngữ đang khoá và mở lại (người dùng được báo thời gian còn lại).</summary>
   */
  function start(){
    if (startP) return startP;
    gate('busy');
    startP = resume(docLang()).then(function(ok){
      if (ok) return;
      return open(docLang()).catch(function(e){
        if (e.code !== 'lang_cooldown' || !e.lang || e.lang === docLang()) throw e;
        if (S.settings) S.settings.set('docsLang', e.lang);
        S.ui.toast(t('Docs language stays {0} for {1} more. You can switch again after that.', e.lang === 'vi' ? 'Tiếng Việt' : 'English', clock(e.retryAfter)));
        return resume(e.lang).then(function(ok2){ if (!ok2) return open(e.lang); });
      }).then(loadManifest);
    }).then(function(){
      lastError = null; gate(null); return api;
    }, function(e){
      startP = null; sess = null; lastError = e;
      console.warn('[api-session]', e && (e.code || e.message));
      if (!(e && e.code === 'skipped')) gate('fail', e); // bỏ qua màn hình load: lần mở dự án sau sẽ thử lại, ô kiểm tra hiện ở góc
      throw e;
    });
    return startP;
  }

  /**
   * <summary>Dùng lại phiên đã lưu của ngôn ngữ lang: nạp manifest bằng token cũ. Được → true (đã có manifest);
   * không có phiên / Worker từ chối → false (đã xoá phiên lưu). Lỗi mạng thì ném ra như bình thường.</summary>
   */
  function resume(lang){
    return cacheGet(lang).then(function(c){
      if (!c) return false;
      sess = c;
      return loadManifest().then(function(){ return true; }, function(e){
        sess = null;
        if (e && (e.status === 401 || e.status === 403)) { return cacheDrop().then(function(){ return false; }); }
        // lỗi mạng / Worker tạm hỏng: thử phiên mới luôn, không bắt người dùng chờ lại
        return false;
      });
    });
  }

  /** <summary>Phiên hết hạn / Worker không nhận token: xin phiên mới cùng ngôn ngữ (một lần).</summary> */
  function renew(){
    var lang = sess ? sess.lang : docLang();
    sess = null; startP = null; cacheDrop();
    return (startP = open(lang).then(loadManifest).then(function(){ return api; }, function(e){ startP = null; throw e; }));
  }
  //#endregion

  //#region [Data]
  function decrypt(id, bytes){
    return crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12), additionalData: te.encode(id) }, sess.key, bytes.slice(12))
      .then(function(p){ return JSON.parse(td.decode(p)); });
  }

  /** <summary>Đọc khối ELB1: "ELB1" | u8 số mục | { u8 độ dài id | id | u32 độ dài | IV + bản mã }.</summary> */
  function unpack(buf){
    var u = new Uint8Array(buf), dv = new DataView(buf), out = [];
    if (td.decode(u.subarray(0, 4)) !== 'ELB1') throw err('format');
    var n = u[4], o = 5;
    for (var i = 0; i < n; i++) {
      var il = u[o++], id = td.decode(u.subarray(o, o + il)); o += il;
      var len = dv.getUint32(o); o += 4;
      out.push({ id: id, bytes: u.slice(o, o + len) }); o += len;
    }
    return out;
  }

  function batch(list, retried){
    return call('/api/batch?f=' + list.map(encodeURIComponent).join(',')).then(function(r){
      if (r.status === 401 && !retried) return renew().then(function(){ return batch(list, true); });
      if (!r.ok) return jsonOf(r).then(function(j){ throw err(j.error || 'http_' + r.status, { status: r.status }); });
      return r.arrayBuffer().then(function(b){
        return Promise.all(unpack(b).map(function(it){ return decrypt(it.id, it.bytes).then(function(o){ return [it.id, o]; }); }));
      });
    });
  }

  /**
   * <summary>Tải và giải mã các fragment (tên không kèm ngôn ngữ, vd "core", "modules/Actor").</summary>
   * <returns>Promise { "lang/fragment": JSON }.</returns>
   */
  function fetchFragments(list){
    return start().then(function(){
      var groups = [];
      for (var i = 0; i < list.length; i += MAX_BATCH) groups.push(list.slice(i, i + MAX_BATCH));
      // tuần tự: Worker ghi bộ đếm của phiên mỗi lần, gửi song song dễ đếm lệch
      return groups.reduce(function(p, g){
        return p.then(function(acc){ return batch(g).then(function(rs){ rs.forEach(function(x){ acc[x[0]] = x[1]; }); return acc; }); });
      }, Promise.resolve({}));
    });
  }

  /** <summary>Trạng thái phiên + cooldown từ Worker (cho Settings).</summary> */
  function status(){
    var q = sess ? '' : '?device=' + encodeURIComponent(deviceId());
    return call('/session/status' + q).then(jsonOf).then(function(j){
      if (j && j.cooldown && j.cooldown.lang) cooldown = { lang: j.cooldown.lang, until: Date.now() + (j.cooldown.remaining || 0) * 1000 };
      return j;
    });
  }
  //#endregion

  //#region [Gate] Màn hình load
  function clock(sec){ sec = Math.max(0, Math.ceil(sec)); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); }

  var MSG = {
    turnstile: 'The security check did not pass. Try again, or turn off extensions that block challenges.cloudflare.com.',
    turnstile_load: 'Could not reach the security check (challenges.cloudflare.com). Check your connection or ad blocker.',
    turnstile_timeout: 'The security check took too long. Check your connection and try again.',
    turnstile_unsupported: 'This browser cannot run the security check. Try an up-to-date Chrome, Edge or Brave.',
    fingerprint: 'Your browser sent mismatched details (often a user-agent switcher extension). Turn it off and try again.',
    origin: 'This copy of Everlyn Studio cannot load the Mini World docs.',
    quota: 'This session reached its docs limit. Reload Studio later to get a new one.'
  };
  function message(e){
    var c = e && e.code;
    if (MSG[c]) return t(MSG[c]) + (e.tsCode ? ' (' + e.tsCode + ')' : '');
    if (c === 'lang_cooldown') return t('You switched docs language recently. Try again in {0}.', clock(e.retryAfter || 0));
    return t('Could not load the Mini World docs. Check your connection and try again.') + (c ? ' (' + c + ')' : '');
  }

  var gateDone = false, asking = false, slowTimer = 0;
  /** <summary>Chờ quá SLOW ms mà chưa xong (và không phải đang chờ bấm ô kiểm tra): hiện nút vào app không chờ.</summary> */
  var SLOW = 8000;
  /** <summary>mode: 'busy' (đang kết nối), 'fail' (lỗi + nút), null (ẩn hẳn).</summary> */
  function gate(mode, e){
    var g = document.getElementById('apiGate');
    if (!g) return;
    clearTimeout(slowTimer);
    if (!mode) { gateDone = true; g.classList.add('out'); setTimeout(function(){ g.hidden = true; }, 260); return; }
    if (gateDone) { // đã vào app: lỗi về sau chỉ báo bằng toast
      if (mode === 'fail') S.ui.toast(message(e), 'err');
      return;
    }
    g.hidden = false; g.classList.remove('out');
    g.querySelector('.ag-msg').textContent = mode === 'busy' ? t('Loading Studio…') : message(e);
    g.querySelector('.ag-spin').hidden = mode !== 'busy';
    g.querySelector('.ag-btns').hidden = mode !== 'fail';
    g.querySelector('[data-ag=retry]').hidden = false;
    g.classList.toggle('fail', mode === 'fail');
    if (mode === 'busy') {
      asking = false;
      slowTimer = setTimeout(function(){
        if (gateDone || asking || g.classList.contains('fail')) return;
        g.querySelector('[data-ag=retry]').hidden = true;
        g.querySelector('.ag-btns').hidden = false;
      }, SLOW);
    }
  }

  function wireGate(){
    var g = document.getElementById('apiGate');
    if (!g) return;
    g.querySelector('[data-ag=retry]').onclick = function(){ start().catch(function(){}); };
    g.querySelector('[data-ag=skip]').onclick = function(){
      var c = cancelTs; gate(null);
      if (c) c(); // đang chờ Turnstile trên màn hình load: huỷ, lần sau làm lại với ô ở góc
    };
  }
  //#endregion

  var api = {
    start: start, fetch: fetchFragments, status: status,
    /** <summary>Manifest của phiên (null = chưa có): { lang, fragments, tiers: {common, rare}, names: {lang: {modules}}, maxFragments }.</summary> */
    manifest: function(){ return manifest; },
    /** <summary>Ngôn ngữ của phiên đang mở (null = chưa có phiên).</summary> */
    lang: function(){ return sess ? sess.lang : null; },
    /** <summary>Cooldown đổi ngôn ngữ: { lang: ngôn ngữ đang khoá, remaining: giây còn lại }.</summary> */
    cooldown: function(){ return { lang: cooldown.lang, remaining: Math.max(0, Math.ceil((cooldown.until - Date.now()) / 1000)) }; },
    clock: clock,
    /** <summary>Gọi Worker kèm token phiên (dùng chung cho đăng nhập / công cụ ẩn, AuthService.js).</summary> */
    call: call, base: API, deviceId: deviceId,
    error: function(){ return lastError; },
    message: message
  };
  S.apiSession = api;

  wireGate();
  start().catch(function(){});
})(window.Studio = window.Studio || {});
