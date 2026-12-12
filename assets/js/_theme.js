/**
 * <summary>
 * [Theme] Giao diện gồm 3 lớp chọn độc lập, hoặc chọn cả bộ theo Combo:
 * - Interface: themes/&lt;id&gt;.css – nền app, khung, thẻ, nút ('studio-night' là theme gốc, không nạp thêm).
 * - Background: themes/background/&lt;id&gt;.css – nền vùng code ('night' là mặc định).
 * - Code colors: themes/code/&lt;id&gt;.css – màu chữ của code ('lavender' là mặc định).
 * Combo = { ui, bg, code }. Chọn Combo đặt cả 3 lớp; đổi lẻ một lớp thì thành "Custom".
 * Nạp ĐỒNG BỘ trong &lt;head&gt; (không defer) để không nháy màu. Đổi lớp nào thì thay href của &lt;link&gt; lớp đó,
 * khi CSS nạp xong phát sự kiện 'studio-theme' để Monaco dựng lại màu.
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';

  //#region [List] Danh sách (màu mẫu chỉ để vẽ thẻ trong hộp Themes)
  var LAYERS = {
    ui: { pref: 'uiTheme', def: 'studio-night', dir: '', items: [
      { id: 'studio-night', name: 'Studio Night', note: 'Night sky, lavender and gold', sw: ['#14162E', '#1D2044', '#B6AAFF', '#FFC94D'] },
      { id: 'lyra-dawn', name: 'Lyra Dawn', note: 'Light lavender, for daytime', sw: ['#F4F2FD', '#FFFFFF', '#7C6CE0', '#FFC94D'] },
      { id: 'aurora', name: 'Aurora', note: 'Dark teal with northern lights', sw: ['#0F1C22', '#182D35', '#6EE7C8', '#FFC94D'] }
    ] },
    bg: { pref: 'bgTheme', def: 'night', dir: 'background/', items: [
      { id: 'night', name: 'Night sky', tone: 'dark', c: '#14162E' },
      { id: 'void', name: 'Void', tone: 'dark', c: '#0B0B16' },
      { id: 'aurora', name: 'Deep teal', tone: 'dark', c: '#0F1C22' },
      { id: 'meadow', name: 'Forest', tone: 'dark', c: '#14201A' },
      { id: 'dawn', name: 'White', tone: 'light', c: '#FFFFFF' },
      { id: 'paper', name: 'Paper', tone: 'light', c: '#FBF8F1' }
    ] },
    // pv: [chữ, từ khóa, chuỗi, số, chú thích]
    code: { pref: 'codeTheme', def: 'lavender', dir: 'code/', items: [
      { id: 'lavender', name: 'Lavender', tone: 'dark', pv: ['#E6E8FA', '#B6AAFF', '#F2C287', '#9BE3B5', '#6E8A74'] },
      { id: 'jade', name: 'Jade', tone: 'dark', pv: ['#E4F4F2', '#6EE7C8', '#FFD08A', '#C3A6FF', '#5F8A80'] },
      { id: 'neon', name: 'Neon', tone: 'dark', pv: ['#F2F0FF', '#FFD36B', '#FF9FC8', '#8FE3FF', '#6F6A99'] },
      { id: 'garden', name: 'Garden', tone: 'dark', pv: ['#DDEBDD', '#9BE36E', '#F2C287', '#8FD3FF', '#6C8C76'] },
      { id: 'violet', name: 'Violet ink', tone: 'light', pv: ['#24224F', '#6A3FD8', '#B4651B', '#1E8A5A', '#6F8F76'] },
      { id: 'ink', name: 'Ink', tone: 'light', pv: ['#2B2A33', '#7A3FD8', '#A35A12', '#1F7A4D', '#8C8F7A'] }
    ] }
  };
  var COMBOS = [
    { id: 'studio-night', name: 'Studio Night', ui: 'studio-night', bg: 'night', code: 'lavender' },
    { id: 'lyra-dawn', name: 'Lyra Dawn', ui: 'lyra-dawn', bg: 'dawn', code: 'violet' },
    { id: 'aurora', name: 'Aurora', ui: 'aurora', bg: 'aurora', code: 'jade' },
    { id: 'starfall', name: 'Starfall', ui: 'studio-night', bg: 'void', code: 'neon' },
    { id: 'meadow', name: 'Meadow', ui: 'aurora', bg: 'meadow', code: 'garden' },
    { id: 'paper', name: 'Paper Day', ui: 'lyra-dawn', bg: 'paper', code: 'ink' }
  ];
  //#endregion

  //#region [Apply]
  var base = (document.currentScript && document.currentScript.src || '').replace(/js\/_theme\.js.*$/, 'css/themes/');
  function read(k){ try { var v = localStorage.getItem('studio.' + k); return v ? JSON.parse(v) : null; } catch(e){ return null; } }
  function write(k, v){ try { localStorage.setItem('studio.' + k, JSON.stringify(v)); } catch(e){} }
  function find(layer, id){ return LAYERS[layer].items.filter(function(t){ return t.id === id; })[0]; }
  function link(layer){
    var id = layer + 'Theme', l = document.getElementById(id);
    if (!l) { l = document.createElement('link'); l.rel = 'stylesheet'; l.id = id; }
    document.head.appendChild(l); // luôn đưa xuống cuối theo thứ tự ui → bg → code
    return l;
  }

  /** <summary>Đặt một lớp ('ui' | 'bg' | 'code'), lưu lựa chọn, phát 'studio-theme' khi CSS đã nạp.</summary> */
  function set(layer, id){
    var L = LAYERS[layer], t = find(layer, id) || find(layer, L.def);
    write(L.pref, t.id);
    var href = t.id === L.def ? '' : base + L.dir + t.id + '.css';
    var l = document.getElementById(layer + 'Theme') || link(layer);
    var done = function(){ document.dispatchEvent(new CustomEvent('studio-theme')); };
    if ((l.getAttribute('href') || '') === href) return done();
    if (href) { l.onload = done; l.setAttribute('href', href); } else { l.removeAttribute('href'); setTimeout(done); }
  }

  /** <summary>Áp cả bộ Combo.</summary> */
  function setCombo(id){
    var c = COMBOS.filter(function(x){ return x.id === id; })[0];
    if (c) ['ui', 'bg', 'code'].forEach(function(k){ set(k, c[k]); });
  }

  /** <summary>Lớp đang dùng.</summary> */
  function current(layer){ var t = find(layer, read(LAYERS[layer].pref)); return t ? t.id : LAYERS[layer].def; }

  /** <summary>Combo khớp cả 3 lớp đang dùng, hoặc null (= Custom).</summary> */
  function currentCombo(){
    return (COMBOS.filter(function(c){ return c.ui === current('ui') && c.bg === current('bg') && c.code === current('code'); })[0] || {}).id || null;
  }

  // Lựa chọn cũ (bản trước chỉ có "code theme" gồm cả nền) → đổi sang Combo tương ứng
  var legacy = { night: 'studio-night', dawn: 'lyra-dawn', aurora: 'aurora', starfall: 'starfall', meadow: 'meadow', paper: 'paper', auto: 'studio-night' };
  var oldCode = read('codeTheme');
  if (oldCode && !find('code', oldCode) && legacy[oldCode]) {
    var lc = COMBOS.filter(function(c){ return c.id === legacy[oldCode]; })[0];
    write('bgTheme', lc.bg); write('codeTheme', lc.code);
  }
  ['ui', 'bg', 'code'].forEach(function(k){ link(k); set(k, current(k)); });

  S.theme = { layers: LAYERS, combos: COMBOS, set: set, setCombo: setCombo, current: current, currentCombo: currentCombo, find: find };
  //#endregion
})(window.Studio = window.Studio || {});
