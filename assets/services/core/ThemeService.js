/**
 * <summary>
 * [Theme] Giao diện gồm 3 lớp chọn độc lập, hoặc chọn cả bộ theo Combo:
 * - Interface: themes/interface/&lt;id&gt;.css – nền app, khung, thẻ, nút ('studio-night' là theme gốc, không nạp thêm).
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
    ui: { pref: 'uiTheme', def: 'studio-night', dir: 'interface/', items: [
      { id: 'studio-night', name: 'Studio Night', note: 'Night sky, lavender and gold', sw: ['#14162E', '#1D2044', '#B6AAFF', '#FFC94D'] },
      { id: 'lyra-dawn', name: 'Lyra Dawn', note: 'Light lavender, for daytime', sw: ['#F4F2FD', '#FFFFFF', '#7C6CE0', '#FFC94D'] },
      { id: 'aurora', name: 'Aurora', note: 'Dark teal with northern lights', sw: ['#0F1C22', '#182D35', '#6EE7C8', '#FFC94D'] },
      { id: 'deep-ocean', name: 'Deep Ocean', note: 'Night sea, sea glass and coral', sw: ['#141B24', '#1F2936', '#9CCEE2', '#E0A499'] },
      { id: 'twilight', name: 'Twilight', note: 'Violet dusk with peach light', sw: ['#1F1C2A', '#2B283A', '#E8BEB0', '#C4BEEB'] },
      { id: 'moon-mist', name: 'Moon Mist', note: 'Light silver blue, night ink', sw: ['#F1F4F9', '#FFFFFF', '#4F6BD8', '#FFC94D'] },
      { id: 'slate-frost', name: 'Slate Frost', note: 'Cool slate grey, frosty blue', sw: ['#171A1F', '#22272E', '#9DB8D6', '#FFC94D'] },
      { id: 'graphite', name: 'Graphite', note: 'Neutral charcoal, silver', sw: ['#1A1A1C', '#252528', '#C3C8CF', '#9FB9D4'] },
      { id: 'matcha-latte', name: 'Matcha Latte', note: 'Light green-white, soft matcha', sw: ['#F2F4F0', '#FBFCFA', '#6A8A5F', '#DDE5D7'] },
      { id: 'midnight-mint', name: 'Midnight Mint', note: 'Blue-grey night, mint and ice blue', sw: ['#1D212F', '#242938', '#5DE4C7', '#ADD7FF'] },
      { id: 'onyx', name: 'Onyx', note: 'Classic grey, rainbow code', sw: ['#21252B', '#282C34', '#61AFEF', '#56B6C2'] },
      { id: 'velvet', name: 'Velvet', note: 'Deep indigo, pink and aqua', sw: ['#212136', '#292A44', '#FF6F9F', '#6DFEDF'] },
      { id: 'carbon', name: 'Carbon', note: 'Neutral dark, calm and clear', sw: ['#2B2D30', '#313337', '#548AF7', '#56A8F5'] },
      { id: 'cotton-candy', name: 'Cotton Candy', note: 'Soft night, pastel pink and sky', sw: ['#1F2330', '#27273A', '#F699D9', '#AEE9F5'] },
      { id: 'clear-day', name: 'Clear Day', note: 'Bright white, classic strong colors', sw: ['#F3F3F3', '#E1ECF9', '#2B5FD9', '#8B0000'] }
    ] },
    bg: { pref: 'bgTheme', def: 'night', dir: 'background/', items: [
      { id: 'night', name: 'Night sky', tone: 'dark', c: '#14162E' },
      { id: 'void', name: 'Void', tone: 'dark', c: '#0B0B16' },
      { id: 'aurora', name: 'Deep teal', tone: 'dark', c: '#0F1C22' },
      { id: 'meadow', name: 'Forest', tone: 'dark', c: '#14201A' },
      { id: 'abyss', name: 'Abyss', tone: 'dark', c: '#111720' },
      { id: 'dusk', name: 'Dusk', tone: 'dark', c: '#1C1824' },
      { id: 'slate', name: 'Slate', tone: 'dark', c: '#161A1F' },
      { id: 'graphite', name: 'Graphite', tone: 'dark', c: '#19191B' },
      { id: 'midnight', name: 'Midnight', tone: 'dark', c: '#242938' },
      { id: 'onyx', name: 'Onyx', tone: 'dark', c: '#282C34' },
      { id: 'velvet', name: 'Velvet', tone: 'dark', c: '#292A44' },
      { id: 'carbon', name: 'Carbon', tone: 'dark', c: '#1E1F22' },
      { id: 'cotton', name: 'Cotton', tone: 'dark', c: '#27273A' },
      { id: 'dawn', name: 'White', tone: 'light', c: '#FFFFFF' },
      { id: 'paper', name: 'Paper', tone: 'light', c: '#FBF8F1' },
      { id: 'mist', name: 'Mist', tone: 'light', c: '#F8FAFD' },
      { id: 'latte', name: 'Latte', tone: 'light', c: '#FAFBF9' },
      { id: 'daylight', name: 'Daylight', tone: 'light', c: '#FFFFFF' }
    ] },
    // pv: [chữ, từ khóa, chuỗi, số, chú thích]
    code: { pref: 'codeTheme', def: 'lavender', dir: 'code/', items: [
      { id: 'lavender', name: 'Lavender', tone: 'dark', pv: ['#E6E8FA', '#B6AAFF', '#F2C287', '#9BE3B5', '#6E8A74'] },
      { id: 'jade', name: 'Jade', tone: 'dark', pv: ['#E4F4F2', '#6EE7C8', '#FFD08A', '#C3A6FF', '#5F8A80'] },
      { id: 'neon', name: 'Neon', tone: 'dark', pv: ['#F2F0FF', '#FFD36B', '#FF9FC8', '#8FE3FF', '#6F6A99'] },
      { id: 'garden', name: 'Garden', tone: 'dark', pv: ['#DDEBDD', '#9BE36E', '#F2C287', '#8FD3FF', '#6C8C76'] },
      { id: 'coral', name: 'Coral', tone: 'dark', pv: ['#E7EEF5', '#9ACFE4', '#EABFAF', '#C9B8EC', '#6B7F8A'] },
      { id: 'dusk', name: 'Dusk', tone: 'dark', pv: ['#EFECF6', '#CDB8EC', '#EABDAE', '#A1D1C2', '#848296'] },
      { id: 'frost', name: 'Frost', tone: 'dark', pv: ['#E3E7EC', '#9DB8D6', '#D8C08E', '#B7A6D9', '#6F7B87'] },
      { id: 'mint', name: 'Mint', tone: 'dark', pv: ['#E4F0FB', '#5DE4C7', '#89DDFF', '#F087BD', '#676E95'] },
      { id: 'prism', name: 'Prism', tone: 'dark', pv: ['#ABB2BF', '#C678DD', '#98C379', '#D19A66', '#7F848E'] },
      { id: 'velvet', name: 'Velvet pop', tone: 'dark', pv: ['#F1EFF7', '#FF6F9F', '#6DFEDF', '#AE81FF', '#6A6B7A'] },
      { id: 'forge', name: 'Forge', tone: 'dark', pv: ['#BCBEC3', '#CF8E6D', '#6AAB73', '#2AACB8', '#7A7E85'] },
      { id: 'candy', name: 'Candy', tone: 'dark', pv: ['#ECF6FF', '#F699D9', '#AEE9F5', '#E7ADFB', '#676E95'] },
      { id: 'ash', name: 'Ash', tone: 'dark', pv: ['#E2E2E2', '#AEB9C8', '#B4C4AA', '#C2B6CC', '#76777B'] },
      { id: 'violet', name: 'Violet ink', tone: 'light', pv: ['#24224F', '#6A3FD8', '#B4651B', '#1E8A5A', '#6F8F76'] },
      { id: 'ink', name: 'Ink', tone: 'light', pv: ['#2B2A33', '#7A3FD8', '#A35A12', '#1F7A4D', '#8C8F7A'] },
      { id: 'moonlight', name: 'Moonlight', tone: 'light', pv: ['#1E2A44', '#3E58C0', '#A0561A', '#1F7A4D', '#7A8A82'] },
      { id: 'matcha', name: 'Matcha', tone: 'light', pv: ['#2E3A2C', '#4C6E41', '#9A6440', '#2C6D8A', '#8E9483'] },
      { id: 'classic', name: 'Classic', tone: 'light', pv: ['#333333', '#00008B', '#8B0000', '#800080', '#006400'] }
    ] }
  };
  var COMBOS = [
    { id: 'studio-night', name: 'Studio Night', ui: 'studio-night', bg: 'night', code: 'lavender' },
    { id: 'lyra-dawn', name: 'Lyra Dawn', ui: 'lyra-dawn', bg: 'dawn', code: 'violet' },
    { id: 'aurora', name: 'Aurora', ui: 'aurora', bg: 'aurora', code: 'jade' },
    { id: 'starfall', name: 'Starfall', ui: 'studio-night', bg: 'void', code: 'neon' },
    { id: 'meadow', name: 'Meadow', ui: 'aurora', bg: 'meadow', code: 'garden' },
    { id: 'paper', name: 'Paper Day', ui: 'lyra-dawn', bg: 'paper', code: 'ink' },
    { id: 'deep-ocean', name: 'Deep Ocean', ui: 'deep-ocean', bg: 'abyss', code: 'coral' },
    { id: 'twilight', name: 'Twilight', ui: 'twilight', bg: 'dusk', code: 'dusk' },
    { id: 'moon-mist', name: 'Moon Mist', ui: 'moon-mist', bg: 'mist', code: 'moonlight' },
    { id: 'slate-frost', name: 'Slate Frost', ui: 'slate-frost', bg: 'slate', code: 'frost' },
    { id: 'graphite', name: 'Graphite', ui: 'graphite', bg: 'graphite', code: 'ash' },
    { id: 'matcha-latte', name: 'Matcha Latte', ui: 'matcha-latte', bg: 'latte', code: 'matcha' },
    { id: 'midnight-mint', name: 'Midnight Mint', ui: 'midnight-mint', bg: 'midnight', code: 'mint' },
    { id: 'onyx', name: 'Onyx', ui: 'onyx', bg: 'onyx', code: 'prism' },
    { id: 'velvet', name: 'Velvet', ui: 'velvet', bg: 'velvet', code: 'velvet' },
    { id: 'carbon', name: 'Carbon', ui: 'carbon', bg: 'carbon', code: 'forge' },
    { id: 'cotton-candy', name: 'Cotton Candy', ui: 'cotton-candy', bg: 'cotton', code: 'candy' },
    { id: 'clear-day', name: 'Clear Day', ui: 'clear-day', bg: 'daylight', code: 'classic' }
  ];
  //#endregion

  //#region [Apply]
  var base = (document.currentScript && document.currentScript.src || '').replace(/services\/core\/ThemeService\.js.*$/, 'themes/');
  // Đi qua S.prefs khi đã có (StoreService.js nạp sau): hộp Themes giữ lựa chọn trong bản nháp tới khi bấm Save
  function read(k){ if (S.prefs) return S.prefs.get(k, null); try { var v = localStorage.getItem('studio.' + k); return v ? JSON.parse(v) : null; } catch(e){ return null; } }
  function write(k, v){ if (S.prefs) return S.prefs.set(k, v); try { localStorage.setItem('studio.' + k, JSON.stringify(v)); } catch(e){} }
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
