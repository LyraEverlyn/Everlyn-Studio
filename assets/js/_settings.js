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
  // opSymbols: vẽ == ~= <= >= :: thành ký hiệu (chỉ hiển thị); opDots: vẽ thêm .. ... thành chấm giữa dòng (mặc định tắt, người dùng không thích); fixOps: gõ => / =< tự thành >= / <=
  var DEF = { font: 'system', customFont: '', fontSize: 14, zoom: 0, minimap: true, wrap: 'off', ligatures: true, docsLang: 'en', snippets: true, callParens: true, suggestDocs: false, codeLens: true, autoSave: 'off', popupSize: 13, opSymbols: true, opDots: false, fixOps: true, eventKey: 'Ctrl+Alt+E', idKey: 'Ctrl+Alt+I', bracketPairs: true, nameColors: true,
    // Bật/tắt từng tính năng nhỏ (tab Features)
    mwColors: true, showUnused: true, lineNumbers: true, folding: true, indentGuides: true, stickyScroll: false, whitespace: 'selection',
    cursorStyle: 'line', cursorBlink: true, smoothScroll: true, autoClose: true, dragText: true, suggestOnType: true, paramHints: true, hover: true,
    highlightRefs: true, selectionHighlight: true, eventButton: true, idButton: true, idHover: true, idSuggest: true, cleanButton: true, autoRescan: true,
    // colorCodes: ô màu cạnh mã màu Mini World trong chuỗi + hover; colorPicker: gõ #c trong chuỗi tự mở bảng chọn màu (_color-codes.js)
    colorCodes: true, colorPicker: true, colorText: true,
    // mwEventColor: tô tên sự kiện trong registerEvent bằng màu riêng; tắt = màu chuỗi như mọi chuỗi khác
    mwEventColor: false,
    // restoreSession: mở lại tab, chia màn hình, con trỏ/cuộn, Explorer, tìm kiếm của dự án; reopenLast: vào trang thì mở lại dự án lần trước
    restoreSession: true, reopenLast: true };
  var KEY = { font: 'edFont', customFont: 'edCustomFont', fontSize: 'edFontSize', zoom: 'edZoom', minimap: 'minimap', wrap: 'wrap', ligatures: 'edLigatures', docsLang: 'docsLang', snippets: 'edSnippets', callParens: 'edCallParens', suggestDocs: 'edSuggestDocs', codeLens: 'edCodeLens', autoSave: 'autoSave', popupSize: 'edPopupSize', opSymbols: 'edOpSymbols', opDots: 'edOpDots', fixOps: 'edFixOps', eventKey: 'kbEvent', idKey: 'kbId', bracketPairs: 'edBracketPairs', nameColors: 'edNameColors',
    mwColors: 'edMwColors', showUnused: 'edShowUnused', lineNumbers: 'edLineNumbers', folding: 'edFolding', indentGuides: 'edIndentGuides', stickyScroll: 'edStickyScroll',
    whitespace: 'edWhitespace', cursorStyle: 'edCursorStyle', cursorBlink: 'edCursorBlink', smoothScroll: 'edSmoothScroll', autoClose: 'edAutoClose', dragText: 'edDragText',
    suggestOnType: 'edSuggestOnType', paramHints: 'edParamHints', hover: 'edHover', highlightRefs: 'edHighlightRefs', selectionHighlight: 'edSelectionHighlight',
    eventButton: 'edEventButton', idButton: 'edIdButton', idHover: 'edIdHover', idSuggest: 'edIdSuggest', cleanButton: 'edCleanButton', autoRescan: 'autoRescan', colorCodes: 'edColorCodes', colorPicker: 'edColorPicker', colorText: 'edColorText', mwEventColor: 'edMwEventColor', restoreSession: 'restoreSession', reopenLast: 'reopenLast' };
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
  /** <summary>Phím tắt người dùng tự đặt (không được trùng nhau).</summary> */
  var SHORTCUTS = ['eventKey', 'idKey'];
  var DOC_LANGS = [{ id: 'en', name: 'English' }, { id: 'vi', name: 'Tiếng Việt' }];

  /**
   * <summary>Tab Features: mọi tính năng nhỏ bật/tắt được, theo nhóm. k = khóa cài đặt, ch = các lựa chọn (không có = công tắc).</summary>
   */
  var FEATURES = [
    { g: 'View', icon: 'fa-solid fa-eye', items: [
      { k: 'minimap', name: 'Minimap', note: 'A small map of the file on the right side' },
      { k: 'wrap', name: 'Word wrap', note: 'Wrap long lines to fit the editor (Alt+Z)' },
      { k: 'lineNumbers', name: 'Line numbers', note: 'Numbers on the left of each line' },
      { k: 'folding', name: 'Code folding', note: 'Arrows beside functions, ifs, loops and --#region to fold them' },
      { k: 'indentGuides', name: 'Indent guides', note: 'Thin lines that show each indent level' },
      { k: 'stickyScroll', name: 'Sticky scroll', note: 'Keep the current function and block headers at the top while you scroll' },
      { k: 'smoothScroll', name: 'Smooth scrolling', note: 'Animate scrolling instead of jumping' },
      { k: 'whitespace', name: 'Show spaces and tabs', note: 'Draw dots for spaces and arrows for tabs', ch: [['none', 'Never'], ['selection', 'In selection'], ['all', 'Always']] },
      { k: 'cursorStyle', name: 'Cursor shape', note: 'How the text cursor looks', ch: [['line', 'Line'], ['block', 'Block'], ['underline', 'Underline']] },
      { k: 'cursorBlink', name: 'Blinking cursor', note: 'Off keeps the cursor solid' }
    ] },
    { g: 'Colors', icon: 'fa-solid fa-palette', items: [
      { k: 'nameColors', name: 'Colors by meaning', note: 'Different colors for local variables, parameters, functions, globals and fields (Themes › Syntax colors)' },
      { k: 'mwColors', name: 'Mini World API colors', note: 'Own colors for modules, API functions and constants' },
      { k: 'mwEventColor', name: 'Event name color', note: 'Event names in registerEvent("Game.Start", ...) get their own color. Off keeps the normal string color' },
      { k: 'bracketPairs', name: 'Colored bracket pairs', note: 'Each pair of ( ) [ ] { } gets its own color' },
      { k: 'showUnused', name: 'Fade unused code', note: 'Unused variables, parameters and functions look faded' },
      { k: 'ligatures', name: 'Font ligatures', note: 'Join symbols like => and != when the font supports it' },
      { k: 'opSymbols', name: 'Operator symbols', note: 'Show ~= as ≠, <= as ≤, >= as ≥ with any font. The file keeps the real text' },
      { k: 'opDots', name: 'Centered dots for ..', note: 'With Operator symbols on, also draw .. and ... as dots in the middle of the line (··). Off keeps normal dots' },
      { k: 'colorCodes', name: 'Mini World color codes', note: 'A color swatch before #R #G #B #W #K #Y and #cFF8800 inside strings. Click it to pick a color, hover to see what #L #n #b mean' },
      { k: 'colorText', name: 'Color text by color codes', note: 'Text after a color code shows that color, #L underlines it, #b makes it blink softly and #n resets. Carries on through strings joined with ..' }
    ] },
    { g: 'Typing', icon: 'fa-solid fa-keyboard', items: [
      { k: 'autoClose', name: 'Close brackets and quotes', note: 'Typing ( [ { " or \' adds the closing one' },
      { k: 'fixOps', name: 'Fix reversed operators', note: 'Typing => becomes >= and =< becomes <=. Ctrl+Z undoes the fix' },
      { k: 'colorPicker', name: 'Color picker on #c', note: 'Typing #c inside a string opens a color picker below the cursor. You can keep typing the hex digits' },
      { k: 'dragText', name: 'Drag selected text', note: 'Move selected code by dragging it with the mouse' }
    ] },
    { g: 'Code suggestions', icon: 'fa-solid fa-wand-magic-sparkles', items: [
      { k: 'suggestOnType', name: 'Suggest while typing', note: 'Off: the list only opens with Ctrl+Space' },
      { k: 'snippets', name: 'Snippets', note: 'Suggest code templates like for, if, function, class' },
      { k: 'callParens', name: 'Add parentheses to functions', note: 'Picking a function adds ( ) with its parameters to fill in' },
      { k: 'suggestDocs', name: 'Docs beside suggestions', note: 'Off keeps the list compact. Ctrl+Space while the list is open shows or hides the docs' },
      { k: 'paramHints', name: 'Parameter hints', note: 'Show the function signature while you type its arguments' },
      { k: 'hover', name: 'Hover popups', note: 'Docs, types and problems when the mouse rests on a name' }
    ] },
    { g: 'References', icon: 'fa-solid fa-diagram-project', items: [
      { k: 'highlightRefs', name: 'Highlight uses of a name', note: 'Mark every place the variable or function under the cursor is used' },
      { k: 'selectionHighlight', name: 'Highlight same text', note: 'Mark other copies of the selected text' },
      { k: 'codeLens', name: 'Reference counts', note: 'Show “N references” above functions and file-level variables' }
    ] },
    { g: 'Session', icon: 'fa-solid fa-clock-rotate-left', items: [
      { k: 'restoreSession', name: 'Restore my session', note: 'Opening a project brings back its tabs, split editors, cursor and scroll position in each file, folded code, open folders in the Explorer and your last search. Only positions are kept in the browser, never your code' },
      { k: 'reopenLast', name: 'Reopen the last project', note: 'Coming back to Everlyn Studio opens the project you were working on. If the browser asks for permission again, Get started shows a one-click Resume button' }
    ] },
    { g: 'Tools', icon: 'fa-solid fa-toolbox', items: [
      { k: 'eventButton', name: 'Event button', note: 'The bolt “Event” button on the bar below the editor. The shortcut still works when it is hidden' },
      { k: 'idButton', name: 'ID button', note: 'The “# ID” button on the bar below the editor that inserts block, item and creature IDs. The shortcut still works when it is hidden' },
      { k: 'idHover', name: 'ID names on hover', note: 'Resting the mouse on a number where the code expects a block, item or creature ID shows its name' },
      { k: 'idSuggest', name: 'Suggest IDs by name', note: 'Where the code expects an ID, suggestions list blocks, items or creatures by name and insert the number' },
      { k: 'cleanButton', name: 'Code cleanup button', note: 'The broom button on the bar below the editor' },
      { k: 'autoRescan', name: 'Watch the project folder', note: 'Check for files changed outside Studio every 10 seconds and when you come back. Off: use File › Reload from disk' },
      { k: 'autoSave', name: 'Auto save', note: 'Save files by themselves', ch: [['off', 'Off'], ['delay', 'After 1 second'], ['focus', 'When leaving the editor']] }
    ] }
  ];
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
      bracketPairColorization: { enabled: get('bracketPairs') },
      showUnused: get('showUnused'), lineNumbers: get('lineNumbers') ? 'on' : 'off', folding: get('folding'),
      guides: { indentation: get('indentGuides') }, stickyScroll: { enabled: get('stickyScroll') },
      renderWhitespace: get('whitespace'), cursorStyle: get('cursorStyle'), cursorBlinking: get('cursorBlink') ? 'smooth' : 'solid',
      smoothScrolling: get('smoothScroll'), dragAndDrop: get('dragText'),
      autoClosingBrackets: get('autoClose') ? 'languageDefined' : 'never', autoClosingQuotes: get('autoClose') ? 'languageDefined' : 'never',
      quickSuggestions: get('suggestOnType') ? { other: 'on', comments: 'off', strings: 'off' } : { other: 'off', comments: 'off', strings: 'off' },
      suggestOnTriggerCharacters: get('suggestOnType'), parameterHints: { enabled: get('paramHints') }, hover: { enabled: get('hover') },
      occurrencesHighlight: get('highlightRefs') ? 'singleFile' : 'off', selectionHighlight: get('selectionHighlight')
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
      { id: 'problems', name: 'Problems', icon: 'fa-solid fa-triangle-exclamation' },
      { id: 'features', name: 'Features', icon: 'fa-solid fa-toggle-on' }
    ];
    var find = '';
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
          (z ? ' <b>Now zoomed to ' + fontSize() + 'px.</b> <button class="link-btn" data-zoom-reset><i class="fa-solid fa-rotate-left"></i> Reset zoom</button>' : '') + '</p>';
      if (tab === 'editor') return '<h4 class="fs-h"><i class="fa-solid fa-sliders"></i> View</h4><div class="fs-toggles">' +
          toggle('minimap', 'Minimap', 'A small map of the file on the right side', get('minimap')) +
          toggle('wrap', 'Word wrap', 'Wrap long lines to fit the editor (Alt+Z)', get('wrap') === 'on') +
          toggle('ligatures', 'Font ligatures', 'Join symbols like => and != when the font supports it', get('ligatures')) +
          toggle('opSymbols', 'Operator symbols', 'Show ~= as ≠, <= as ≤, >= as ≥ with any font. Only the look changes, the file keeps the real text', get('opSymbols')) +
          toggle('opDots', 'Centered dots for ..', 'Also draw .. and ... as dots in the middle of the line (··). Off keeps normal dots', get('opDots')) +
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
      if (tab === 'features') return featuresHtml();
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
          '<div class="fs-toggle fs-choice"><span><b>Insert a block, item or creature ID</b><small>Opens the ID list (on a number: pick another ID for it). Click the key, then press the new one (Esc cancels)</small>' +
            '<span class="fs-steps"><button class="fs-step on fs-kbd" data-kbrec="idKey"><kbd>' + esc(get('idKey')) + '</kbd></button>' +
            (get('idKey') !== DEF.idKey ? '<button class="fs-step" data-kbreset="idKey">Reset to ' + DEF.idKey + '</button>' : '') + '</span></span></div>' +
        '</div>';
    }
    /** <summary>Tab Features: thanh tìm + xuất/nhập cài đặt, rồi mọi công tắc theo nhóm.</summary> */
    function featuresHtml(){
      var changed = 0;
      var groups = FEATURES.map(function(G){
        return '<div class="ft-group"><h4 class="fs-h"><i class="' + G.icon + '"></i> ' + esc(G.g) + '</h4><div class="fs-toggles">' + G.items.map(function(f){
          var v = get(f.k), dv = DEF[f.k], mine = JSON.stringify(v) !== JSON.stringify(dv);
          if (mine) changed++;
          var rs = mine ? '<button class="ft-reset" data-ftreset="' + f.k + '" title="Back to default"><i class="fa-solid fa-rotate-left"></i></button>' : '';
          var key = esc((f.name + ' ' + f.note + ' ' + G.g).toLowerCase());
          if (f.ch) return '<div class="fs-toggle fs-choice" data-find="' + key + '"><span><b>' + esc(f.name) + rs + '</b><small>' + esc(f.note) + '</small>' +
            '<span class="fs-steps fs-langs">' + f.ch.map(function(c){ return '<button class="fs-step' + (c[0] === v ? ' on' : '') + '" data-ftch="' + f.k + '" data-v="' + c[0] + '">' + esc(c[1]) + '</button>'; }).join('') + '</span></span></div>';
          var on = f.k === 'wrap' ? v === 'on' : v !== false;
          return toggle(f.k, esc(f.name) + rs, esc(f.note), on).replace('<label class="fs-toggle"', '<label class="fs-toggle" data-find="' + key + '"');
        }).join('') + '</div></div>';
      }).join('');
      return '<div class="ft-bar"><div class="field ft-find"><i class="fa-solid fa-magnifying-glass"></i><input id="ftFind" spellcheck="false" placeholder="Find a feature" value="' + esc(find) + '"></div>' +
          '<button class="btn" data-ftact="import"><i class="fa-solid fa-file-import"></i> Import settings</button>' +
          '<button class="btn" data-ftact="export"><i class="fa-solid fa-file-export"></i> Export settings</button>' +
          (changed ? '<button class="btn" data-ftact="reset"><i class="fa-solid fa-rotate-left"></i> Reset ' + changed + '</button>' : '') + '</div>' +
        '<p class="ft-note">Turn any part of the editor on or off. Export settings saves everything (fonts, features, problems, themes and syntax colors) to one .json file you can import on another computer.</p>' +
        groups + '<p class="ft-none" hidden>No feature matches.</p>';
    }
    /** <summary>Ẩn các mục không khớp ô tìm.</summary> */
    function filter(root){
      var q = find.trim().toLowerCase(), any = false;
      root.querySelectorAll('.ft-group').forEach(function(G){
        var vis = 0;
        G.querySelectorAll('[data-find]').forEach(function(r){ var ok = !q || r.dataset.find.indexOf(q) >= 0; r.hidden = !ok; if (ok) vis++; });
        G.hidden = !vis; if (vis) any = true;
      });
      var n = root.querySelector('.ft-none'); if (n) n.hidden = any;
    }
    function toggle(k, label, note, on){
      return '<label class="fs-toggle"><input type="checkbox" data-opt="' + k + '"' + (on ? ' checked' : '') + '><span class="fs-sw" aria-hidden="true"></span><span><b>' + label + '</b><small>' + note + '</small></span></label>';
    }

    S.ui.dialog({
      title: 'Editor settings', wide: true,
      html: '<div class="side-dlg"><div class="th-tabs fs-tabs side-tabs" id="fsTabs" role="tablist" aria-orientation="vertical">' + TABS.map(function(t){
          return '<button role="tab" data-fstab="' + t.id + '"><i class="' + t.icon + '"></i> ' + t.name + '</button>';
        }).join('') + '</div><div class="fs-pane" id="fsPane" role="tabpanel"></div></div>',
      onOpen: function(d){
        var p = d.querySelector('#fsPane');
        function draw(){ var y = p.scrollTop; p.innerHTML = pane(); filter(p); p.scrollTop = y; }
        function showTab(id){
          tab = id; S.prefs.set('settingsTab', id);
          d.querySelectorAll('[data-fstab]').forEach(function(b){ var on = b.dataset.fstab === id; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
          p.innerHTML = pane(); filter(p); p.scrollTop = 0;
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
          var fc = e.target.closest('[data-ftch]'), fr = e.target.closest('[data-ftreset]'), fa = e.target.closest('[data-ftact]');
          if (fc) { set(fc.dataset.ftch, fc.dataset.v); draw(); return; }
          if (fr) { e.preventDefault(); set(fr.dataset.ftreset, DEF[fr.dataset.ftreset]); draw(); return; }
          if (fa) {
            if (fa.dataset.ftact === 'export') exportAll();
            else if (fa.dataset.ftact === 'import') importAll().then(function(ok){ if (ok) draw(); });
            else if (!fa.dataset.armed) { fa.dataset.armed = '1'; fa.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i> Click again to reset'; }
            else { FEATURES.forEach(function(G){ G.items.forEach(function(f){ if (JSON.stringify(get(f.k)) !== JSON.stringify(DEF[f.k])) set(f.k, DEF[f.k]); }); }); draw(); }
            return;
          }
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
            var other = SHORTCUTS.filter(function(x){ return x !== k && get(x) === c; })[0];
            if (other) { S.ui.toast(c + ' is already the shortcut for ' + (other === 'eventKey' ? 'Register event' : 'Insert ID') + '. Try another.', 'err'); return; }
            set(k, c); done();
          }
          function done(){ document.removeEventListener('keydown', onKey, true); draw(); }
          document.addEventListener('keydown', onKey, true);
        }
        d.addEventListener('change', function(e){
          var o = e.target.dataset.opt;
          if (o) { set(o, o === 'wrap' ? (e.target.checked ? 'on' : 'off') : e.target.checked); if (tab === 'features') draw(); }
        });
        d.addEventListener('input', function(e){
          if (e.target.id === 'dgIgnore') { S.diagnostics.setIgnore(e.target.value); return; }
          if (e.target.id === 'ftFind') { find = e.target.value; filter(p); return; }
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

  //#region [Settings file] Xuất / nhập toàn bộ cài đặt (.json)
  var FORMAT = 'everlyn-studio-settings';
  /** <summary>Mọi cài đặt: editor + tính năng, mức của luật Problems, theme 3 lớp, màu cú pháp tự chỉnh.</summary> */
  function snapshot(){
    var st = {};
    Object.keys(DEF).forEach(function(k){ st[k] = get(k); });
    var T = S.theme;
    return {
      format: FORMAT, version: 1, savedAt: new Date().toISOString(), settings: st,
      problems: { rules: S.prefs.get('diagRules', {}) || {}, ignore: S.prefs.get('diagIgnore', '') || '' },
      theme: T ? { ui: T.current('ui'), bg: T.current('bg'), code: T.current('code') } : null,
      syntax: S.syntax ? S.syntax.data() : null
    };
  }
  function exportAll(){
    var blob = new Blob([JSON.stringify(snapshot(), null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'everlyn-studio-settings.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function(){ URL.revokeObjectURL(a.href); }, 1000);
  }
  /** <summary>Giá trị v có hợp lệ cho cài đặt k không (cùng kiểu với mặc định, đúng danh sách lựa chọn).</summary> */
  function valid(k, v){
    var d = DEF[k];
    if (typeof v !== typeof d) return false;
    var ch = null;
    FEATURES.forEach(function(G){ G.items.forEach(function(f){ if (f.k === k && f.ch) ch = f.ch.map(function(c){ return c[0]; }); }); });
    if (ch) return ch.indexOf(v) >= 0;
    if (k === 'wrap') return v === 'on' || v === 'off';
    if (k === 'docsLang') return DOC_LANGS.some(function(l){ return l.id === v; });
    if (k === 'fontSize') return SIZES.indexOf(v) >= 0;
    if (k === 'popupSize') return POPUP_SIZES.some(function(o){ return o.v === v; });
    if (k === 'zoom') return Math.abs(v) <= SIZES.length;
    if (k === 'font') return v === 'custom' || FONTS.some(function(f){ return f.id === v; });
    if (k === 'customFont') return v.length <= 80;
    if (SHORTCUTS.indexOf(k) >= 0) return /^(Ctrl\+|Alt\+|Shift\+)*([A-Z0-9]|F\d{1,2}|Space|.)$/.test(v) && KEY_TAKEN.indexOf(v) < 0;
    return true;
  }
  /** <summary>Nhập từ đối tượng (đã đọc JSON). Trả số mục đã áp, hoặc -1 nếu không phải file cài đặt.</summary> */
  function applyAll(o){
    if (!o || typeof o !== 'object' || (o.format && o.format !== FORMAT) || typeof o.settings !== 'object') return -1;
    var n = 0, bad = 0;
    Object.keys(o.settings || {}).forEach(function(k){
      if (!(k in DEF)) return;
      if (!valid(k, o.settings[k])) { bad++; return; }
      if (JSON.stringify(get(k)) !== JSON.stringify(o.settings[k])) set(k, o.settings[k]);
      n++;
    });
    if (o.problems && typeof o.problems === 'object') {
      if (o.problems.rules && typeof o.problems.rules === 'object') {
        var r = {};
        Object.keys(o.problems.rules).forEach(function(id){ var v = o.problems.rules[id]; if (/^(off|hint|info|warning|error)$/.test(v)) r[id] = v; });
        S.prefs.set('diagRules', r); n++;
      }
      if (typeof o.problems.ignore === 'string' && S.diagnostics) { S.diagnostics.setIgnore(o.problems.ignore.slice(0, 2000)); n++; }
    }
    if (o.theme && S.theme) ['ui', 'bg', 'code'].forEach(function(l){ if (typeof o.theme[l] === 'string' && S.theme.find(l, o.theme[l])) { S.theme.set(l, o.theme[l]); n++; } });
    if (o.syntax && S.syntax && S.syntax.setData(o.syntax)) n++;
    if (S.diagnostics && S.diagnostics.setIgnore && !(o.problems && typeof o.problems.ignore === 'string')) S.diagnostics.setIgnore(S.prefs.get('diagIgnore', '') || ''); // chạy lại kiểm tra với luật mới
    if (bad) S.ui.toast(bad + ' setting' + (bad === 1 ? ' was' : 's were') + ' skipped because the value is not valid.', 'err');
    return n;
  }
  function importAll(){
    return new Promise(function(res){
      var inp = document.createElement('input');
      inp.type = 'file'; inp.accept = '.json,application/json';
      inp.onchange = function(){
        var f = inp.files && inp.files[0];
        if (!f) return res(false);
        f.text().then(function(txt){
          var o; try { o = JSON.parse(txt); } catch (e) { S.ui.toast('This file is not valid JSON.', 'err'); return res(false); }
          var n = applyAll(o);
          if (n < 0) { S.ui.toast('This is not an Everlyn Studio settings file.', 'err'); return res(false); }
          S.ui.toast('Settings imported (' + n + ' items).', 'ok');
          res(true);
        }, function(){ res(false); });
      };
      inp.click();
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
    get: get, set: set, fontSize: fontSize, zoom: zoom, monaco: monacoOptions, open: open, FEATURES: FEATURES, DEF: DEF,
    exportAll: exportAll, importAll: importAll, applyAll: applyAll, snapshot: snapshot,
    /** <summary>Đăng ký hàm chạy khi một cài đặt đổi: fn(key, value).</summary> */
    on: function(fn){ subs.push(fn); }
  };
})(window.Studio = window.Studio || {});
