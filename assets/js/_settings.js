/**
 * <summary>
 * [Settings] Cài đặt của vùng code: font chữ (vài font có sẵn nạp từ Google Fonts + font tự nhập),
 * cỡ chữ mặc định theo nấc cố định, zoom (Ctrl + lăn chuột, Ctrl+= / Ctrl+- / Ctrl+0), minimap, ngắt dòng, ligature,
 * vẽ toán tử thành ký hiệu, tự sửa => / =< (_op-symbols.js),
 * gợi ý code: ngôn ngữ tài liệu (English / Tiếng Việt) và bật/tắt snippet.
 * Mọi cài đặt lưu trong localStorage (S.prefs) và áp ngay cho mọi editor qua S.settings.on(...).
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';
  var esc = S.ui.esc;

  //#region [Data]
  /** <summary>Các nấc cỡ chữ (px). Cỡ mặc định và zoom đều đi theo các nấc này.</summary> */
  var SIZES = [10, 11, 12, 13, 14, 15, 16, 17, 18, 20, 22, 24, 26, 28, 32, 36];

  /**
   * <summary>Font có sẵn. gf = tên trên Google Fonts (nạp lười khi được chọn), lig = font có ligature.</summary>
   */
  var FONTS = [
    { id: 'system', name: 'System mono', note: 'Cascadia Code or Consolas on Windows, Menlo on Mac', css: "'Cascadia Code', Consolas, Menlo, 'Courier New', monospace", lig: true },
    { id: 'jetbrains', name: 'JetBrains Mono', note: 'Tall letters, made for code', gf: 'JetBrains Mono', lig: true },
    { id: 'fira', name: 'Fira Code', note: 'Popular, with arrow ligatures', gf: 'Fira Code', lig: true },
    { id: 'source', name: 'Source Code Pro', note: 'Clean and calm, by Adobe', gf: 'Source Code Pro' },
    { id: 'plex', name: 'IBM Plex Mono', note: 'Friendly curves', gf: 'IBM Plex Mono' },
    { id: 'roboto', name: 'Roboto Mono', note: 'Round and compact', gf: 'Roboto Mono' },
    { id: 'geist', name: 'Geist Mono', note: 'Modern and sharp', gf: 'Geist Mono' },
    { id: 'redhat', name: 'Red Hat Mono', note: 'Wide and easy to read', gf: 'Red Hat Mono' },
    { id: 'space', name: 'Space Mono', note: 'Retro, with character', gf: 'Space Mono' },
    { id: 'ubuntu', name: 'Ubuntu Mono', note: 'Narrow, fits more on a line', gf: 'Ubuntu Mono' },
    { id: 'inconsolata', name: 'Inconsolata', note: 'Light and slim', gf: 'Inconsolata' }
  ];

  // docsLang: ngôn ngữ tài liệu của gợi ý code (hover, chữ ký hàm, mô tả snippet): 'en' | 'vi'. Giao diện vẫn chỉ tiếng Anh.
  // codeLens: dòng "N references" phía trên hàm và biến cấp tệp (_symbols.js)
  // opSymbols: vẽ == ~= <= >= .. ... :: thành ký hiệu (chỉ hiển thị); fixOps: gõ => / =< tự thành >= / <=
  var DEF = { font: 'system', customFont: '', fontSize: 14, zoom: 0, minimap: true, wrap: 'off', ligatures: true, docsLang: 'en', snippets: true, callParens: true, suggestDocs: false, codeLens: true, autoSave: 'off', popupSize: 13, opSymbols: true, fixOps: true, eventKey: 'Ctrl+Alt+E', bracketPairs: true, nameColors: true };
  var KEY = { font: 'edFont', customFont: 'edCustomFont', fontSize: 'edFontSize', zoom: 'edZoom', minimap: 'minimap', wrap: 'wrap', ligatures: 'edLigatures', docsLang: 'docsLang', snippets: 'edSnippets', callParens: 'edCallParens', suggestDocs: 'edSuggestDocs', codeLens: 'edCodeLens', autoSave: 'autoSave', popupSize: 'edPopupSize', opSymbols: 'edOpSymbols', fixOps: 'edFixOps', eventKey: 'kbEvent', bracketPairs: 'edBracketPairs', nameColors: 'edNameColors' };
  // popupSize: cỡ chữ (px) của hover, gợi ý tham số và phần tài liệu cạnh khung gợi ý; 0 = theo cỡ chữ code (đổi theo zoom).
  var POPUP_SIZES = [{ v: 0, name: 'Same as code' }, { v: 11, name: '11' }, { v: 12, name: '12' }, { v: 13, name: '13' }, { v: 14, name: '14' }, { v: 15, name: '15' }, { v: 16, name: '16' }, { v: 18, name: '18' }];
  // autoSave: 'off' | 'delay' (1 giây sau khi ngừng gõ) | 'focus' (khi rời editor hoặc cửa sổ)
  var AUTO_SAVE = [{ id: 'off', name: 'Off' }, { id: 'delay', name: 'After 1 second' }, { id: 'focus', name: 'When leaving the editor' }];
  // eventKey: phím tắt mở hộp "Register event" (người dùng tự đổi được). Không dùng Ctrl+O: trùng "Mở tệp" của trình duyệt.
  // Tổ hợp trình duyệt giữ (trang web không chặn được) hoặc editor đã dùng thì không cho đặt.
  var KEY_TAKEN = ['Ctrl+N', 'Ctrl+T', 'Ctrl+W', 'Ctrl+Shift+N', 'Ctrl+Shift+T', 'Ctrl+Shift+W', 'Ctrl+Tab', 'Ctrl+Shift+Tab', 'Alt+F4', 'Ctrl+S', 'Ctrl+Alt+S',
    'Ctrl+C', 'Ctrl+V', 'Ctrl+X', 'Ctrl+Z', 'Ctrl+Y', 'Ctrl+A', 'Ctrl+F', 'Ctrl+H', 'Ctrl+B', 'Ctrl+Shift+E', 'Ctrl+Shift+F', 'Ctrl+Shift+M', 'Ctrl+Shift+H',
    'Ctrl+Space', 'Ctrl+Shift+Space', 'Ctrl+/', 'Ctrl+.', 'Ctrl+,', 'Alt+N', 'Alt+W', 'Alt+Z', 'Alt+Shift+T', 'Ctrl+\\', 'F1', 'F2', 'F5', 'F8', 'F11', 'F12', 'Ctrl+R', 'Ctrl+L', 'Ctrl+P', 'Ctrl+D', 'Ctrl+K', 'Ctrl+G'];
  /** <summary>Tên tổ hợp phím của sự kiện bàn phím, dạng "Ctrl+Alt+E" (theo vị trí phím, không phụ thuộc bộ gõ). null nếu chỉ là phím bổ trợ.</summary> */
  function comboOf(e){
    var c = e.code || '', k;
    if (/^Key[A-Z]$/.test(c)) k = c.slice(3);
    else if (/^Digit\d$/.test(c)) k = c.slice(5);
    else if (/^F\d{1,2}$/.test(c)) k = c;
    else if (c === 'Space') k = 'Space';
    else if (/^(Shift|Control|Alt|Meta)/.test(c) || !e.key || e.key.length !== 1) return null;
    else k = e.key.toUpperCase();
    return (e.ctrlKey || e.metaKey ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : '') + (e.shiftKey ? 'Shift+' : '') + k;
  }
  var DOC_LANGS = [{ id: 'en', name: 'English' }, { id: 'vi', name: 'Tiếng Việt' }];
  var subs = [];

  function get(k){ return S.prefs.get(KEY[k], DEF[k]); }
  function set(k, v){
    S.prefs.set(KEY[k], v);
    if (k === 'font' || k === 'customFont') loadFont(fontOf());
    if (k === 'popupSize') applyPopup();
    subs.forEach(function(f){ f(k, v); });
  }
  function fontOf(id){ id = id || get('font'); return FONTS.filter(function(f){ return f.id === id; })[0] || (id === 'custom' ? null : FONTS[0]); }
  //#endregion

  //#region [Font]
  var loaded = {};

  /** <summary>Chuỗi font-family cho Monaco theo lựa chọn hiện tại.</summary> */
  function family(){
    var f = fontOf(), fb = FONTS[0].css;
    if (!f) { var c = get('customFont').trim(); return c ? '"' + c.replace(/["\\]/g, '') + '", ' + fb : fb; }
    return f.gf ? '"' + f.gf + '", ' + fb : f.css;
  }

  /**
   * <summary>Nạp CSS của một font Google (một lần), xong thì báo Monaco đo lại cỡ ký tự.</summary>
   * <returns>Promise khi font đã sẵn sàng (hoặc lỗi mạng: vẫn resolve, dùng font dự phòng).</returns>
   */
  function loadFont(f){
    if (!f || !f.gf) return Promise.resolve();
    if (!loaded[f.id]) {
      var l = document.createElement('link');
      l.rel = 'stylesheet';
      l.href = 'https://fonts.googleapis.com/css2?family=' + encodeURIComponent(f.gf).replace(/%20/g, '+') + ':wght@400;700&display=swap';
      loaded[f.id] = new Promise(function(res){ l.onload = l.onerror = res; document.head.appendChild(l); })
        .then(function(){ return document.fonts ? Promise.all([document.fonts.load('400 14px "' + f.gf + '"'), document.fonts.load('700 14px "' + f.gf + '"')]) : null; })
        .catch(function(){})
        .then(function(){ if (window.monaco) monaco.editor.remeasureFonts(); });
    }
    return loaded[f.id];
  }
  //#endregion

  //#region [Size + zoom]
  /** <summary>Vị trí gần nhất của một cỡ chữ trong SIZES.</summary> */
  function stepOf(px){
    var best = 0;
    SIZES.forEach(function(s, i){ if (Math.abs(s - px) < Math.abs(SIZES[best] - px)) best = i; });
    return best;
  }

  /** <summary>Cỡ chữ đang dùng = cỡ mặc định dịch đi "zoom" nấc.</summary> */
  function fontSize(){
    var i = Math.max(0, Math.min(SIZES.length - 1, stepOf(get('fontSize')) + get('zoom')));
    return SIZES[i];
  }

  /** <summary>Zoom thêm/bớt một nấc (d = +1 | -1), hoặc 0 để về cỡ mặc định.</summary> */
  function zoom(d){
    var base = stepOf(get('fontSize')), z = d ? get('zoom') + d : 0;
    z = Math.max(-base, Math.min(SIZES.length - 1 - base, z));
    if (z !== get('zoom')) set('zoom', z);
  }
  //#endregion

  //#region [Monaco]
  /** <summary>Các tùy chọn Monaco phụ thuộc cài đặt (dùng khi tạo editor và khi cài đặt đổi).</summary> */
  function monacoOptions(){
    var f = fontOf(), size = fontSize();
    return {
      fontFamily: family(), fontSize: size, lineHeight: Math.round(size * 1.5),
      fontLigatures: get('ligatures') && (!f || !!f.lig),
      minimap: { enabled: get('minimap') }, wordWrap: get('wrap'), codeLens: get('codeLens'),
      bracketPairColorization: { enabled: get('bracketPairs') }
    };
  }
  //#endregion

  //#region [Dialog]
  var SAMPLE = 'hp ~= 0 -- 0O 1lI =>';

  /**
   * <summary>Hộp "Editor settings": font, cỡ chữ, minimap, ngắt dòng, ligature, gợi ý code, mục Problems. Đổi là áp ngay.</summary>
   * <param name="section">Tùy chọn: tab mở sẵn ('font' | 'editor' | 'suggest' | 'problems'); không ghi thì mở tab lần trước.</param>
   */
  function open(section){
    FONTS.forEach(loadFont); // nạp hết để xem trước đúng font
    // Các nhóm cài đặt (tab); nhớ tab mở lần trước
    var TABS = [
      { id: 'font', name: 'Font and size', icon: 'fa-solid fa-font' },
      { id: 'editor', name: 'Editor', icon: 'fa-solid fa-sliders' },
      { id: 'suggest', name: 'Code suggestions', icon: 'fa-solid fa-wand-magic-sparkles' },
      { id: 'problems', name: 'Problems', icon: 'fa-solid fa-triangle-exclamation' }
    ];
    var tab = typeof section === 'string' && TABS.some(function(t){ return t.id === section; }) ? section : S.prefs.get('settingsTab', 'font');
    if (!TABS.some(function(t){ return t.id === tab; })) tab = 'font';

    function pane(){
      var cur = get('font'), base = get('fontSize'), z = get('zoom');
      var cards = FONTS.map(function(f){
        return '<button class="th-card fs-card' + (f.id === cur ? ' on' : '') + '" data-font="' + f.id + '">' +
          '<span class="fs-sample" style="font-family:' + esc(f.gf ? '"' + f.gf + '", monospace' : f.css) + '">' + esc(SAMPLE) + '</span>' +
          '<b>' + esc(f.name) + '</b><small>' + esc(f.note) + '</small></button>';
      }).join('');
      var cf = get('customFont');
      cards += '<div class="th-card fs-card fs-custom' + (cur === 'custom' ? ' on' : '') + '" data-font="custom">' +
        '<span class="fs-sample" style="font-family:' + esc(cf ? '"' + cf.replace(/["\\]/g, '') + '", monospace' : 'monospace') + '">' + esc(SAMPLE) + '</span>' +
        '<b>Custom font</b><div class="field"><input id="fsCustom" spellcheck="false" placeholder="Name of a font on this computer" value="' + esc(cf) + '"></div></div>';

      var sizes = SIZES.map(function(s){ return '<button class="fs-step' + (s === base ? ' on' : '') + '" data-size="' + s + '">' + s + '</button>'; }).join('');

      if (tab === 'font') return '<h4 class="fs-h"><i class="fa-solid fa-font"></i> Font</h4><div class="th-grid fs-grid">' + cards + '</div>' +
        '<h4 class="fs-h"><i class="fa-solid fa-text-height"></i> Default size</h4><div class="fs-steps">' + sizes + '</div>' +
        '<p class="fs-zoom">Ctrl + mouse wheel, Ctrl+= and Ctrl+- zoom by one step. Ctrl+0 goes back to the default.' +
          (z ? ' <b>Now zoomed to ' + fontSize() + 'px.</b> <button class="btn" data-zoom-reset>Reset zoom</button>' : '') + '</p>';
      if (tab === 'editor') return '<h4 class="fs-h"><i class="fa-solid fa-sliders"></i> View</h4><div class="fs-toggles">' +
          toggle('minimap', 'Minimap', 'A small map of the file on the right side', get('minimap')) +
          toggle('wrap', 'Word wrap', 'Wrap long lines to fit the editor (Alt+Z)', get('wrap') === 'on') +
          toggle('ligatures', 'Font ligatures', 'Join symbols like => and != when the font supports it', get('ligatures')) +
          toggle('opSymbols', 'Operator symbols', 'Show ~= as ≠, <= as ≤, >= as ≥ with any font. Only the look changes, the file keeps the real text', get('opSymbols')) +
        '</div>' +
        '<h4 class="fs-h"><i class="fa-solid fa-keyboard"></i> Typing</h4><div class="fs-toggles">' +
          toggle('fixOps', 'Fix reversed operators', 'Typing => becomes >= and =< becomes <=. Ctrl+Z undoes the fix', get('fixOps')) +
        '</div>' +
        '<h4 class="fs-h"><i class="fa-regular fa-floppy-disk"></i> Saving</h4><div class="fs-toggles">' +
          '<div class="fs-toggle fs-choice"><span><b>Auto save</b><small>Your code is saved only as files on your computer. Ctrl+S saves the current file, Ctrl+Alt+S saves all. The status bar shows what is not saved yet.</small>' +
            '<span class="fs-steps fs-langs">' + AUTO_SAVE.map(function(a){ return '<button class="fs-step' + (a.id === get('autoSave') ? ' on' : '') + '" data-autosave="' + a.id + '">' + esc(a.name) + '</button>'; }).join('') + '</span></span></div>' +
        '</div>' +
        '<h4 class="fs-h"><i class="fa-solid fa-diagram-project"></i> References</h4><div class="fs-toggles">' +
          toggle('codeLens', 'Reference counts', 'Show “N references” above functions and file-level variables', get('codeLens')) +
        '</div>';
      if (tab === 'problems') return S.diagnostics ? S.diagnostics.settingsHtml() : '';
      return '<h4 class="fs-h"><i class="fa-solid fa-language"></i> Language</h4><div class="fs-toggles">' +
          '<div class="fs-toggle fs-choice"><span><b>Docs language</b><small>Used in suggestions, hovers, function signatures and problem messages</small>' +
            '<span class="fs-steps fs-langs">' + DOC_LANGS.map(function(l){ return '<button class="fs-step' + (l.id === get('docsLang') ? ' on' : '') + '" data-doclang="' + l.id + '">' + esc(l.name) + '</button>'; }).join('') + '</span></span></div>' +
        '</div>' +
        '<h4 class="fs-h"><i class="fa-solid fa-message"></i> Popups</h4><div class="fs-toggles">' +
          '<div class="fs-toggle fs-choice fs-wide"><span><b>Popup text size</b><small>Hovers, parameter hints and the docs beside suggestions. A fixed size does not grow with code zoom</small>' +
            '<span class="fs-steps fs-langs">' + POPUP_SIZES.map(function(o){ return '<button class="fs-step' + (o.v === (+get('popupSize') || 0) ? ' on' : '') + '" data-popsize="' + o.v + '">' + esc(o.name) + '</button>'; }).join('') + '</span></span></div>' +
        '</div>' +
        '<h4 class="fs-h"><i class="fa-solid fa-wand-magic-sparkles"></i> Suggestion list</h4><div class="fs-toggles">' +
          toggle('snippets', 'Snippets', 'Suggest code templates like for, if, function, class', get('snippets')) +
          toggle('callParens', 'Add parentheses to functions', 'Picking a function adds ( ) with its parameters to fill in', get('callParens')) +
          toggle('suggestDocs', 'Show docs beside suggestions', 'Off keeps the list compact. Ctrl+Space while the list is open shows or hides the docs', get('suggestDocs')) +
        '</div>' +
        '<h4 class="fs-h"><i class="fa-regular fa-keyboard"></i> Shortcuts</h4><div class="fs-toggles">' +
          '<div class="fs-toggle fs-choice"><span><b>Register a Mini World event</b><small>Opens the box that inserts ScriptSupportEvent:registerEvent. Click the key, then press the new one (Esc cancels)</small>' +
            '<span class="fs-steps"><button class="fs-step on fs-kbd" data-kbrec="eventKey"><kbd>' + esc(get('eventKey')) + '</kbd></button>' +
            (get('eventKey') !== DEF.eventKey ? '<button class="fs-step" data-kbreset="eventKey">Reset to ' + DEF.eventKey + '</button>' : '') + '</span></span></div>' +
        '</div>';
    }
    function toggle(k, label, note, on){
      return '<label class="fs-toggle"><input type="checkbox" data-opt="' + k + '"' + (on ? ' checked' : '') + '><span class="fs-sw" aria-hidden="true"></span><span><b>' + label + '</b><small>' + note + '</small></span></label>';
    }

    S.ui.dialog({
      title: 'Editor settings', wide: true,
      html: '<div class="th-tabs fs-tabs" id="fsTabs" role="tablist">' + TABS.map(function(t){
          return '<button role="tab" data-fstab="' + t.id + '"><i class="' + t.icon + '"></i> ' + t.name + '</button>';
        }).join('') + '</div><div class="fs-pane" id="fsPane" role="tabpanel"></div>',
      onOpen: function(d){
        var p = d.querySelector('#fsPane');
        function draw(){ var y = p.scrollTop; p.innerHTML = pane(); p.scrollTop = y; }
        function showTab(id){
          tab = id; S.prefs.set('settingsTab', id);
          d.querySelectorAll('[data-fstab]').forEach(function(b){ var on = b.dataset.fstab === id; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
          p.innerHTML = pane(); p.scrollTop = 0;
        }
        showTab(tab);
        // Hộp thoại tự focus ô nhập đầu tiên (làm cuộn xuống): đưa focus về tab đang mở
        setTimeout(function(){ var b = d.querySelector('[data-fstab].on'); if (b) b.focus({ preventScroll: true }); p.scrollTop = 0; }, 0);
        d.addEventListener('click', function(e){
          var tb = e.target.closest('[data-fstab]');
          if (tb) { showTab(tb.dataset.fstab); return; }
          var c = e.target.closest('[data-font]'), s = e.target.closest('[data-size]'), dl = e.target.closest('[data-doclang]'), dg = e.target.closest('[data-dg-sev]');
          var kr = e.target.closest('[data-kbrec]'), kz = e.target.closest('[data-kbreset]');
          if (kz) { set(kz.dataset.kbreset, DEF[kz.dataset.kbreset]); draw(); return; }
          if (kr) { recordKey(kr, kr.dataset.kbrec); return; }
          var as = e.target.closest('[data-autosave]');
          if (as) { set('autoSave', as.dataset.autosave); draw(); return; }
          var ps = e.target.closest('[data-popsize]');
          if (ps) { set('popupSize', +ps.dataset.popsize); draw(); return; }
          if (dg) { S.diagnostics.setRule(dg.dataset.dgRule, dg.dataset.dgSev); draw(); }
          else if (dl) { set('docsLang', dl.dataset.doclang); draw(); }
          else if (e.target.closest('[data-zoom-reset]')) { zoom(0); draw(); }
          else if (s) { set('zoom', 0); set('fontSize', +s.dataset.size); draw(); }
          else if (c && !e.target.closest('input')) {
            if (c.dataset.font === 'custom' && !get('customFont').trim()) { d.querySelector('#fsCustom').focus(); return; }
            set('font', c.dataset.font); draw();
          }
        });
        /** <summary>Chờ người dùng bấm tổ hợp phím mới cho một phím tắt.</summary> */
        function recordKey(btn, k){
          btn.innerHTML = '<kbd>Press keys…</kbd>'; btn.classList.add('rec');
          function onKey(ev){
            if (/^(Shift|Control|Alt|Meta)/.test(ev.code || '')) return;
            ev.preventDefault(); ev.stopPropagation();
            if (ev.key === 'Escape') return done();
            var c = comboOf(ev);
            if (!c) return;
            if (!/^F\d/.test(c.replace(/^(Ctrl\+|Alt\+|Shift\+)+/, '')) && !/^(Ctrl|Alt)\+/.test(c)) { S.ui.toast('Use Ctrl or Alt with a key, or an F key.', 'err'); return; }
            if (KEY_TAKEN.indexOf(c) >= 0) { S.ui.toast(c + ' is already used by the browser or the editor. Try another.', 'err'); return; }
            set(k, c); done();
          }
          function done(){ document.removeEventListener('keydown', onKey, true); draw(); }
          document.addEventListener('keydown', onKey, true);
        }
        d.addEventListener('change', function(e){
          var o = e.target.dataset.opt;
          if (o) set(o, o === 'wrap' ? (e.target.checked ? 'on' : 'off') : e.target.checked);
        });
        d.addEventListener('input', function(e){
          if (e.target.id === 'dgIgnore') { S.diagnostics.setIgnore(e.target.value); return; }
          if (e.target.id !== 'fsCustom') return;
          var v = e.target.value;
          set('customFont', v.trim());
          if (v.trim()) set('font', 'custom');
          var card = e.target.closest('.fs-card');
          d.querySelectorAll('.fs-card').forEach(function(x){ x.classList.toggle('on', x === card && !!v.trim()); });
          card.querySelector('.fs-sample').style.fontFamily = v.trim() ? '"' + v.trim().replace(/["\\]/g, '') + '", monospace' : 'monospace';
        });
      }
    });
  }
  //#endregion

  /**
   * <summary>Cỡ chữ của khung nổi (hover, gợi ý tham số, tài liệu gợi ý): cố định, không theo zoom vùng code.
   * Ghi vào biến CSS --pop-fs + lớp body.pop-fixed; CSS ở module-components/shell/_groups.css.</summary>
   */
  function applyPopup(){
    var px = +get('popupSize') || 0, root = document.documentElement;
    document.body.classList.toggle('pop-fixed', px > 0);
    if (px > 0) root.style.setProperty('--pop-fs', px + 'px'); else root.style.removeProperty('--pop-fs');
  }

  loadFont(fontOf());
  applyPopup();

  S.settings = {
    SIZES: SIZES, FONTS: FONTS, DOC_LANGS: DOC_LANGS, comboOf: comboOf,
    /** <summary>Sự kiện bàn phím có đúng phím tắt đã đặt (vd. 'eventKey') không.</summary> */
    isKey: function(e, k){ return comboOf(e) === get(k); },
    get: get, set: set, fontSize: fontSize, zoom: zoom, monaco: monacoOptions, open: open,
    /** <summary>Đăng ký hàm chạy khi một cài đặt đổi: fn(key, value).</summary> */
    on: function(fn){ subs.push(fn); }
  };
})(window.Studio = window.Studio || {});
