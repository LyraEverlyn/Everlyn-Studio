/**
 * <summary>
 * [Logo] Logo Everlyn Studio được mã hóa, cùng cơ chế với trang lyraeverlyn.github.io (_protect-vault.js):
 * - assets/img/protected/logo.bin là bản mã hóa; khóa LOGO_KEY chỉ nằm trong Cloudflare Worker (secret),
 *   KHÔNG có trong repo hay trình duyệt.
 * - Bước 1: POST /token {p} → {t}: token ký HMAC, sống 60 giây, dùng 1 lần.
 * - Bước 2: POST /img {t, p, i:["logo"]} → gói riêng cho lượt xem:
 *   [32 byte khóa lượt xem][12 byte IV][bản mã AES-GCM]; bên trong [u32 độ dài header][header JSON][mảnh WebP xáo trộn].
 * - Ghép mảnh trên canvas ẩn, vẽ kiểu contain vào mọi canvas[data-logo] và làm favicon (PNG 64px).
 * - Chưa lấy được logo (Worker lỗi, mạng chặn, trình duyệt cũ) thì giữ icon mặt trăng và favicon.ico.
 * Không phụ thuộc file JS nào khác; nạp defer trước index.js.
 * © Lyra Everlyn. Code theo giấy phép MIT; logo bảo lưu mọi quyền.
 * </summary>
 */
(function(){
  'use strict';
  //#region [Config]
  /** <summary>Cloudflare Worker cấp token và gói ảnh (dùng chung với lyraeverlyn.github.io).</summary> */
  var API = 'https://image.lyraeverlyn.workers.dev';
  /** <summary>Mã trang gửi cho Worker; Worker dùng nó để biết lấy logo.bin của repo Everlyn-Studio và khóa LOGO_KEY.</summary> */
  var PAGE = '/Everlyn-Studio/';
  /** <summary>Tên ảnh = tên file .bin không đuôi.</summary> */
  var NAME = 'logo';
  /** <summary>Cạnh favicon (px).</summary> */
  var FAV = 64;
  //#endregion

  //#region [Request]
  /**
   * <summary>Gửi JSON tới Worker. Content-Type text/plain để là "simple request"; không cookie, không cache.</summary>
   * <param name="path">/token hoặc /img.</param>
   * <param name="body">Dữ liệu gửi đi.</param>
   * <param name="binary">true: trả ArrayBuffer; false: trả JSON.</param>
   */
  function post(path, body, binary){
    return fetch(API + path, {
      method: 'POST', cache: 'no-store', credentials: 'omit', referrerPolicy: 'strict-origin',
      headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(body)
    }).then(function(r){
      if (!r.ok) throw new Error(r.status);
      return binary ? r.arrayBuffer() : r.json();
    });
  }
  //#endregion

  //#region [Unpack]
  /**
   * <summary>Giải mã gói lượt xem bằng khóa đi kèm, rồi xóa khóa và dữ liệu thô.</summary>
   * <param name="buf">ArrayBuffer từ /img.</param>
   * <returns>Promise Uint8Array nội dung đã giải mã.</returns>
   */
  function open(buf){
    var all = new Uint8Array(buf);
    if (all.length < 32 + 12 + 16) return Promise.reject(new Error('short'));
    var raw = all.slice(0, 32), iv = all.slice(32, 44), ct = all.slice(44);
    all.fill(0);
    return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt'])
      .then(function(key){ raw.fill(0); return crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv }, key, ct); })
      .then(function(plain){ ct.fill(0); return new Uint8Array(plain); });
  }
  /**
   * <summary>Tách header và các mảnh WebP của ảnh "logo".</summary>
   * <param name="p">Nội dung đã giải mã.</param>
   * <returns>{ w, h, c, r, tiles: [{ at, blob }] } hoặc null nếu gói không có logo.</returns>
   */
  function parse(p){
    var dv = new DataView(p.buffer, p.byteOffset, p.byteLength);
    var hl = dv.getUint32(0, true);
    var head = JSON.parse(new TextDecoder().decode(p.subarray(4, 4 + hl)));
    var off = 4 + hl, found = null;
    head.i.forEach(function(im){
      var tiles = [];
      for (var j = 0; j < im.o.length; j++) {
        tiles.push({ at: im.o[j], blob: new Blob([p.subarray(off, off + im.l[j])], { type: 'image/webp' }) });
        off += im.l[j];
      }
      if (im.n === NAME) found = { w: im.w, h: im.h, c: im.c, r: im.r, tiles: tiles };
    });
    p.fill(0);
    return found;
  }
  //#endregion

  //#region [Draw]
  /**
   * <summary>Ghép các mảnh về đúng vị trí trên canvas ẩn đúng kích thước ảnh gốc.</summary>
   * <param name="im">Kết quả parse().</param>
   * <returns>Promise canvas ẩn chứa logo hoàn chỉnh.</returns>
   */
  function assemble(im){
    var tw = Math.ceil(im.w / im.c), th = Math.ceil(im.h / im.r);
    var off = document.createElement('canvas'); off.width = im.w; off.height = im.h;
    var ctx = off.getContext('2d');
    return Promise.all(im.tiles.map(function(t){
      return createImageBitmap(t.blob).then(function(bmp){
        ctx.drawImage(bmp, (t.at % im.c) * tw, Math.floor(t.at / im.c) * th);
        if (bmp.close) bmp.close();
      });
    })).then(function(){ im.tiles.length = 0; return off; });
  }
  /**
   * <summary>Vẽ logo kiểu contain (giữ tỉ lệ, căn giữa) lên một canvas.</summary>
   * <param name="src">Canvas ẩn chứa logo.</param>
   * <param name="cv">Canvas đích.</param>
   */
  function paint(src, cv){
    var ctx = cv.getContext('2d'), s = Math.min(cv.width / src.width, cv.height / src.height);
    var w = src.width * s, h = src.height * s;
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, (cv.width - w) / 2, (cv.height - h) / 2, w, h);
  }
  /**
   * <summary>Đổi favicon thành logo (PNG nhỏ). Favicon buộc phải là URL ảnh nên chỉ để bản 64px.</summary>
   * <param name="src">Canvas ẩn chứa logo.</param>
   */
  function favicon(src){
    var cv = document.createElement('canvas'); cv.width = cv.height = FAV;
    paint(src, cv);
    var link = document.querySelector('link[rel="icon"]') || document.head.appendChild(document.createElement('link'));
    link.rel = 'icon'; link.removeAttribute('sizes'); link.type = 'image/png';
    link.href = cv.toDataURL('image/png');
  }
  /** <summary>Chặn chuột phải / kéo trên logo.</summary> */
  function guard(e){ if (e.target.closest && e.target.closest('canvas[data-logo]')) e.preventDefault(); }
  //#endregion

  //#region [Boot]
  if (!(window.crypto && crypto.subtle && window.createImageBitmap && window.fetch)) return;
  document.addEventListener('contextmenu', guard);
  document.addEventListener('dragstart', guard);
  post('/token', { p: PAGE })
    .then(function(j){ return post('/img', { t: j.t, p: PAGE, i: [NAME] }, true); })
    .then(open)
    .then(parse)
    .then(function(im){ if (!im) throw new Error('no logo'); return assemble(im); })
    .then(function(src){
      document.querySelectorAll('canvas[data-logo]').forEach(function(cv){ paint(src, cv); });
      favicon(src);
      document.documentElement.classList.add('has-logo');
      src.width = src.height = 0;
    })
    .catch(function(){ /* giữ icon mặt trăng và favicon.ico */ });
  //#endregion
})();
