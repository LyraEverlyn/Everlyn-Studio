/**
 * <summary>
 * [I18n] Ngôn ngữ giao diện của Everlyn Studio: English (gốc) hoặc Tiếng Việt.
 * - Chuỗi gốc viết bằng tiếng Anh ngay trong code; mỗi ngôn ngữ khác có một tệp chuỗi riêng trong assets/data/i18n/
 *   (vd. data/i18n/ViData.js gọi S.i18n.add('vi', { 'English text': 'Bản dịch' })). Thiếu bản dịch thì giữ tiếng Anh.
 * - S.i18n.t('Saved {0} files', n): dịch rồi thay {0}, {1}... bằng tham số. Gọi lại với chuỗi đã dịch thì giữ nguyên.
 * - HTML tĩnh trong index.html: chữ và các thuộc tính title / placeholder / aria-label được ghi nhớ bản gốc lúc nạp trang,
 *   đổi ngôn ngữ thì dịch lại tại chỗ. Phần do JS vẽ: module đăng ký S.i18n.on(fn) để vẽ lại.
 * - Ngôn ngữ lưu trong S.prefs 'uiLang' (cài đặt "Interface language" trong Settings, SettingsView.js). Chưa chọn thì theo trình duyệt.
 * Dữ liệu ID khối / vật phẩm / sinh vật chưa có bản dịch riêng nên dùng chung một ngôn ngữ.
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';
  var LANGS = [{ id: 'en', name: 'English' }, { id: 'vi', name: 'Tiếng Việt' }];
  var DEFAULT = /^vi\b/i.test(navigator.language || '') ? 'vi' : 'en';
  var dicts = { en: {} }, subs = [], cur = null;
  // Gỡ lỗi: thêm ?i18n-missing vào URL để gom các chuỗi chưa dịch vào S.i18n.missing
  var missing = /[?&]i18n-missing\b/.test(location.search) ? {} : null;

  /** <summary>Ngôn ngữ đang dùng: 'en' | 'vi' (đọc cả bản nháp của hộp cài đặt để xem trước ngay).</summary> */
  function lang(){
    var v = S.prefs ? S.prefs.get('uiLang', DEFAULT) : DEFAULT;
    return dicts[v] ? v : 'en';
  }

  /**
   * <summary>Dịch một chuỗi gốc tiếng Anh. Tham số thêm thay cho {0}, {1}...</summary>
   * <param name="s">Chuỗi gốc (tiếng Anh).</param>
   */
  function t(s){
    if (s == null) return '';
    var l = lang(), d = dicts[l], has = d && Object.prototype.hasOwnProperty.call(d, s), out = has ? d[s] : String(s);
    if (!has && l !== 'en' && missing && /[a-z]{2}/.test(s)) missing[s] = 1;
    if (arguments.length > 1) {
      var a = arguments;
      out = out.replace(/\{(\d)\}/g, function(m, i){ return a[+i + 1] == null ? '' : a[+i + 1]; });
    }
    return out;
  }

  /** <summary>Số ít / số nhiều tiếng Anh: tn(n, '{0} file', '{0} files', ...thêm) → {0} = n.</summary> */
  function tn(n, one, many){
    var args = [n === 1 ? one : many, n].concat([].slice.call(arguments, 3));
    return t.apply(null, args);
  }

  //#region [Static DOM] Chữ có sẵn trong index.html
  var ATTRS = ['title', 'placeholder', 'aria-label'], texts = [], attrs = [];

  /** <summary>Ghi nhớ bản gốc tiếng Anh của mọi chữ và thuộc tính trong root (chỉ gọi một lần khi nạp trang).</summary> */
  function collect(root){
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: function(n){
        var p = n.parentNode;
        if (!n.nodeValue.trim() || !p || /^(SCRIPT|STYLE|KBD|CODE)$/.test(p.nodeName) || p.closest('[data-no-i18n]')) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    }), n;
    while ((n = w.nextNode())) {
      var m = /^(\s*)([\s\S]*?)(\s*)$/.exec(n.nodeValue);
      texts.push({ n: n, pre: m[1], en: m[2], post: m[3] });
    }
    root.querySelectorAll('[' + ATTRS.join('],[') + ']').forEach(function(el){
      if (el.closest('[data-no-i18n]')) return;
      ATTRS.forEach(function(a){ if (el.hasAttribute(a) && el.getAttribute(a).trim()) attrs.push({ el: el, a: a, en: el.getAttribute(a) }); });
    });
  }

  /** <summary>Dịch lại các chữ tĩnh đã ghi nhớ (bỏ qua chữ JS đã thay bằng nội dung khác).</summary> */
  function applyStatic(){
    texts.forEach(function(x){ if (x.n.parentNode) x.n.nodeValue = x.pre + t(x.en) + x.post; });
    attrs.forEach(function(x){ if (x.el.isConnected && x.el.hasAttribute(x.a)) x.el.setAttribute(x.a, t(x.en)); });
    document.documentElement.lang = lang();
  }
  //#endregion

  /** <summary>Áp ngôn ngữ hiện tại: chữ tĩnh + báo các module vẽ lại (chỉ khi ngôn ngữ thật sự đổi, trừ force).</summary> */
  function refresh(force){
    var l = lang();
    if (l === cur && !force) return;
    cur = l;
    applyStatic();
    subs.forEach(function(f){ try { f(l); } catch(e){ console.error(e); } });
  }

  S.i18n = {
    LANGS: LANGS, DEFAULT: DEFAULT, lang: lang, t: t, tn: tn, refresh: refresh, missing: missing,
    /** <summary>Thêm bản dịch cho một ngôn ngữ: { 'English': 'Bản dịch' }.</summary> */
    add: function(l, map){ dicts[l] = Object.assign(dicts[l] || {}, map); },
    /** <summary>Có bản dịch cho chuỗi này không (dùng khi kiểm tra chuỗi còn thiếu).</summary> */
    has: function(s, l){ var d = dicts[l || lang()]; return !!d && Object.prototype.hasOwnProperty.call(d, s); },
    /** <summary>Đăng ký hàm vẽ lại khi ngôn ngữ giao diện đổi: fn(lang).</summary> */
    on: function(fn){ subs.push(fn); },
    off: function(fn){ subs = subs.filter(function(f){ return f !== fn; }); }
  };

  // AppLoader chỉ nạp JS sau khi mọi partial HTML đã vào trang: ghi nhớ chữ gốc trước khi module khác sửa DOM.
  collect(document.body);
  // Dịch lần đầu khi mọi script đã chạy (tệp chuỗi i18n/*.js đã nạp); module tự vẽ phần của mình bằng t() nên không cần báo lại
  document.addEventListener('studio-loaded', function(){ cur = lang(); applyStatic(); });
})(window.Studio = window.Studio || {});
