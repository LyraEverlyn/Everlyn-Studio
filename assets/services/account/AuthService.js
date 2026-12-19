/**
 * <summary>
 * [Auth] Đăng nhập bằng Google (không bắt buộc). Worker everlyn-api làm hết phần OAuth, client secret không bao giờ tới trình duyệt:
 * - signIn(): POST /auth/begin (kèm phiên API đã qua Turnstile) → { state, url }. Web: mở url trong popup (mở trống ngay lúc bấm để
 *   không bị chặn popup, rồi mới gán địa chỉ). Bản .exe: window.open(url) → Electron mở trình duyệt mặc định của Windows
 *   (Google chặn đăng nhập trong cửa sổ nhúng). Sau đó hỏi POST /auth/poll mỗi 1,5 giây tới khi có token (tối đa 10 phút, Hủy được).
 * - Token đăng nhập (ký HMAC, 30 ngày, gắn với deviceId) + hồ sơ { id, name, email, avtUrl, role } lưu ở localStorage 'everlyn.auth'.
 *   Mở Studio: GET /auth/me để lấy role mới nhất (đổi role trong D1 là có hiệu lực); 401 = token hết hạn / bị thu hồi → đăng xuất.
 * - Gọi Worker kèm đăng nhập: S.auth.call(path, init) thêm header X-Ely-Auth + X-Ely-Device.
 * - S.auth.on(fn): báo khi đăng nhập / đăng xuất / hồ sơ đổi (nút tài khoản, công cụ ẩn).
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';
  var t = S.i18n.t, esc = S.ui.esc;
  var LS = 'everlyn.auth', POLL_MS = 1500, POLL_MAX = 10 * 60 * 1000;
  var cur = null, subs = [], flow = null;

  //#region [State]
  function load(){
    try { var v = JSON.parse(localStorage.getItem(LS) || 'null'); if (v && v.token && v.user) return v; } catch (e) {}
    return null;
  }
  function save(v){
    cur = v;
    try { if (v) localStorage.setItem(LS, JSON.stringify(v)); else localStorage.removeItem(LS); } catch (e) {}
    subs.forEach(function(f){ try { f(cur ? cur.user : null); } catch (e) { console.error(e); } });
  }
  function api(){ return S.apiSession; }
  function err(code){ var e = new Error(code); e.code = code; return e; }
  //#endregion

  //#region [Call]
  /**
   * <summary>Gọi Worker kèm token đăng nhập. 401 = phiên đăng nhập không còn hợp lệ → tự đăng xuất trên máy.</summary>
   * <param name="path">vd. '/tools/list'.</param>
   * <param name="init">{ method, body (object = gửi JSON) }.</param>
   */
  function call(path, init){
    init = init || {};
    if (!cur) return Promise.reject(err('auth'));
    var h = { 'X-Ely-Auth': cur.token, 'X-Ely-Device': api().deviceId() }, body = init.body;
    if (body && typeof body === 'object') { h['Content-Type'] = 'application/json'; body = JSON.stringify(body); }
    return fetch(api().base + path, { method: init.method || 'GET', headers: h, body: body, cache: 'no-store', referrerPolicy: 'strict-origin' })
      .then(function(r){
        if (r.status === 401) { save(null); throw err('auth'); }
        return r;
      });
  }
  function jsonOf(r){ return r.json().catch(function(){ return {}; }); }
  //#endregion

  //#region [Sign in]
  /** <summary>Bắt đầu đăng nhập. Trả Promise&lt;user|null&gt; (null = huỷ).</summary> */
  function signIn(){
    if (flow) { flow.reopen(); return flow.p; }
    var desk = !!window.everlynDesktop;
    // Web: mở popup NGAY trong lúc bấm (sau await sẽ bị chặn), gán địa chỉ khi Worker trả về
    var pop = desk ? null : window.open('', 'everlyn-login', 'width=500,height=650,left=' + Math.max(0, (screen.width - 500) / 2) + ',top=' + Math.max(0, (screen.height - 650) / 2));
    if (pop) try { pop.document.title = 'Everlyn Studio'; pop.document.body.style.cssText = 'background:#14162E'; } catch (e) {}
    var f = flow = { url: '', stop: false };
    f.reopen = function(){
      if (!f.url) return;
      if (!desk && pop && !pop.closed) { try { pop.focus(); } catch (e) {} return; }
      pop = window.open(f.url, desk ? '_blank' : 'everlyn-login', desk ? '' : 'width=500,height=650');
    };
    f.p = begin(true).then(function(r){
      f.url = r.url;
      if (desk) window.open(r.url, '_blank');
      else if (pop && !pop.closed) pop.location.href = r.url;
      waiting(f, desk, !desk && !pop);
      return poll(f, r.state);
    }).then(function(res){
      done(f);
      if (pop && !pop.closed) try { pop.close(); } catch (e) {}
      if (!res) return null;
      save({ token: res.token, user: res.user });
      S.ui.toast(t('Signed in as {0}.', res.user.name), 'ok');
      return res.user;
    }, function(e){
      done(f);
      if (pop && !pop.closed) try { pop.close(); } catch (x) {}
      S.ui.toast(message(e), 'err');
      return null;
    });
    return f.p;
  }

  /** <summary>POST /auth/begin. Phiên API hết hạn thì xin phiên mới một lần rồi thử lại.</summary> */
  function begin(retry){
    return api().call('/auth/begin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ deviceId: api().deviceId(), lang: S.i18n.lang ? S.i18n.lang() : 'en' }) })
      .then(function(r){
        if (r.status === 401 && retry) return api().start().then(function(){ return begin(false); });
        return jsonOf(r).then(function(j){
          if (!r.ok || !j.url) throw err(j.error || 'http_' + r.status);
          return j;
        });
      }, function(){ throw err('network'); });
  }

  function poll(f, state){
    var until = Date.now() + POLL_MAX;
    return new Promise(function(res, rej){
      (function tick(){
        if (f.stop) return res(null);
        if (Date.now() > until) return rej(err('expired'));
        fetch(api().base + '/auth/poll', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ state: state, deviceId: api().deviceId() }), cache: 'no-store' })
          .then(function(r){ return jsonOf(r).then(function(j){ return { r: r, j: j }; }); })
          .then(function(x){
            if (f.stop) return res(null);
            if (x.r.ok && x.j.token) return res(x.j);
            if (x.r.ok && x.j.pending) return setTimeout(tick, POLL_MS);
            if (x.j.error === 'denied') return res(null);
            rej(err(x.j.error || 'http_' + x.r.status));
          }, function(){ if (!f.stop) setTimeout(tick, POLL_MS * 2); }); // mạng chập chờn: thử lại
      })();
    });
  }

  /** <summary>Hộp "Đang chờ bạn đăng nhập…" (Hủy, Mở lại trang đăng nhập).</summary> */
  function waiting(f, desk, blocked){
    var where = desk ? t('Finish signing in to Google in the browser window that just opened.') : blocked
      ? t('Your browser blocked the sign-in window. Click “Open sign-in page”.') : t('Finish signing in to Google in the pop-up window.');
    S.ui.dialog({
      title: 'Sign in with Google',
      html: '<div class="acc-wait"><i class="fa-solid fa-circle-notch fa-spin"></i><p>' + esc(where) + '</p></div>',
      extra: { x: 'reopen', label: 'Open sign-in page' }
    }).then(function(v){
      if (f.stop || flow !== f) return;
      if (v === 'reopen') { f.reopen(); waiting(f, desk, false); return; }
      f.stop = true; done(f); // Đóng / Esc = huỷ
    });
  }
  function done(f){
    if (flow === f) flow = null;
    if (!f.closed) { f.closed = true; f.stop = true; if (document.querySelector('#dlg .acc-wait')) S.ui.closeDialog(); }
  }

  function message(e){
    var c = e && e.code || 'error';
    var M = {
      network: 'Could not reach Everlyn Studio’s server. Check your connection and try again.',
      auth_off: 'Signing in is not available yet.',
      session: 'Studio could not verify this browser. Reload Studio and try again.',
      expired: 'The sign-in took too long. Please try again.',
      email: 'This Google account’s email is not verified.',
      device: 'The sign-in was started on another device. Please try again.'
    };
    return M[c] ? t(M[c]) : t('Could not sign in ({0}).', c);
  }
  //#endregion

  //#region [Sign out + refresh]
  function signOut(){
    if (!cur) return Promise.resolve();
    var p = call('/auth/logout', { method: 'POST' }).catch(function(){});
    save(null);
    S.ui.toast(t('Signed out.'));
    return p;
  }

  /** <summary>Lấy hồ sơ + role mới nhất từ Worker (mở Studio, mở hộp Tùy chọn công cụ).</summary> */
  function refresh(){
    if (!cur) return Promise.resolve(null);
    return call('/auth/me').then(jsonOf).then(function(j){
      if (j && j.user && cur) {
        var changed = JSON.stringify(j.user) !== JSON.stringify(cur.user);
        cur.user = j.user;
        if (changed) save(cur);
      }
      return cur ? cur.user : null;
    }, function(){ return cur ? cur.user : null; }); // mạng lỗi: giữ hồ sơ cũ
  }
  //#endregion

  cur = load();
  S.auth = {
    signIn: signIn, signOut: signOut, refresh: refresh, call: call,
    /** <summary>Hồ sơ { id, name, email, avtUrl, role } hoặc null.</summary> */
    user: function(){ return cur ? cur.user : null; },
    role: function(){ return cur ? cur.user.role : null; },
    busy: function(){ return !!flow; },
    on: function(fn){ subs.push(fn); }
  };
  if (cur) setTimeout(refresh, 1500);
})(window.Studio = window.Studio || {});
