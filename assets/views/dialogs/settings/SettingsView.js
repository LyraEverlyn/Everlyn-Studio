/**
 * <summary>
 * [Settings] Cài đặt của vùng code: font chữ (vài font có sẵn nạp từ Google Fonts + font tự nhập),
 * cỡ chữ mặc định theo nấc cố định, zoom (Ctrl + lăn chuột, Ctrl+= / Ctrl+- / Ctrl+0), minimap, ngắt dòng, ligature,
 * vẽ toán tử thành ký hiệu, tự sửa => / =< (OpSymbolsView.js),
 * ngôn ngữ giao diện và ngôn ngữ tài liệu (English / Tiếng Việt, tab Language), gợi ý code: bật/tắt snippet.
 * Chữ hiển thị viết bằng tiếng Anh gốc, dịch lúc vẽ bằng S.i18n.t (I18nService.js).
 * Mọi cài đặt lưu trong localStorage (S.prefs). Trong hộp cài đặt: xem trước ngay, chỉ lưu khi bấm Save (SettingsDialogView.js).
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';
  var esc = S.ui.esc, t = S.i18n.t;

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

  // uiLang: ngôn ngữ giao diện (menu, nút, hộp thoại, thông điệp Problems...): 'en' | 'vi' (I18nService.js); chưa chọn thì theo trình duyệt
  // docsLang: ngôn ngữ tài liệu của gợi ý code (hover, chữ ký hàm, mô tả snippet, API reference): 'en' | 'vi'
  // codeLens: dòng "N references" phía trên hàm và biến cấp tệp (SymbolService.js)
  // opSymbols: vẽ == ~= <= >= :: thành ký hiệu (chỉ hiển thị); opDots: vẽ thêm .. ... thành chấm giữa dòng (mặc định tắt, người dùng không thích); fixOps: gõ => / =< tự thành >= / <=
  var DEF = { uiLang: S.i18n.DEFAULT, font: 'system', customFont: '', fontSize: 14, zoom: 0, minimap: true, wrap: 'off', ligatures: true, docsLang: 'en', snippets: true, callParens: true, suggestDocs: false, codeLens: true, autoSave: 'off', popupSize: 13, opSymbols: true, opDots: false, fixOps: true, eventKey: 'Ctrl+Alt+E', idKey: 'Ctrl+Alt+I', apiKey: 'Ctrl+Alt+R', pixelKey: 'Ctrl+Alt+P', bracketPairs: true, nameColors: true,
    // Bật/tắt từng tính năng nhỏ (tab Features)
    mwColors: true, showUnused: true, lineNumbers: true, clearNumbers: true, panelGap: true, gutterIcons: true, folding: true, foldAlways: true, indentGuides: true, stickyScroll: false, whitespace: 'selection',
    cursorStyle: 'line', cursorBlink: true, cursorSkin: 'classic', cursorBlinkStyle: 'smooth', cursorGlide: false, smoothScroll: false, autoClose: true, dragText: true, suggestOnType: true, paramHints: true, hover: true,
    highlightRefs: true, selectionHighlight: true, eventButton: true, idButton: true, idHover: true, idSuggest: true, cleanButton: true, autoRescan: true,
    // colorCodes: ô màu cạnh mã màu Mini World trong chuỗi + hover; colorPicker: gõ #c trong chuỗi tự mở bảng chọn màu (ColorCodesView.js)
    colorCodes: true, colorPicker: true, colorText: true,
    // autoEnd: Enter sau if/for/while/function... chưa có end thì tự thêm end + thụt 1 nấc; tableComma: Enter sau phần tử bảng tự thêm "," (SmartEnterView.js)
    autoEnd: true, tableComma: true,
    // mwEventColor: tô tên sự kiện trong registerEvent bằng màu riêng; tắt = màu chuỗi như mọi chuỗi khác
    mwEventColor: false,
    // restoreSession: mở lại tab, chia màn hình, con trỏ/cuộn, Explorer, tìm kiếm của dự án; reopenLast: vào trang thì mở lại dự án lần trước
    restoreSession: true, reopenLast: true };
  var KEY = { uiLang: 'uiLang', font: 'edFont', customFont: 'edCustomFont', fontSize: 'edFontSize', zoom: 'edZoom', minimap: 'minimap', wrap: 'wrap', ligatures: 'edLigatures', docsLang: 'docsLang', snippets: 'edSnippets', callParens: 'edCallParens', suggestDocs: 'edSuggestDocs', codeLens: 'edCodeLens', autoSave: 'autoSave', popupSize: 'edPopupSize', opSymbols: 'edOpSymbols', opDots: 'edOpDots', fixOps: 'edFixOps', eventKey: 'kbEvent', idKey: 'kbId', apiKey: 'kbApi', pixelKey: 'kbPixel', bracketPairs: 'edBracketPairs', nameColors: 'edNameColors',
    mwColors: 'edMwColors', showUnused: 'edShowUnused', lineNumbers: 'edLineNumbers', clearNumbers: 'edClearNumbers', panelGap: 'shPanelGap', gutterIcons: 'edGutterIcons', folding: 'edFolding', foldAlways: 'edFoldAlways', indentGuides: 'edIndentGuides', stickyScroll: 'edStickyScroll',
    whitespace: 'edWhitespace', cursorStyle: 'edCursorStyle', cursorBlink: 'edCursorBlink', cursorSkin: 'edCursorSkin', cursorBlinkStyle: 'edCursorBlinkStyle', cursorGlide: 'edCursorGlide', smoothScroll: 'edSmoothJump', /* khóa mới (16/12): mặc định tắt, người dùng thấy hiệu ứng cuộn khi nhảy tới lỗi/kết quả kế tiếp gây mỏi mắt */ autoClose: 'edAutoClose', dragText: 'edDragText',
    suggestOnType: 'edSuggestOnType', paramHints: 'edParamHints', hover: 'edHover', highlightRefs: 'edHighlightRefs', selectionHighlight: 'edSelectionHighlight',
    eventButton: 'edEventButton', idButton: 'edIdButton', idHover: 'edIdHover', idSuggest: 'edIdSuggest', cleanButton: 'edCleanButton', autoRescan: 'autoRescan', colorCodes: 'edColorCodes', colorPicker: 'edColorPicker', colorText: 'edColorText', autoEnd: 'edAutoEnd', tableComma: 'edTableComma', mwEventColor: 'edMwEventColor', restoreSession: 'restoreSession', reopenLast: 'reopenLast' };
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
  var SHORTCUTS = ['eventKey', 'idKey', 'apiKey', 'pixelKey'];
  var SHORTCUT_NAMES = { eventKey: 'Register event', idKey: 'Insert ID', apiKey: 'API reference', pixelKey: 'Image to pixel art' };
  // Skin con trỏ (CursorSkinView.js giữ CSS + bề rộng; danh sách ở đây để tab Features và kiểm tra file cài đặt dùng chung)
  var CURSOR_SKINS = [['classic', 'Classic'], ['soft', 'Soft'], ['glow', 'Glow'], ['pill', 'Pill'], ['beam', 'I-beam'], ['gradient', 'Gradient'], ['halo', 'Halo']];
  // Kiểu nhấp nháy của Monaco (cursorBlinking) khi bật Blinking cursor
  var BLINK_STYLES = [['smooth', 'Fade'], ['phase', 'Pulse'], ['expand', 'Grow'], ['blink', 'Classic blink']];
  var CURSOR_SHAPES = [['line', 'Line'], ['block', 'Block'], ['underline', 'Underline']];
  var DOC_LANGS = [{ id: 'en', name: 'English' }, { id: 'vi', name: 'Tiếng Việt' }];

  /**
   * <summary>Tab Features: mọi tính năng nhỏ bật/tắt được, theo nhóm. k = khóa cài đặt, ch = các lựa chọn (không có = công tắc).</summary>
   */
  var FEATURES = [
    { g: 'View', icon: 'fa-solid fa-eye', items: [
      { k: 'minimap', name: 'Minimap', note: 'A small map of the file on the right side' },
      { k: 'wrap', name: 'Word wrap', note: 'Wrap long lines to fit the editor (Alt+Z)' },
      { k: 'lineNumbers', name: 'Line numbers', note: 'Numbers on the left of each line' },
      { k: 'clearNumbers', name: 'Clear line numbers', note: 'Brighter line numbers, and the number of the line you are on is bold' },
      { k: 'panelGap', name: 'Separate Explorer and code', note: 'A thin line between the Explorer and the code area' },
      { k: 'gutterIcons', name: 'Problem icons beside lines', note: 'A red X or a yellow triangle right before the line number of lines with an error or a warning. Click it to open the problem' },
      { k: 'folding', name: 'Code folding', note: 'Arrows beside functions, ifs, loops and --#region to fold them' },
      { k: 'foldAlways', name: 'Always show fold arrows', note: 'Keep the fold arrows visible beside the line numbers. Off shows them only when the mouse is over the margin' },
      { k: 'indentGuides', name: 'Indent guides', note: 'Gold lines for each indent level, however many spaces you use. The block around the cursor is brighter' },
      { k: 'stickyScroll', name: 'Sticky scroll', note: 'Keep the current function and block headers at the top while you scroll' },
      { k: 'smoothScroll', name: 'Smooth scrolling', note: 'Animate the scroll when jumping to the next problem, search result or definition. Off jumps straight there' },
      { k: 'whitespace', name: 'Show spaces and tabs', note: 'Draw dots for spaces and arrows for tabs', ch: [['none', 'Never'], ['selection', 'In selection'], ['all', 'Always']] },
      { k: 'cursorStyle', name: 'Cursor shape', note: 'How the text cursor looks', ch: CURSOR_SHAPES },
      { k: 'cursorBlink', name: 'Blinking cursor', note: 'Off keeps the cursor solid' },
      { k: 'cursorSkin', name: 'Cursor skin', note: 'The look of the Line cursor. Its color comes from the code background theme', ch: CURSOR_SKINS },
      { k: 'cursorBlinkStyle', name: 'Blink style', note: 'How the cursor blinks when Blinking cursor is on', ch: BLINK_STYLES },
      { k: 'cursorGlide', name: 'Glide cursor', note: 'The cursor slides to its new place instead of jumping' }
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
      { k: 'autoEnd', name: 'Add end on Enter', note: 'Enter after if … then, for … do, while … do, function(…) or repeat that has no end yet adds the end (or until) below and indents the new line' },
      { k: 'tableComma', name: 'Add comma in tables', note: 'Enter after a table item that has no comma adds the comma, when the table is closed with }' },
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
  // Ngôn ngữ giao diện đổi (chọn, nhập file cài đặt, hoặc Reset bản nháp): dịch lại toàn app
  subs.push(function(k){ if (k === 'uiLang') S.i18n.refresh(); });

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
      showUnused: get('showUnused'), lineNumbers: get('lineNumbers') ? 'on' : 'off', glyphMargin: false, lineNumbersMinChars: 3 /* lề gọn như VS Code: không chừa chỗ trống bên trái số dòng */, /* lineDecorationsWidth: do GutterMarksView.js đặt theo từng editor (rộng ra khi tệp có lỗi / cảnh báo) */ folding: get('folding'), showFoldingControls: get('foldAlways') !== false ? 'always' : 'mouseover',
      guides: { indentation: false } /* vạch thụt dòng do IndentGuidesView.js vẽ */, stickyScroll: { enabled: get('stickyScroll') },
      renderWhitespace: get('whitespace'), cursorStyle: get('cursorStyle'), cursorBlinking: get('cursorBlink') ? get('cursorBlinkStyle') : 'solid',
      cursorWidth: S.cursorSkin ? S.cursorSkin.width(get('cursorSkin')) : 2, cursorSmoothCaretAnimation: get('cursorGlide') ? 'on' : 'off',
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
   * <summary>Hộp "Editor settings": font, cỡ chữ, minimap, ngắt dòng, ligature, gợi ý code, mục Problems. Đổi là xem trước ngay, bấm Save mới lưu.</summary>
   * <param name="section">Tùy chọn: tab mở sẵn ('font' | 'editor' | 'suggest' | 'problems'); không ghi thì mở tab lần trước.</param>
   */
  function open(section){
    FONTS.forEach(loadFont); // nạp hết để xem trước đúng font
    // Các nhóm cài đặt (tab); nhớ tab mở lần trước
    var TABS = [
      { id: 'font', name: 'Font and size', icon: 'fa-solid fa-font' },
      { id: 'editor', name: 'Editor', icon: 'fa-solid fa-sliders' },
      { id: 'lang', name: 'Language', icon: 'fa-solid fa-language' },
      { id: 'suggest', name: 'Code suggestions', icon: 'fa-solid fa-wand-magic-sparkles' },
      { id: 'problems', name: 'Problems', icon: 'fa-solid fa-triangle-exclamation' },
      { id: 'features', name: 'Features', icon: 'fa-solid fa-toggle-on' }
    ];
    var tab = typeof section === 'string' && TABS.some(function(x){ return x.id === section; }) ? section : S.prefs.get('settingsTab', 'font');
    if (!TABS.some(function(x){ return x.id === tab; })) tab = 'font';

    /** <summary>Một dòng lựa chọn: tên + mô tả + các nút (opts: [[giá trị, nhãn gốc]]), attr = thuộc tính data của nút.</summary> */
    function choice(name, note, opts, cur, attr, wide){
      return '<div class="fs-toggle fs-choice' + (wide ? ' fs-wide' : '') + '"><span><b>' + esc(t(name)) + '</b><small>' + esc(t(note)) + '</small>' +
        '<span class="fs-steps fs-langs">' + opts.map(function(o){ return '<button class="fs-step' + (o[0] === cur ? ' on' : '') + '" ' + attr + '="' + o[0] + '">' + esc(t(o[1])) + '</button>'; }).join('') + '</span></span></div>';
    }
    /** <summary>Dòng đặt phím tắt: bấm vào phím rồi bấm tổ hợp mới.</summary> */
    function keyRow(k, name, note){
      return '<div class="fs-toggle fs-choice"><span><b>' + esc(t(name)) + '</b><small>' + esc(t(note)) + ' ' + esc(t('Click the key, then press the new one (Esc cancels)')) + '</small>' +
        '<span class="fs-steps"><button class="fs-step on fs-kbd" data-kbrec="' + k + '"><kbd>' + esc(get(k)) + '</kbd></button>' +
        (get(k) !== DEF[k] ? '<button class="fs-step" data-kbreset="' + k + '">' + esc(t('Reset to {0}', DEF[k])) + '</button>' : '') + '</span></span></div>';
    }
    /** <summary>Ngôn ngữ tài liệu l đang bị khoá (vừa đổi ngôn ngữ, Worker bắt chờ hết cooldown).</summary> */
    function docLocked(l){ var c = S.apiSession && S.apiSession.cooldown(); return !!(c && c.remaining > 0 && c.lang && c.lang !== l); }
    /** <summary>Ghi chú dưới Docs language: đồng hồ đếm ngược khi đang khoá, nếu không thì nói đổi ngôn ngữ sẽ tải lại Studio.</summary> */
    function docNote(){
      var c = S.apiSession && S.apiSession.cooldown();
      if (c && c.remaining > 0) { tickDoc(); return t('You can switch the docs language again in {0}.', S.apiSession.clock(c.remaining)); }
      return t('Saving a new docs language reloads Studio. After a switch you have to wait {0} minutes before switching again.', 10);
    }
    /** <summary>Cập nhật đồng hồ mỗi giây khi tab Language đang mở; hết giờ thì vẽ lại để mở khoá nút.</summary> */
    function tickDoc(){
      if (tickDoc.t) return;
      tickDoc.t = setInterval(function(){
        var el = document.getElementById('fsDocCd'), c = S.apiSession.cooldown();
        if (!el) { clearInterval(tickDoc.t); tickDoc.t = 0; return; }
        if (c.remaining > 0) { el.textContent = t('You can switch the docs language again in {0}.', S.apiSession.clock(c.remaining)); return; }
        clearInterval(tickDoc.t); tickDoc.t = 0;
        if (drawRef) drawRef();
      }, 1000);
    }
    var drawRef = null;
    function head(icon, name){ return '<h4 class="fs-h"><i class="' + icon + '"></i> ' + esc(t(name)) + '</h4>'; }

    function pane(tab){
      var cur = get('font'), base = get('fontSize'), z = get('zoom');
      var cards = FONTS.map(function(f){
        return '<button class="th-card fs-card' + (f.id === cur ? ' on' : '') + '" data-font="' + f.id + '">' +
          '<span class="fs-sample" style="font-family:' + esc(f.gf ? '"' + f.gf + '", monospace' : f.css) + '">' + esc(SAMPLE) + '</span>' +
          '<b>' + esc(t(f.name)) + '</b><small>' + esc(t(f.note)) + '</small></button>';
      }).join('');
      var cf = get('customFont');
      cards += '<div class="th-card fs-card fs-custom' + (cur === 'custom' ? ' on' : '') + '" data-font="custom">' +
        '<span class="fs-sample" style="font-family:' + esc(cf ? '"' + cf.replace(/["\\]/g, '') + '", monospace' : 'monospace') + '">' + esc(SAMPLE) + '</span>' +
        '<b>' + esc(t('Custom font')) + '</b><div class="field"><input id="fsCustom" spellcheck="false" placeholder="' + esc(t('Name of a font on this computer')) + '" value="' + esc(cf) + '"></div></div>';

      var sizes = SIZES.map(function(s){ return '<button class="fs-step' + (s === base ? ' on' : '') + '" data-size="' + s + '">' + s + '</button>'; }).join('');

      if (tab === 'font') return head('fa-solid fa-font', 'Font') + '<div class="th-grid fs-grid">' + cards + '</div>' +
        head('fa-solid fa-text-height', 'Default size') + '<div class="fs-steps">' + sizes + '</div>' +
        '<p class="fs-zoom">' + esc(t('Ctrl + mouse wheel, Ctrl+= and Ctrl+- zoom by one step. Ctrl+0 goes back to the default.')) +
          (z ? ' <b>' + esc(t('Now zoomed to {0}px.', fontSize())) + '</b> <button class="link-btn" data-zoom-reset><i class="fa-solid fa-rotate-left"></i> ' + esc(t('Reset zoom')) + '</button>' : '') + '</p>';
      if (tab === 'editor') return head('fa-solid fa-sliders', 'View') + '<div class="fs-toggles">' +
          toggle('minimap', 'Minimap', 'A small map of the file on the right side', get('minimap')) +
          toggle('wrap', 'Word wrap', 'Wrap long lines to fit the editor (Alt+Z)', get('wrap') === 'on') +
          toggle('ligatures', 'Font ligatures', 'Join symbols like => and != when the font supports it', get('ligatures')) +
          toggle('opSymbols', 'Operator symbols', 'Show ~= as ≠, <= as ≤, >= as ≥ with any font. Only the look changes, the file keeps the real text', get('opSymbols')) +
          toggle('opDots', 'Centered dots for ..', 'Also draw .. and ... as dots in the middle of the line (··). Off keeps normal dots', get('opDots')) +
        '</div>' +
        head('fa-solid fa-i-cursor', 'Cursor') +
        (S.cursorSkin ? '<div class="th-grid cs-grid">' + S.cursorSkin.cardsHtml(get('cursorSkin')) + '</div><p class="cs-note">' + esc(t('Skins change the Line cursor. Its color follows the code background theme.')) + '</p>' : '') +
        '<div class="fs-toggles">' +
          choice('Cursor shape', 'How the text cursor looks', CURSOR_SHAPES, get('cursorStyle'), 'data-cshape') +
          toggle('cursorBlink', 'Blinking cursor', 'Off keeps the cursor solid', get('cursorBlink')) +
          (get('cursorBlink') ? choice('Blink style', 'How the cursor blinks when Blinking cursor is on', BLINK_STYLES, get('cursorBlinkStyle'), 'data-cblink') : '') +
          toggle('cursorGlide', 'Glide cursor', 'The cursor slides to its new place instead of jumping', get('cursorGlide')) +
        '</div>' +
        head('fa-solid fa-keyboard', 'Typing') + '<div class="fs-toggles">' +
          toggle('fixOps', 'Fix reversed operators', 'Typing => becomes >= and =< becomes <=. Ctrl+Z undoes the fix', get('fixOps')) +
        '</div>' +
        head('fa-regular fa-floppy-disk', 'Saving') + '<div class="fs-toggles">' +
          choice('Auto save', 'Your code is saved only as files on your computer. Ctrl+S saves the current file, Ctrl+Alt+S saves all. The status bar shows what is not saved yet.',
            AUTO_SAVE.map(function(a){ return [a.id, a.name]; }), get('autoSave'), 'data-autosave') +
        '</div>' +
        head('fa-solid fa-diagram-project', 'References') + '<div class="fs-toggles">' +
          toggle('codeLens', 'Reference counts', 'Show “N references” above functions and file-level variables', get('codeLens')) +
        '</div>';
      if (tab === 'problems') return S.diagnostics ? S.diagnostics.settingsHtml() : '';
      if (tab === 'features') return featuresHtml();
      // Ngôn ngữ: tên ngôn ngữ luôn viết bằng chính ngôn ngữ đó (không dịch) để ai cũng tìm ra
      if (tab === 'lang') return head('fa-solid fa-language', 'Language') + '<div class="fs-toggles">' +
          '<div class="fs-toggle fs-choice"><span><b>' + esc(t('Interface language')) + '</b><small>' + esc(t('Menus, buttons, dialogs, settings, Get started, the Explorer, problem messages and the status bar')) + '</small>' +
            '<span class="fs-steps fs-langs">' + S.i18n.LANGS.map(function(l){ return '<button class="fs-step' + (l.id === get('uiLang') ? ' on' : '') + '" data-uilang="' + l.id + '" lang="' + l.id + '">' + esc(l.name) + '</button>'; }).join('') + '</span></span></div>' +
          '<div class="fs-toggle fs-choice"><span><b>' + esc(t('Docs language')) + '</b><small>' + esc(t('Used in suggestions, hovers, function signatures and the API reference')) + '</small>' +
            '<span class="fs-steps fs-langs">' + DOC_LANGS.map(function(l){ return '<button class="fs-step' + (l.id === get('docsLang') ? ' on' : '') + '" data-doclang="' + l.id + '" lang="' + l.id + '"' + (docLocked(l.id) ? ' disabled' : '') + '>' + esc(l.name) + '</button>'; }).join('') + '</span>' +
            '<small class="fs-doc-cd" id="fsDocCd">' + esc(docNote()) + '</small></span></div>' +
        '</div>' +
        '<p class="ft-note">' + esc(t('Block, item and creature names have only one language for now, so they look the same in both.')) + '</p>';
      return head('fa-solid fa-message', 'Popups') + '<div class="fs-toggles">' +
          choice('Popup text size', 'Hovers, parameter hints and the docs beside suggestions. A fixed size does not grow with code zoom',
            POPUP_SIZES.map(function(o){ return [o.v, o.name]; }), +get('popupSize') || 0, 'data-popsize', true) +
        '</div>' +
        head('fa-solid fa-wand-magic-sparkles', 'Suggestion list') + '<div class="fs-toggles">' +
          toggle('snippets', 'Snippets', 'Suggest code templates like for, if, function, class', get('snippets')) +
          toggle('callParens', 'Add parentheses to functions', 'Picking a function adds ( ) with its parameters to fill in', get('callParens')) +
          toggle('suggestDocs', 'Show docs beside suggestions', 'Off keeps the list compact. Ctrl+Space while the list is open shows or hides the docs', get('suggestDocs')) +
        '</div>' +
        head('fa-regular fa-keyboard', 'Shortcuts') + '<div class="fs-toggles">' +
          keyRow('eventKey', 'Register a Mini World event', 'Opens the box that inserts ScriptSupportEvent:registerEvent.') +
          keyRow('idKey', 'Insert a block, item or creature ID', 'Opens the ID list (on a number: pick another ID for it).') +
          keyRow('apiKey', 'API reference', 'Opens the box to look up modules, events, enums, IDs and color codes, and insert them.') +
          keyRow('pixelKey', 'Image to pixel art', 'Opens the tool that turns a picture into a Lua script building it with colored blocks.') +
        '</div>';
    }
    /** <summary>Tab Features: thanh tìm + xuất/nhập cài đặt, rồi mọi công tắc theo nhóm.</summary> */
    function featuresHtml(){
      var changed = 0;
      var groups = FEATURES.map(function(G){
        return '<div class="ft-group">' + head(G.icon, G.g) + '<div class="fs-toggles">' + G.items.map(function(f){
          var v = get(f.k), dv = DEF[f.k], mine = JSON.stringify(v) !== JSON.stringify(dv);
          if (mine) changed++;
          var rs = mine ? '<button class="ft-reset" data-ftreset="' + f.k + '" title="' + esc(t('Back to default')) + '"><i class="fa-solid fa-rotate-left"></i></button>' : '';
          // Tìm được bằng cả tiếng Anh lẫn bản dịch
          var key = esc((f.name + ' ' + f.note + ' ' + G.g + ' ' + t(f.name) + ' ' + t(f.note) + ' ' + t(G.g)).toLowerCase());
          if (f.ch) return '<div class="fs-toggle fs-choice" data-find="' + key + '"><span><b>' + esc(t(f.name)) + rs + '</b><small>' + esc(t(f.note)) + '</small>' +
            '<span class="fs-steps fs-langs">' + f.ch.map(function(c){ return '<button class="fs-step' + (c[0] === v ? ' on' : '') + '" data-ftch="' + f.k + '" data-v="' + c[0] + '">' + esc(t(c[1])) + '</button>'; }).join('') + '</span></span></div>';
          var on = f.k === 'wrap' ? v === 'on' : v !== false;
          return toggle(f.k, f.name, f.note, on, rs).replace('<label class="fs-toggle"', '<label class="fs-toggle" data-find="' + key + '"');
        }).join('') + '</div></div>';
      }).join('');
      return '<div class="ft-bar">' +
          '<button class="btn" data-ftact="import"><i class="fa-solid fa-file-import"></i> ' + esc(t('Import settings')) + '</button>' +
          '<button class="btn" data-ftact="export"><i class="fa-solid fa-file-export"></i> ' + esc(t('Export settings')) + '</button>' +
          (changed ? '<button class="btn" data-ftact="reset"><i class="fa-solid fa-rotate-left"></i> ' + esc(t('Reset {0}', changed)) + '</button>' : '') + '</div>' +
        '<p class="ft-note">' + esc(t('Turn any part of the editor on or off. Export settings saves everything (fonts, features, problems, themes and syntax colors) to one .json file you can import on another computer.')) + '</p>' +
        groups;
    }
    /** <summary>Công tắc bật/tắt. label, note = chuỗi gốc (tự dịch); extra = HTML thêm sau tên (nút đặt lại).</summary> */
    function toggle(k, label, note, on, extra){
      return '<label class="fs-toggle"><input type="checkbox" data-opt="' + k + '"' + (on ? ' checked' : '') + '><span class="fs-sw" aria-hidden="true"></span><span><b>' + esc(t(label)) + (extra || '') + '</b><small>' + esc(t(note)) + '</small></span></label>';
    }

    S.ui.settingsDialog({
      title: 'Editor settings', tabs: TABS, tab: tab, render: pane,
      onShow: function(id){
        tab = id; S.prefs.set('settingsTab', id);
        // Hỏi Worker thời gian cooldown còn lại rồi vẽ lại tab Language
        if (id === 'lang' && S.apiSession) S.apiSession.status().then(function(){ if (tab === 'lang' && drawRef) drawRef(); }, function(){});
      },
      onOpen: function(d, api){
        var draw = api.draw;
        drawRef = draw;
        if (tab === 'lang' && S.apiSession) S.apiSession.status().then(function(){ if (tab === 'lang') draw(); }, function(){});
        d.addEventListener('click', function(e){
          var c = e.target.closest('[data-font]'), s = e.target.closest('[data-size]'), dl = e.target.closest('[data-doclang]'), dg = e.target.closest('[data-dg-sev]');
          var ul = e.target.closest('[data-uilang]');
          if (ul) { set('uiLang', ul.dataset.uilang); draw(); return; }
          var kr = e.target.closest('[data-kbrec]'), kz = e.target.closest('[data-kbreset]');
          if (kz) { set(kz.dataset.kbreset, DEF[kz.dataset.kbreset]); draw(); return; }
          if (kr) { recordKey(kr, kr.dataset.kbrec); return; }
          var fc = e.target.closest('[data-ftch]'), fr = e.target.closest('[data-ftreset]'), fa = e.target.closest('[data-ftact]');
          if (fc) { set(fc.dataset.ftch, fc.dataset.v); draw(); return; }
          if (fr) { e.preventDefault(); set(fr.dataset.ftreset, DEF[fr.dataset.ftreset]); draw(); return; }
          if (fa) {
            if (fa.dataset.ftact === 'export') exportAll();
            else if (fa.dataset.ftact === 'import') importAll().then(function(ok){ if (ok) draw(); });
            else if (!fa.dataset.armed) { fa.dataset.armed = '1'; fa.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i> ' + esc(t('Click again to reset')); }
            else { FEATURES.forEach(function(G){ G.items.forEach(function(f){ if (JSON.stringify(get(f.k)) !== JSON.stringify(DEF[f.k])) set(f.k, DEF[f.k]); }); }); draw(); }
            return;
          }
          var cp = e.target.closest('[data-caret-pick]'), csh = e.target.closest('[data-cshape]'), cb = e.target.closest('[data-cblink]');
          if (cp) { set('cursorSkin', cp.dataset.caretPick); draw(); return; }
          if (csh) { set('cursorStyle', csh.dataset.cshape); draw(); return; }
          if (cb) { set('cursorBlinkStyle', cb.dataset.cblink); draw(); return; }
          var as = e.target.closest('[data-autosave]');
          if (as) { set('autoSave', as.dataset.autosave); draw(); return; }
          var ps = e.target.closest('[data-popsize]');
          if (ps) { set('popupSize', +ps.dataset.popsize); draw(); return; }
          if (e.target.closest('[data-dg-open]')) { if (!S.prefs.dirty()) S.ui.closeDialog(); S.diagnostics.openIgnoreFile(); return; }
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
          btn.innerHTML = '<kbd>' + esc(t('Press keys…')) + '</kbd>'; btn.classList.add('rec');
          function onKey(ev){
            if (/^(Shift|Control|Alt|Meta)/.test(ev.code || '')) return;
            ev.preventDefault(); ev.stopPropagation();
            if (ev.key === 'Escape') return done();
            var c = comboOf(ev);
            if (!c) return;
            if (!/^F\d/.test(c.replace(/^(Ctrl\+|Alt\+|Shift\+)+/, '')) && !/^(Ctrl|Alt)\+/.test(c)) { S.ui.toast('Use Ctrl or Alt with a key, or an F key.', 'err'); return; }
            if (KEY_TAKEN.indexOf(c) >= 0) { S.ui.toast(t('{0} is already used by the browser or the editor. Try another.', c), 'err'); return; }
            var other = SHORTCUTS.filter(function(x){ return x !== k && get(x) === c; })[0];
            if (other) { S.ui.toast(t('{0} is already the shortcut for {1}. Try another.', c, t(SHORTCUT_NAMES[other])), 'err'); return; }
            set(k, c); done();
          }
          function done(){ document.removeEventListener('keydown', onKey, true); draw(); }
          document.addEventListener('keydown', onKey, true);
        }
        d.addEventListener('change', function(e){
          var o = e.target.dataset.opt;
          if (o) { set(o, o === 'wrap' ? (e.target.checked ? 'on' : 'off') : e.target.checked); draw(); }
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
    if (k === 'uiLang') return S.i18n.LANGS.some(function(l){ return l.id === v; });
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
    if (bad) S.ui.toast(S.i18n.tn(bad, '{0} setting was skipped because the value is not valid.', '{0} settings were skipped because the value is not valid.'), 'err');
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
          S.ui.toast(t('Settings imported ({0} items).', n), 'ok');
          res(true);
        }, function(){ res(false); });
      };
      inp.click();
    });
  }
  //#endregion

  /**
   * <summary>Cỡ chữ của khung nổi (hover, gợi ý tham số, tài liệu gợi ý): cố định, không theo zoom vùng code.
   * Ghi vào biến CSS --pop-fs + lớp body.pop-fixed; CSS ở views/editor/EditorGroupsView.css.</summary>
   */
  function applyPopup(){
    var px = +get('popupSize') || 0, root = document.documentElement;
    document.body.classList.toggle('pop-fixed', px > 0);
    if (px > 0) root.style.setProperty('--pop-fs', px + 'px'); else root.style.removeProperty('--pop-fs');
  }

  loadFont(fontOf());
  applyPopup();

  //#region [Draft] Hộp cài đặt: các khóa dưới đây chỉ lưu khi bấm Save; Reset thì áp lại giá trị đã lưu
  var THEME_KEYS = S.theme ? ['ui', 'bg', 'code'].map(function(l){ return S.theme.layers[l].pref; }) : [];
  var dk = { diagRules: {}, diagIgnore: '' };
  Object.keys(KEY).forEach(function(k){ dk[KEY[k]] = DEF[k]; });
  THEME_KEYS.forEach(function(pk, i){ dk[pk] = S.theme.layers[['ui', 'bg', 'code'][i]].def; });
  S.prefs.draftKeys(dk);
  S.prefs.onRevert(function(keys){
    var back = {};
    Object.keys(KEY).forEach(function(k){ back[KEY[k]] = k; });
    keys.forEach(function(pk){
      var k = back[pk];
      if (!k) return;
      if (k === 'font' || k === 'customFont') loadFont(fontOf());
      if (k === 'popupSize') applyPopup();
      subs.forEach(function(f){ f(k, get(k)); });
    });
    ['ui', 'bg', 'code'].forEach(function(l, i){ if (keys.indexOf(THEME_KEYS[i]) >= 0) S.theme.set(l, S.theme.current(l)); });
    if ((keys.indexOf('diagRules') >= 0 || keys.indexOf('diagIgnore') >= 0) && S.diagnostics) S.diagnostics.schedule(0);
  });
  //#endregion

  // Lưu ngôn ngữ tài liệu khác ngôn ngữ của phiên API: tải lại Studio để mở phiên mới (trình duyệt hỏi nếu còn tệp chưa lưu)
  S.prefs.onCommit(function(keys){
    if (keys.indexOf(KEY.docsLang) < 0 || !S.apiSession || !S.apiSession.lang() || S.apiSession.lang() === get('docsLang')) return;
    S.ui.toast('Reloading Studio to switch the docs language…');
    setTimeout(function(){ location.reload(); }, 900);
  });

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
