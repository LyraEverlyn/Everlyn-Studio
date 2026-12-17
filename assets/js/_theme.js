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
      { id: 'aurora', name: 'Aurora', note: 'Dark teal with northern lights', sw: ['#0F1C22', '#182D35', '#6EE7C8', '#FFC94D'] },
      { id: 'rose-nebula', name: 'Rose Nebula', note: 'Deep plum with pink starlight', sw: ['#1D1622', '#292030', '#F1ACC9', '#FFC94D'] },
      { id: 'deep-ocean', name: 'Deep Ocean', note: 'Night sea, sea glass and coral', sw: ['#111B27', '#1B293A', '#91D3ED', '#EC9C8D'] },
      { id: 'ember-hearth', name: 'Ember Hearth', note: 'Warm charcoal, amber glow', sw: ['#1B1614', '#27211D', '#EAB780', '#FFC94D'] },
      { id: 'twilight', name: 'Twilight', note: 'Violet dusk with peach light', sw: ['#1D1A2C', '#29253D', '#F1B9A7', '#BFB6F3'] },
      { id: 'sakura-morning', name: 'Sakura Morning', note: 'Light cherry blossom, plum text', sw: ['#FBF4F6', '#FFFFFF', '#C06698', '#FFC94D'] },
      { id: 'moon-mist', name: 'Moon Mist', note: 'Light silver blue, night ink', sw: ['#F1F4F9', '#FFFFFF', '#4F6BD8', '#FFC94D'] },
      { id: 'slate-frost', name: 'Slate Frost', note: 'Cool slate grey, frosty blue', sw: ['#171A1F', '#22272E', '#9DB8D6', '#FFC94D'] },
      { id: 'graphite', name: 'Graphite', note: 'Neutral charcoal, soft gold', sw: ['#1A1A1C', '#252528', '#E3C27A', '#9FB9D4'] },
      { id: 'matcha-latte', name: 'Matcha Latte', note: 'Light milky cream, matcha green', sw: ['#F3F1EA', '#FCFBF7', '#5E8350', '#FFC94D'] }
    ] },
    bg: { pref: 'bgTheme', def: 'night', dir: 'background/', items: [
      { id: 'night', name: 'Night sky', tone: 'dark', c: '#14162E' },
      { id: 'void', name: 'Void', tone: 'dark', c: '#0B0B16' },
      { id: 'aurora', name: 'Deep teal', tone: 'dark', c: '#0F1C22' },
      { id: 'meadow', name: 'Forest', tone: 'dark', c: '#14201A' },
      { id: 'nebula', name: 'Nebula', tone: 'dark', c: '#1A141E' },
      { id: 'abyss', name: 'Abyss', tone: 'dark', c: '#0F1722' },
      { id: 'hearth', name: 'Hearth', tone: 'dark', c: '#191412' },
      { id: 'dusk', name: 'Dusk', tone: 'dark', c: '#1B1726' },
      { id: 'slate', name: 'Slate', tone: 'dark', c: '#161A1F' },
      { id: 'graphite', name: 'Graphite', tone: 'dark', c: '#19191B' },
      { id: 'dawn', name: 'White', tone: 'light', c: '#FFFFFF' },
      { id: 'paper', name: 'Paper', tone: 'light', c: '#FBF8F1' },
      { id: 'blossom', name: 'Blossom', tone: 'light', c: '#FEFAFB' },
      { id: 'mist', name: 'Mist', tone: 'light', c: '#F8FAFD' },
      { id: 'latte', name: 'Latte', tone: 'light', c: '#FBFAF5' }
    ] },
    // pv: [chữ, từ khóa, chuỗi, số, chú thích]
    code: { pref: 'codeTheme', def: 'lavender', dir: 'code/', items: [
      { id: 'lavender', name: 'Lavender', tone: 'dark', pv: ['#E6E8FA', '#B6AAFF', '#F2C287', '#9BE3B5', '#6E8A74'] },
      { id: 'jade', name: 'Jade', tone: 'dark', pv: ['#E4F4F2', '#6EE7C8', '#FFD08A', '#C3A6FF', '#5F8A80'] },
      { id: 'neon', name: 'Neon', tone: 'dark', pv: ['#F2F0FF', '#FFD36B', '#FF9FC8', '#8FE3FF', '#6F6A99'] },
      { id: 'garden', name: 'Garden', tone: 'dark', pv: ['#DDEBDD', '#9BE36E', '#F2C287', '#8FD3FF', '#6C8C76'] },
      { id: 'rose', name: 'Rose', tone: 'dark', pv: ['#F4EAF0', '#F1ACC9', '#F1D3A8', '#B1DDCD', '#8A7787'] },
      { id: 'coral', name: 'Coral', tone: 'dark', pv: ['#E5EEF7', '#91D3ED', '#F1BCA8', '#C7B2F3', '#67808E'] },
      { id: 'amber', name: 'Amber', tone: 'dark', pv: ['#F2EAE2', '#EAB780', '#C3D496', '#BFB6F3', '#877B6D'] },
      { id: 'dusk', name: 'Dusk', tone: 'dark', pv: ['#EFEBF7', '#CCB2F3', '#F1B9A7', '#9BD7C4', '#827F99'] },
      { id: 'frost', name: 'Frost', tone: 'dark', pv: ['#E3E7EC', '#9DB8D6', '#D8C08E', '#B7A6D9', '#6F7B87'] },
      { id: 'ash', name: 'Ash', tone: 'dark', pv: ['#E8E6E1', '#E3C27A', '#A9C99A', '#C9A9D9', '#7A7872'] },
      { id: 'violet', name: 'Violet ink', tone: 'light', pv: ['#24224F', '#6A3FD8', '#B4651B', '#1E8A5A', '#6F8F76'] },
      { id: 'ink', name: 'Ink', tone: 'light', pv: ['#2B2A33', '#7A3FD8', '#A35A12', '#1F7A4D', '#8C8F7A'] },
      { id: 'plum', name: 'Plum', tone: 'light', pv: ['#362333', '#A04578', '#8D582D', '#2C6D62', '#89818C'] },
      { id: 'moonlight', name: 'Moonlight', tone: 'light', pv: ['#1E2A44', '#3E58C0', '#A0561A', '#1F7A4D', '#7A8A82'] },
      { id: 'matcha', name: 'Matcha', tone: 'light', pv: ['#2E3A2C', '#4C6E41', '#A0561A', '#2C6D8A', '#8E9483'] }
    ] }
  };
  var COMBOS = [
    { id: 'studio-night', name: 'Studio Night', ui: 'studio-night', bg: 'night', code: 'lavender' },
    { id: 'lyra-dawn', name: 'Lyra Dawn', ui: 'lyra-dawn', bg: 'dawn', code: 'violet' },
    { id: 'aurora', name: 'Aurora', ui: 'aurora', bg: 'aurora', code: 'jade' },
    { id: 'starfall', name: 'Starfall', ui: 'studio-night', bg: 'void', code: 'neon' },
    { id: 'meadow', name: 'Meadow', ui: 'aurora', bg: 'meadow', code: 'garden' },
    { id: 'paper', name: 'Paper Day', ui: 'lyra-dawn', bg: 'paper', code: 'ink' },
    { id: 'rose-nebula', name: 'Rose Nebula', ui: 'rose-nebula', bg: 'nebula', code: 'rose' },
    { id: 'deep-ocean', name: 'Deep Ocean', ui: 'deep-ocean', bg: 'abyss', code: 'coral' },
    { id: 'ember-hearth', name: 'Ember Hearth', ui: 'ember-hearth', bg: 'hearth', code: 'amber' },
    { id: 'twilight', name: 'Twilight', ui: 'twilight', bg: 'dusk', code: 'dusk' },
    { id: 'sakura-morning', name: 'Sakura Morning', ui: 'sakura-morning', bg: 'blossom', code: 'plum' },
    { id: 'moon-mist', name: 'Moon Mist', ui: 'moon-mist', bg: 'mist', code: 'moonlight' },
    { id: 'slate-frost', name: 'Slate Frost', ui: 'slate-frost', bg: 'slate', code: 'frost' },
    { id: 'graphite', name: 'Graphite', ui: 'graphite', bg: 'graphite', code: 'ash' },
    { id: 'matcha-latte', name: 'Matcha Latte', ui: 'matcha-latte', bg: 'latte', code: 'matcha' }
  ];
  //#endregion

  //#region [Apply]
  var base = (document.currentScript && document.currentScript.src || '').replace(/js\/_theme\.js.*$/, 'css/themes/');
  // Đi qua S.prefs khi đã có (_store.js nạp sau): hộp Themes giữ lựa chọn trong bản nháp tới khi bấm Save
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
