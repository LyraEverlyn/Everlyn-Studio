/**
 * <summary>
 * [Theme] Chọn theme giao diện và theme code. Nạp ĐỒNG BỘ trong &lt;head&gt; (không defer) để không nháy màu khi mở trang.
 * - Theme giao diện: themes/&lt;id&gt;.css (id 'studio-night' là theme gốc, không cần nạp thêm).
 * - Theme code: themes/code/&lt;id&gt;.css, chỉ đổi nền + màu cú pháp của vùng code ('night' là mặc định, không cần nạp thêm).
 * Hai loại chọn độc lập với nhau.
 * Đổi theme: thay href của 2 thẻ &lt;link&gt;, khi CSS nạp xong phát sự kiện 'studio-theme' để Monaco dựng lại màu.
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';

  //#region [List] Danh sách theme (sw: màu mẫu hiển thị trong hộp chọn)
  var UI = [
    { id: 'studio-night', name: 'Studio Night', note: 'Night sky, lavender and gold', sw: ['#14162E', '#1D2044', '#B6AAFF', '#FFC94D'] },
    { id: 'lyra-dawn', name: 'Lyra Dawn', note: 'Light lavender, for daytime', sw: ['#F4F2FD', '#FFFFFF', '#7C6CE0', '#FFC94D'] },
    { id: 'aurora', name: 'Aurora', note: 'Dark teal with northern lights', sw: ['#0F1C22', '#182D35', '#6EE7C8', '#FFC94D'] }
  ];
  // pv: màu xem trước đoạn code trên thẻ [nền, chữ, từ khóa, chuỗi, số, chú thích]
  var CODE = [
    { id: 'night', name: 'Night', note: 'Lavender keywords on a night sky', pv: ['#14162E', '#E6E8FA', '#B6AAFF', '#F2C287', '#9BE3B5', '#6E8A74'] },
    { id: 'dawn', name: 'Dawn', note: 'White page, purple keywords', pv: ['#FFFFFF', '#24224F', '#6A3FD8', '#B4651B', '#1E8A5A', '#6F8F76'] },
    { id: 'aurora', name: 'Aurora', note: 'Dark teal, jade keywords', pv: ['#0F1C22', '#E4F4F2', '#6EE7C8', '#FFD08A', '#C3A6FF', '#5F8A80'] },
    { id: 'starfall', name: 'Starfall', note: 'Deep black, high contrast', pv: ['#0B0B16', '#F2F0FF', '#FF9FC8', '#8FE3FF', '#B6AAFF', '#6F6A99'] },
    { id: 'meadow', name: 'Meadow', note: 'Soft green, easy on the eyes', pv: ['#14201A', '#DDEBDD', '#9BE36E', '#F2C287', '#8FD3FF', '#6C8C76'] },
    { id: 'paper', name: 'Paper', note: 'Light paper and ink', pv: ['#FBF8F1', '#2B2A33', '#7A3FD8', '#A35A12', '#1F7A4D', '#8C8F7A'] }
  ];
  //#endregion

  //#region [Apply]
  var base = (document.currentScript && document.currentScript.src || '').replace(/js\/_theme\.js.*$/, 'css/themes/');
  function read(k, d){ try { var v = localStorage.getItem('studio.' + k); return v ? JSON.parse(v) : d; } catch(e){ return d; } }
  function link(id){
    var l = document.getElementById(id);
    if (!l) { l = document.createElement('link'); l.rel = 'stylesheet'; l.id = id; document.head.appendChild(l); }
    return l;
  }
  function valid(list, id, def){ return list.some(function(t){ return t.id === id; }) ? id : def; }

  /**
   * <summary>Áp theme. kind: 'ui' | 'code'. Lưu lựa chọn, phát 'studio-theme' khi CSS đã nạp.</summary>
   */
  function set(kind, id){
    var isUi = kind === 'ui', l = link(isUi ? 'uiTheme' : 'codeTheme');
    id = isUi ? valid(UI, id, 'studio-night') : valid(CODE, id, 'night');
    var href = isUi ? (id === 'studio-night' ? '' : base + id + '.css') : (id === 'night' ? '' : base + 'code/' + id + '.css');
    try { localStorage.setItem('studio.' + (isUi ? 'uiTheme' : 'codeTheme'), JSON.stringify(id)); } catch(e){}
    var done = function(){ document.dispatchEvent(new CustomEvent('studio-theme')); };
    if ((l.getAttribute('href') || '') === href) return done();
    if (href) { l.onload = done; l.setAttribute('href', href); } else { l.removeAttribute('href'); setTimeout(done); }
    // theme code nằm sau theme giao diện để ghi đè --ed-*
    if (isUi) document.head.appendChild(link('codeTheme'));
  }

  set('ui', read('uiTheme', 'studio-night'));
  set('code', read('codeTheme', 'night'));

  S.theme = {
    ui: UI, code: CODE, set: set,
    current: function(kind){ return kind === 'ui' ? read('uiTheme', 'studio-night') : valid(CODE, read('codeTheme', 'night'), 'night'); }
  };
  //#endregion
})(window.Studio = window.Studio || {});
