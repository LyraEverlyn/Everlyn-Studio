/**
 * <summary>
 * [Tool frame] Công cụ ẩn dạng "web con": cả thư mục công cụ (index.html có &lt;!DOCTYPE html&gt; đầy đủ + .css, .js, ảnh, phông…)
 * chạy trong một iframe nằm trong tab của vùng editor ('view:tool-&lt;id&gt;'), chia màn hình được như tab tệp.
 * - Không có máy chủ: mỗi tệp của gói thành một Blob URL. Đường dẫn tương đối trong src / href của .html và url(...) / @import
 *   của .css được đổi sang Blob URL tương ứng. fetch('data.json') tương đối cũng đọc từ gói. Bấm link tới trang .html khác
 *   trong gói thì mở trang đó trong cùng tab.
 * - [[English text]] trong .html = chữ dịch theo ngôn ngữ giao diện. Chữ tiếng Việt riêng của công cụ: tệp lang/vi.json
 *   ({ "English": "Tiếng Việt" }) trong gói. Đổi ngôn ngữ: trang tải lại, trừ khi công cụ tự xử lý bằng tool.onLang(fn).
 * - Bộ kiểu Studio (màu theme, phông, Font Awesome, .btn, .field, ô tick…) được chèn đầu &lt;head&gt;, đổi theme là đổi theo.
 *   Không muốn thì đặt &lt;meta name="everlyn-kit" content="off"&gt;.
 * - Trong trang: window.Studio = Studio của trang chính (cùng origin), window.tool = { id, version, info, lang(), t(),
 *   file(path), url(path), go(path), open(), close(), onLang(fn), onTheme(fn) }. Lỗi chưa bắt → thông báo trong Studio.
 *   Phím tắt có Ctrl/Alt/F1…F12 được chuyển ra Studio (Ctrl+S, Ctrl+W, chia màn hình…).
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';
  var t = S.i18n.t, esc = S.ui.esc;
  var frames = {}; // id → { id, pkg, info, page, urls{path: blob url}, pageUrl, wrap, iframe, win, langFns[], themeFns[] }

  //#region [Files] gói → Blob URL
  var TEXT = /\.(html?|css|m?js|json|txt|md|svg|xml|csv|lua|map)$/i;
  var MIME = { html: 'text/html', htm: 'text/html', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json',
    svg: 'image/svg+xml', txt: 'text/plain', md: 'text/plain', xml: 'application/xml', csv: 'text/csv', lua: 'text/plain', map: 'application/json' };
  function ext(p){ var m = /\.([^./]+)$/.exec(p); return m ? m[1].toLowerCase() : ''; }

  /** <summary>Đường dẫn trong gói của ref (tương đối với tệp base). Link ngoài (https:, data:, #, /…) → null.</summary> */
  function resolve(base, ref){
    if (!ref || /^([a-z][\w+.-]*:|\/\/|\/|#)/i.test(ref)) return null;
    ref = ref.split('#')[0].split('?')[0];
    try { ref = decodeURIComponent(ref); } catch (e) {}
    if (!ref) return null;
    var parts = base.split('/'); parts.pop();
    ref.split('/').forEach(function(p){ if (p === '..') parts.pop(); else if (p && p !== '.') parts.push(p); });
    return parts.join('/');
  }
  function has(f, p){ return p != null && Object.prototype.hasOwnProperty.call(f.pkg.files, p); }

  function dataBlob(v){
    var m = /^data:([^;,]*)(;base64)?,(.*)$/s.exec(v);
    if (!m) return new Blob([v]);
    if (!m[2]) return new Blob([decodeURIComponent(m[3])], { type: m[1] });
    var bin = atob(m[3]), u8 = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return new Blob([u8], { type: m[1] || 'application/octet-stream' });
  }

  /** <summary>Blob URL của một tệp trong gói (tạo một lần, .css đã đổi url(...) bên trong).</summary> */
  function urlOf(f, p, stack){
    if (f.urls[p]) return f.urls[p];
    if (!has(f, p)) return null;
    var v = f.pkg.files[p], blob;
    if (!TEXT.test(p)) blob = dataBlob(v);
    else if (ext(p) === 'css') blob = new Blob([fixCss(f, p, v, stack || [])], { type: 'text/css' });
    else blob = new Blob([v], { type: (MIME[ext(p)] || 'text/plain') + ';charset=utf-8' });
    return (f.urls[p] = URL.createObjectURL(blob));
  }

  /** <summary>CSS: url(...) và @import "…" trỏ vào tệp trong gói → Blob URL (bỏ qua vòng lặp @import).</summary> */
  function fixCss(f, p, css, stack){
    stack = stack.concat(p);
    var to = function(ref){ var q = resolve(p, ref); return has(f, q) && stack.indexOf(q) < 0 ? urlOf(f, q, stack) : null; };
    return css
      .replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/g, function(m, qt, ref){ var u = to(ref.trim()); return u ? 'url("' + u + '")' : m; })
      .replace(/@import\s+(["'])([^"']+)\1/g, function(m, qt, ref){ var u = to(ref); return u ? '@import "' + u + '"' : m; });
  }

  /** <summary>Trang .html: dịch [[…]], đổi src/href tới tệp trong gói, chèn bộ kiểu Studio + cầu nối ở đầu &lt;head&gt;.</summary> */
  function buildPage(f, p){
    var html = String(f.pkg.files[p] || '');
    html = html.replace(/\[\[([\s\S]+?)\]\]/g, function(m, k){ return esc(t(k.trim())); });
    html = html.replace(/(\s(?:src|href|poster)\s*=\s*)(["'])([^"']*)\2/gi, function(m, a, qt, ref){
      var q = resolve(p, ref);
      if (!has(f, q) || /\.html?$/i.test(q)) return m; // trang .html khác: cầu nối bắt cú bấm
      return a + qt + urlOf(f, q) + qt;
    });
    // Chú thích <!-- … --> có thể chứa chữ "<head>": cất đi trong lúc tìm chỗ chèn
    var notes = [];
    html = html.replace(/<!--[\s\S]*?-->/g, function(m){ notes.push(m); return '\u0000' + (notes.length - 1) + '\u0000'; });
    var kit = /<meta\s+name=["']everlyn-kit["']\s+content=["']off["']/i.test(html) ? '' : kitLinks();
    var boot = kit + '<script data-everlyn>window.Studio=parent.Studio;window.tool=parent.Studio.toolFrame.bridge(' + JSON.stringify(f.id) + ',window);</script>';
    if (/<head[^>]*>/i.test(html)) html = html.replace(/<head[^>]*>/i, function(m){ return m + boot; });
    else if (/<html[^>]*>/i.test(html)) html = html.replace(/<html[^>]*>/i, function(m){ return m + '<head>' + boot + '</head>'; });
    else html = '<!DOCTYPE html><html><head><meta charset="utf-8">' + boot + '</head><body>' + html + '</body></html>';
    // <html lang> theo ngôn ngữ giao diện (trang không tự đặt)
    html = html.replace(/<html(?![^>]*\slang=)([^>]*)>/i, '<html lang="' + S.i18n.lang() + '"$1>');
    return html.replace(/\u0000(\d+)\u0000/g, function(m, i){ return notes[+i]; });
  }
  //#endregion

  //#region [Kit] bộ kiểu Studio trong trang công cụ
  /** <summary>Thẻ &lt;link&gt; của: màu theme (3 lớp), kiểu nền, nút, ô nhập, phông Google, Font Awesome.</summary> */
  function kitHrefs(){
    var out = [];
    document.querySelectorAll('link[rel=stylesheet][href]').forEach(function(l){
      var h = l.href;
      if (/fonts\.googleapis|font-?awesome/i.test(h) || /\/themes\//.test(h) || /views\/shared\/(Base|Button|Field)Style\.css/.test(h)) out.push(h);
    });
    return out;
  }
  function kitLinks(){ return kitHrefs().map(function(h){ return '<link rel="stylesheet" data-everlyn-kit href="' + esc(h) + '">'; }).join(''); }
  /** <summary>Đổi theme: thay bộ link trong mọi trang công cụ đang mở.</summary> */
  function retheme(){
    Object.keys(frames).forEach(function(id){
      var f = frames[id], d = f.win && f.win.document;
      if (!d || !d.head) return;
      var old = d.querySelectorAll('link[data-everlyn-kit]');
      if (!old.length) return;
      var anchor = old[0];
      kitHrefs().forEach(function(h){ var l = d.createElement('link'); l.rel = 'stylesheet'; l.dataset.everlynKit = ''; l.href = h; anchor.parentNode.insertBefore(l, anchor); });
      old.forEach(function(l){ l.remove(); });
      f.themeFns.forEach(function(fn){ try { fn(); } catch (e) { console.error(e); } });
    });
  }
  document.addEventListener('studio-theme', retheme);
  //#endregion

  //#region [Frame] tab + iframe
  function pathOf(id){ return 'view:tool-' + id; }
  function nameOf(info, id){ var vi = S.i18n.lang() === 'vi', n = info && info.name; return n ? (vi ? n.vi || n.en : n.en || n.vi) || id : id; }

  function create(f){
    var wrap = document.createElement('div');
    wrap.className = 'tool-frame';
    var ifr = document.createElement('iframe');
    ifr.title = nameOf(f.info, f.id);
    ifr.allow = 'clipboard-read; clipboard-write; fullscreen';
    wrap.appendChild(ifr);
    f.wrap = wrap; f.iframe = ifr;
    load(f, f.page || f.pkg.entry);
    return wrap;
  }

  /** <summary>Nạp (lại) một trang .html của gói vào iframe.</summary> */
  function load(f, p){
    if (!f.iframe) return;
    if (!has(f, p)) { S.ui.toast(t('The tool “{0}” has no page {1}.', nameOf(f.info, f.id), p), 'err'); return; }
    f.page = p; f.langFns = []; f.themeFns = []; f.win = null;
    if (f.pageUrl) URL.revokeObjectURL(f.pageUrl);
    f.pageUrl = URL.createObjectURL(new Blob([buildPage(f, p)], { type: 'text/html;charset=utf-8' }));
    f.iframe.src = f.pageUrl;
  }

  /** <summary>Tab đóng hẳn / gỡ công cụ: bỏ mọi Blob URL (mở lại = tải trang mới).</summary> */
  function destroy(f){
    Object.keys(f.urls).forEach(function(p){ URL.revokeObjectURL(f.urls[p]); });
    if (f.pageUrl) URL.revokeObjectURL(f.pageUrl);
    f.urls = {}; f.pageUrl = null; f.wrap = f.iframe = f.win = null; f.page = null; f.langFns = []; f.themeFns = [];
  }

  /** <summary>Gói web đã giải mã → đăng ký tab công cụ (chưa mở).</summary> */
  function register(id, pkg, info){
    unregister(id);
    var f = frames[id] = { id: id, pkg: pkg, info: info || { id: id }, page: null, urls: {}, langFns: [], themeFns: [] };
    // Chữ tiếng Việt riêng của công cụ
    if (has(f, 'lang/vi.json')) { try { S.i18n.add('vi', JSON.parse(pkg.files['lang/vi.json'])); } catch (e) { console.warn('[tools] ' + id + ': lang/vi.json', e); } }
    S.editors.registerView(pathOf(id), {
      title: function(){ return nameOf(f.info, id); }, icon: f.info.iconImg || f.info.icon || 'fa-solid fa-puzzle-piece', keep: true,
      create: function(){ return create(f); },
      onClose: function(){ destroy(f); }
    });
  }

  function unregister(id){
    var f = frames[id];
    if (!f) return;
    S.editors.closePath(pathOf(id), true);
    S.editors.unregisterView(pathOf(id));
    destroy(f);
    delete frames[id];
  }

  function open(id){ if (frames[id]) return S.editors.open(pathOf(id)); }

  // Đổi ngôn ngữ: trang nào tự xử lý (tool.onLang) thì gọi, còn lại tải lại trang
  S.i18n.on(function(){
    Object.keys(frames).forEach(function(id){
      var f = frames[id];
      if (!f.iframe) return;
      f.iframe.title = nameOf(f.info, id);
      if (f.langFns.length) f.langFns.forEach(function(fn){ try { fn(S.i18n.lang()); } catch (e) { console.error(e); } });
      else load(f, f.page);
    });
  });
  //#endregion

  //#region [Bridge] window.tool trong trang công cụ
  var PASS = /^(c|v|x|a|z|y)$/; // phím soạn thảo thường: để trang tự xử lý
  /**
   * <summary>Gọi từ đầu &lt;head&gt; của trang công cụ: cài fetch đọc gói, bắt lỗi, chuyển phím tắt, bắt link; trả về window.tool.</summary>
   */
  function bridge(id, win){
    var f = frames[id];
    if (!f) return {};
    f.win = win;
    var name = function(){ return nameOf(f.info, id); };

    // fetch('đường/dẫn/tương/đối') → tệp trong gói
    var of = win.fetch.bind(win);
    win.fetch = function(input, init){
      var q = typeof input === 'string' ? resolve(f.page, input) : null;
      return has(f, q) ? of(urlOf(f, q), init) : of(input, init);
    };

    function report(msg){ console.error('[tool ' + id + ']', msg); S.ui.toast(t('The tool “{0}” hit an error: {1}', name(), msg), 'err'); }
    win.addEventListener('error', function(e){ if (e.message) report(e.message); });
    win.addEventListener('unhandledrejection', function(e){ report((e.reason && e.reason.message) || String(e.reason)); });

    // Phím tắt của Studio vẫn dùng được khi đang ở trong công cụ
    win.addEventListener('keydown', function(e){
      if (e.defaultPrevented || !(e.ctrlKey || e.metaKey || e.altKey || /^F\d{1,2}$/.test(e.key))) return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && PASS.test(e.key.toLowerCase())) return;
      var ev = new KeyboardEvent('keydown', { key: e.key, code: e.code, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey, shiftKey: e.shiftKey, bubbles: true, cancelable: true });
      document.dispatchEvent(ev);
      if (ev.defaultPrevented) e.preventDefault();
    });

    // Link: trang .html trong gói → mở trong tab này; link web → tab trình duyệt mới
    win.document.addEventListener('click', function(e){
      var a = e.target.closest && e.target.closest('a[href]');
      if (!a || e.defaultPrevented) return;
      var h = a.getAttribute('href'), q = resolve(f.page, h);
      if (has(f, q) && /\.html?$/i.test(q)) { e.preventDefault(); load(f, q); }
      else if (/^https?:/i.test(h)) { e.preventDefault(); window.open(h, '_blank', 'noopener'); }
    });

    return {
      id: id, version: f.pkg.version, info: f.info,
      /** Ngôn ngữ giao diện: 'en' | 'vi'. */
      lang: function(){ return S.i18n.lang(); },
      /** Dịch chữ tiếng Anh (có {0}, {1}…) theo ngôn ngữ giao diện. */
      t: S.i18n.t,
      /** Nội dung một tệp trong gói (chữ, hoặc data URL với ảnh/phông). Không có → null. */
      file: function(p){ var q = resolve(f.page, p); return has(f, q) ? f.pkg.files[q] : null; },
      /** Blob URL của một tệp trong gói (dùng cho img.src, new Worker, …). */
      url: function(p){ return urlOf(f, resolve(f.page, p)); },
      /** Danh sách tệp trong gói. */
      files: function(){ return Object.keys(f.pkg.files); },
      /** Mở trang .html khác của gói trong tab này. */
      go: function(p){ load(f, resolve(f.page, p)); },
      /** Chuyển tới tab công cụ. */
      open: function(){ open(id); },
      /** Đóng tab công cụ. */
      close: function(){ S.editors.closePath(pathOf(id)); },
      /** Tự vẽ lại khi đổi ngôn ngữ (không đăng ký thì trang tải lại). */
      onLang: function(fn){ if (typeof fn === 'function') f.langFns.push(fn); },
      /** Báo khi đổi theme (màu đã tự đổi theo, hàm này cho phần vẽ bằng canvas…). */
      onTheme: function(fn){ if (typeof fn === 'function') f.themeFns.push(fn); }
    };
  }
  //#endregion

  S.toolFrame = { register: register, unregister: unregister, open: open, bridge: bridge, has: function(id){ return !!frames[id]; } };
})(window.Studio = window.Studio || {});
