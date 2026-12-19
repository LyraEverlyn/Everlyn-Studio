/**
 * <summary>
 * [Editors] Vùng editor chia được nhiều nhóm (editor group) như VS Code:
 * - Chia phải/trái/trên/dưới, kéo thanh chia để đổi kích thước (nhấp đôi = chia đều), đóng, di chuyển, phóng to một nhóm.
 * - Tab: xem trước (nghiêng, bị thay khi mở tệp khác), ghim, kéo đổi thứ tự, kéo sang nhóm khác
 *   hoặc thả vào mép một nhóm để chia mới (giữ Ctrl/Alt khi thả = sao chép), menu chuột phải, mở lại tab vừa đóng.
 * - Mỗi nhóm có một Monaco editor; cùng một tệp mở ở nhiều nhóm dùng chung một model (sửa bên này thấy bên kia).
 * - Bố cục nhóm + tab được lưu theo dự án (S.prefs 'layout.&lt;id&gt;') và mở lại lần sau, cùng vị trí con trỏ,
 *   vùng chọn, vị trí cuộn và chỗ gập code của từng tab (view state của Monaco; KHÔNG lưu code).
 *   Cài đặt restoreSession tắt thì vẫn ghi nhưng không mở lại.
 * - Lưu tệp (Ctrl+S, Save all, tự lưu): ghi thẳng ra ổ đĩa; lỗi thì hiện nguyên nhân + cách khắc phục (DiskService.js),
 *   tệp bị sửa ở ngoài thì hỏi Compare / Overwrite / Use disk version. Trạng thái lưu báo qua hooks.saveState.
 * - Tab công cụ (view): tab không phải tệp, đường dẫn 'view:<id>' (vd. 'view:pixel-art'), đăng ký bằng S.editors.registerView.
 *   Mỗi công cụ chỉ có MỘT phần tử DOM, mở ở nhóm nào thì gắn vào nhóm đó (không mở hai nơi cùng lúc), không có model/Monaco.
 * Bố cục là cây: lá { g: nhóm }, nhánh { dir: 'row' | 'col', kids: [...], sizes: [tỉ lệ] }.
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';
  var esc = S.ui.esc, W = S.Workspace, tr = S.i18n.t, tn = S.i18n.tn; // tr: dịch chữ giao diện (t dùng cho tab)
  var MONACO = 'https://cdnjs.cloudflare.com/ajax/libs/monaco-editor/0.52.2/min/vs';
  var area = document.getElementById('editorArea'), wsEl = document.querySelector('.workspace');

  var ws = null, layoutKey = null, monacoP = null;
  var models = {};      // path → { model, saved: alternativeVersionId lúc lưu }
  var groups = [];      // các nhóm theo thứ tự tạo
  var root = null;      // gốc cây bố cục
  var cur = null;       // nhóm đang dùng
  var closed = [];      // tab vừa đóng (mở lại bằng Alt+Shift+T)
  var maxed = null;     // nhóm đang phóng to (ẩn nhóm khác)
  var seq = 0;
  var VIEWS = {};       // 'view:<id>' → { title(), icon, create(): HTMLElement, el, onShow(), keep, onClose() }
  // keep: phần tử không rời DOM khi đổi tab, chỉ ẩn đi (iframe của công cụ web bị tải lại nếu bị gỡ ra);
  //       đóng hẳn tab thì phần tử bị bỏ và gọi onClose
  /** <summary>Đường dẫn là tab công cụ (không phải tệp)?</summary> */
  function isView(p){ return typeof p === 'string' && p.indexOf('view:') === 0; }
  /** <summary>Tab mở được: tệp còn trong dự án hoặc công cụ đã đăng ký.</summary> */
  function openable(p){ return isView(p) ? !!VIEWS[p] : !!ws && p in ws.files; }
  /** <summary>Tệp đang hiện trong nhóm (null nếu nhóm đang hiện một công cụ).</summary> */
  function fileOf(g){ return g && g.active && !isView(g.active) ? g.active : null; }
  var hooks = { active: function(){}, dirty: function(){}, pos: function(){}, reveal: function(){}, saveState: function(){} };

  //#region [Monaco]
  function cssVar(n){ return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }

  /** <summary>Màu CSS (#rgb, #rrggbb, rgba(...)) → #RRGGBBAA mà Monaco hiểu.</summary> */
  function hexColor(c){
    var m = /^rgba?\(([^)]+)\)$/.exec(c);
    if (!m) return c;
    var v = m[1].split(',').map(function(x){ return parseFloat(x); }), a = v.length > 3 ? v[3] : 1;
    return '#' + [v[0], v[1], v[2], Math.round(a * 255)].map(function(n){ return ('0' + Math.max(0, Math.min(255, Math.round(n))).toString(16)).slice(-2); }).join('');
  }

  /** <summary>Trộn hai màu #rgb/#rrggbb: t = 0 → a, t = 1 → b. Màu dạng khác: trả a.</summary> */
  function mixHex(a, b, t){
    function rgb(c){ c = String(c || '').replace('#', ''); if (c.length === 3) c = c.replace(/./g, '$&$&'); return /^[0-9a-f]{6}$/i.test(c) ? [0, 2, 4].map(function(i){ return parseInt(c.substr(i, 2), 16); }) : null; }
    var x = rgb(a), y = rgb(b);
    if (!x || !y) return a;
    return '#' + x.map(function(v, i){ return ('0' + Math.round(v + (y[i] - v) * t).toString(16)).slice(-2); }).join('');
  }

  /** <summary>Dựng (lại) theme Monaco 'studio' từ các biến --ed-* của theme đang dùng.</summary> */
  function defineTheme(){
    var h = function(n){ return cssVar(n).replace('#', ''); };
    monaco.editor.defineTheme('studio', {
      base: cssVar('--ed-base') === 'light' ? 'vs' : 'vs-dark', inherit: true,
      rules: [
        // Màu từng loại chữ: theo bộ Code colors, cộng phần người dùng tự chỉnh (SyntaxColorsView.js)
        { token: '', foreground: h('--ed-fg') }
      ].concat(S.syntax ? S.syntax.rules() : []),
      colors: {
        'editor.background': cssVar('--ed-bg'), 'editor.foreground': cssVar('--ed-fg'),
        'editor.lineHighlightBackground': cssVar('--ed-line'), 'editor.selectionBackground': cssVar('--ed-sel'),
        // Số dòng rõ (mặc định): màu số dòng kéo về phía màu chữ code 35% cho dễ đọc trên mọi nền
        'editorLineNumber.foreground': S.settings.get('clearNumbers') !== false ? mixHex(cssVar('--ed-gutter'), cssVar('--ed-fg'), 0.35) : cssVar('--ed-gutter'), 'editorLineNumber.activeForeground': cssVar('--ed-gutter-on'),
        'editorCursor.foreground': cssVar('--ed-cursor'), 'editorWidget.background': cssVar('--panel'),
        'editorWidget.border': cssVar('--line'), 'input.background': cssVar('--input'), 'focusBorder': cssVar('--lav-d'),
        'minimap.background': cssVar('--ed-bg'),
        // Cặp ngoặc tô màu: lấy từ bộ Code colors (--ed-br1..3 nếu theme có, không thì từ khóa / hàm / biến toàn cục) thay cho vàng-tím-xanh mặc định của Monaco
        'editorBracketHighlight.foreground1': hexColor(cssVar('--ed-br1') || cssVar('--ed-keyword')),
        'editorBracketHighlight.foreground2': hexColor(cssVar('--ed-br2') || cssVar('--ed-func')),
        'editorBracketHighlight.foreground3': hexColor(cssVar('--ed-br3') || cssVar('--ed-global')),
        // Lỗi / cảnh báo / thông tin (DiagnosticService.js) và CodeLens "N references" (SymbolService.js)
        'editorError.foreground': hexColor(cssVar('--rose')), 'editorWarning.foreground': hexColor(cssVar('--gold')),
        'editorInfo.foreground': hexColor(cssVar('--sky')), 'editorCodeLens.foreground': hexColor(cssVar('--ed-comment')),
        'editorOverviewRuler.errorForeground': hexColor(cssVar('--rose')), 'editorOverviewRuler.warningForeground': hexColor(cssVar('--gold')),
        // Khung xem nhanh (peek references / definition): cùng nền code và panel của theme
        'peekView.border': hexColor(cssVar('--lav-d')), 'peekViewTitle.background': hexColor(cssVar('--panel')),
        'peekViewTitleLabel.foreground': hexColor(cssVar('--text')), 'peekViewTitleDescription.foreground': hexColor(cssVar('--muted')),
        'peekViewEditor.background': hexColor(cssVar('--ed-bg')), 'peekViewEditorGutter.background': hexColor(cssVar('--ed-bg')),
        'peekViewResult.background': hexColor(cssVar('--panel')), 'peekViewResult.fileForeground': hexColor(cssVar('--text')),
        'peekViewResult.lineForeground': hexColor(cssVar('--muted')), 'peekViewResult.selectionBackground': hexColor(cssVar('--row-on')),
        'peekViewResult.selectionForeground': hexColor(cssVar('--text')),
        'peekViewEditor.matchHighlightBackground': hexColor(cssVar('--gold-s')), 'peekViewResult.matchHighlightBackground': hexColor(cssVar('--gold-s')),
        // Thanh cuộn (vùng code, khung gợi ý, phần tài liệu, hover): cùng màu thanh cuộn của giao diện
        'scrollbarSlider.background': hexColor(cssVar('--scroll')), 'scrollbarSlider.hoverBackground': hexColor(cssVar('--scroll-h')),
        'scrollbarSlider.activeBackground': hexColor(cssVar('--scroll-h'))
      }
    });
    monaco.editor.setTheme('studio');
  }
  document.addEventListener('studio-theme', function(){ if (window.monaco) defineTheme(); });

  /** <summary>Nạp Monaco một lần (lười, từ CDN).</summary> */
  function loadMonaco(){
    if (monacoP) return monacoP;
    monacoP = new Promise(function(res, rej){
      if (!window.require || !require.config) { rej(new Error('Monaco loader is not available (offline?)')); return; }
      require.config({ paths: { vs: MONACO } });
      require(['vs/editor/editor.main'], function(){ if (S.syntax) S.syntax.install(); defineTheme(); if (S.scopes) S.scopes.install(); res(); }, function(e){ monacoP = null; rej(e); });
    });
    return monacoP;
  }

  /** <summary>Tạo Monaco editor cho nhóm (khi nhóm mở tệp đầu tiên).</summary> */
  function ensureEditor(g){
    if (g.editor) return g.editor;
    var o = S.settings.monaco();
    o.theme = 'studio'; o.automaticLayout = true; o.tabSize = 4; o.insertSpaces = true; o.model = null;
    o.mouseWheelZoom = false; // zoom do S.settings xử lý (theo nấc, lưu lại, áp cho mọi nhóm)
    // Tắt gợi ý theo chữ của Monaco (lấy từ mọi tệp đang mở, làm lộ biến của phạm vi khác).
    // Mọi gợi ý Lua do IntellisenseService.js đưa ra, đúng phạm vi Mini World và phạm vi từ vựng.
    o.wordBasedSuggestions = 'off';
    o.suggest = { showWords: false, preview: true, showInlineDetails: false };
    o['semanticHighlighting.enabled'] = true; // màu riêng cho API Mini World
    o.fixedOverflowWidgets = true; // khung gợi ý/hover không bị cắt bởi mép nhóm editor
    var ed = g.editor = monaco.editor.create(g.host, o);
    roomySuggest(ed);
    if (S.opSymbols) S.opSymbols.attach(ed); // vẽ toán tử thành ký hiệu + tự sửa => / =<
    if (S.colorCodes) S.colorCodes.attach(ed); // ô màu + bảng chọn màu cho mã màu Mini World trong chuỗi
    if (S.smartEnter) S.smartEnter.attach(ed); // Enter: tự thêm end / dấu phẩy trong bảng
    if (S.indentGuides) S.indentGuides.attach(ed); // vạch thụt dòng theo mức thụt thật (mọi số dấu cách)
    if (S.gutterMarks) S.gutterMarks.attach(ed); // biểu tượng lỗi / cảnh báo trước số dòng
    if (S.codeTools) S.codeTools.attach(ed); // menu chuột phải: Beautify / Minify / Reformat cho đoạn chọn
    closeStaleProblem(ed);
    ed.onDidFocusEditorWidget(function(){ focusGroup(g, true); });
    ed.onDidChangeCursorPosition(function(e){ if (g === cur) hooks.pos(e.position); if (hooks.foot) hooks.foot(g); });
    ed.onDidChangeModel(function(){ if (hooks.foot) hooks.foot(g); });
    ed.onDidChangeModelOptions(function(){ if (hooks.foot) hooks.foot(g); });
    // Con trỏ / vùng chọn / cuộn đổi: ghi lại phiên (hẹn giờ, không ghi mỗi lần gõ)
    ed.onDidChangeCursorSelection(function(){ save(); });
    ed.onDidScrollChange(function(e){ if (e.scrollTopChanged || e.scrollLeftChanged) save(); });
    ed.onDidBlurEditorText(function(){ if (S.settings.get('autoSave') === 'focus') autoSaveAll(); });
    return ed;
  }

  /**
   * <summary>
   * Khung xem lỗi ngay trong code (Alt+F8, nút ▲▼ trên thanh dưới): Monaco giữ khung mở và chỉ in nghiêng lời báo
   * khi lỗi đó đã được sửa. Ở đây lỗi đang xem biến mất thì đóng khung luôn (không lấy focus, vẫn gõ tiếp được).
   * Dùng phần nội bộ của Monaco (markerController: _widget, _model); bản Monaco khác thiếu thì thôi.
   * </summary>
   */
  function closeStaleProblem(ed){
    var sub = monaco.editor.onDidChangeMarkers(function(uris){
      var m = ed.getModel();
      if (!m || !uris.some(function(u){ return u.toString() === m.uri.toString(); })) return;
      // Đợi Monaco cập nhật khung của nó trước (nó cũng nghe sự kiện này)
      setTimeout(function(){
        try {
          var c = ed.getContribution('editor.contrib.markerController'), w = c && c._widget, list = c && c._model, mm = ed.getModel();
          if (!w || !list || !mm || !w.position) return;
          if (!list.find(mm.uri, w.position)) c.close(false);
        } catch (e) { /* bản Monaco khác: giữ mặc định */ }
      }, 0);
    });
    ed.onDidDispose(function(){ sub.dispose(); });
  }

  /**
   * <summary>
   * Khung gợi ý rộng và cao hơn mặc định của Monaco (430px, vài dòng), luôn mở phần tài liệu bên cạnh.
   * Monaco không có tùy chọn công khai cho việc này: ghi thẳng vào kích thước nó tự nhớ (người dùng vẫn kéo mép để đổi được).
   * Bề rộng theo cỡ chữ đang dùng để zoom lớn vẫn đọc được.
   * </summary>
   */
  function roomySuggest(ed){
    try {
      var fs = S.settings.fontSize(), sf = Math.max(11, Math.round(fs * 0.92));
      // Khung gợi ý gọn: chữ nhỏ hơn code một chút, 9 dòng
      ed.updateOptions({ suggestFontSize: sf, suggestLineHeight: Math.round(sf * 1.65) });
      var c = ed.getContribution('editor.contrib.suggestController'), w = c && c.widget && c.widget.value;
      if (!w || !w._persistedSize) return;
      w._persistedSize.store({ width: Math.max(Math.round(sf * 19), 280), height: Math.round(sf * 1.65) * 9 + 2 });
      // Tài liệu bên cạnh: theo cài đặt (mặc định tắt); Ctrl+Space khi danh sách đang mở để bật/tắt nhanh
      if (w._setDetailsVisible) w._setDetailsVisible(!!S.settings.get('suggestDocs'));
      var dw = w._details && w._details.widget;
      if (dw && dw._size) dw._size = new dw._size.constructor(Math.max(Math.round(sf * 24), 320), dw._size.height);
    } catch (e) { /* bản Monaco khác: giữ mặc định */ }
  }

  // Cài đặt đổi (font, cỡ chữ, zoom, minimap...): áp cho mọi editor
  S.settings.on(function(k){
    var o = S.settings.monaco();
    groups.forEach(function(g){ if (g.editor) { g.editor.updateOptions(o); roomySuggest(g.editor); } });
    if (window.monaco && (k === 'font' || k === 'customFont')) setTimeout(function(){ monaco.editor.remeasureFonts(); }, 60);
    hooks.zoom && hooks.zoom();
    if (k === 'bracketPairs' && window.monaco) monaco.editor.getModels().forEach(brackets);
    if (k === 'clearNumbers' && window.monaco) defineTheme();
    gutterClasses();
    if ((k === 'nameColors' || k === 'mwColors' || k === 'mwEventColor') && S.mwColors) S.mwColors.refresh();
    if (hooks.foot) groups.forEach(function(g){ hooks.foot(g); }); // nút Event / dọn code trên thanh dưới
  });

  /** <summary>Lớp trên body cho lề trái (CSS trong views/editor/GutterMarksView.css): số dòng đang đứng in đậm.</summary> */
  function gutterClasses(){
    document.body.classList.toggle('ed-clear-nums', S.settings.get('clearNumbers') !== false);
    document.body.classList.toggle('sh-panels', S.settings.get('panelGap') !== false); // vạch mảnh ngăn Explorer với code (views/shell/ExplorerView.css)
  }
  gutterClasses();

  /** <summary>Tô màu ngoặc theo cặp: Monaco giữ cờ này ở từng model, đổi tùy chọn editor thôi chưa đủ.</summary> */
  function brackets(m){ m.updateOptions({ bracketColorizationOptions: { enabled: S.settings.get('bracketPairs') !== false, independentColorPoolPerBracketType: false } }); }

  /** <summary>Lấy (hoặc tạo) model Monaco cho một tệp.</summary> */
  function modelOf(path){
    if (models[path]) return models[path];
    var lang = /\.lua$/i.test(path) ? 'lua' : /\.(json|mwproj)$/i.test(path) ? 'json' : /\.md$/i.test(path) ? 'markdown' : 'plaintext';
    var m = monaco.editor.createModel(ws.files[path] || '', lang, monaco.Uri.from({ scheme: 'file', path: '/' + path }));
    brackets(m);
    var e = models[path] = { model: m, saved: m.getAlternativeVersionId() };
    m.onDidChangeContent(function(){
      // Sửa nội dung thì tab xem trước thành tab thường
      groups.forEach(function(g){ if (g.preview === path) { g.preview = null; renderTabs(g); } });
      markDirty(path);
      if (!e.silent && S.settings.get('autoSave') === 'delay') autoSoon(path);
    });
    return e;
  }

  function isDirty(path){ var e = models[path]; return !!e && e.model.getAlternativeVersionId() !== e.saved; }
  /** <summary>Mọi tệp chưa lưu, kể cả tệp không mở tab (vd sửa qua "đổi tên" F2 trên nhiều tệp).</summary> */
  function dirtyPaths(){ return Object.keys(models).filter(isDirty); }
  function openPaths(){ var s = {}; groups.forEach(function(g){ g.tabs.forEach(function(t){ s[t.p] = 1; }); }); return Object.keys(s); }
  function openIn(path){ return groups.filter(function(g){ return idx(g, path) >= 0; }); }

  function markDirty(path){
    var d = isDirty(path), st = state[path];
    area.querySelectorAll('.tab').forEach(function(t){
      if (t.dataset.p !== path) return;
      t.classList.toggle('dirty', d);
      ['failed', 'gone', 'changed'].forEach(function(k){ t.classList.toggle(k, !!st && st.kind === k); });
    });
    hooks.dirty(path, d);
    hooks.saveState();
  }

  /** <summary>Bỏ model khi không còn nhóm nào mở tệp.</summary> */
  function dropModel(path){
    if (!models[path] || openIn(path).length) return;
    models[path].model.dispose(); delete models[path]; delete state[path];
  }
  //#endregion

  //#region [Groups]
  /** <summary>Chữ cố định trên khung một nhóm (vẽ lại khi đổi ngôn ngữ giao diện).</summary> */
  function groupLabels(g){
    g.el.querySelector('[data-ga=split]').title = tr('Split editor right (Ctrl+\\) · Alt+click: split down');
    g.el.querySelector('[data-ga=more]').title = tr('More actions');
    g.el.querySelector('.eg-empty p').textContent = tr('Drop a tab here, or open a file from the Explorer');
  }

  /** <summary>Tạo một nhóm editor (chưa gắn vào cây bố cục).</summary> */
  function makeGroup(){
    var g = { id: ++seq, tabs: [], active: null, preview: null, views: {}, mru: [], editor: null };
    var el = g.el = document.createElement('div');
    el.className = 'eg';
    el.innerHTML =
      '<div class="eg-bar"><div class="tabs" role="tablist"></div>' +
        '<div class="eg-acts">' +
          '<button class="icon-btn" data-ga="split"><i class="fa-solid fa-table-columns"></i></button>' +
          '<button class="icon-btn" data-ga="more"><i class="fa-solid fa-ellipsis"></i></button>' +
        '</div></div>' +
      '<div class="eg-body"><div class="eg-host"></div>' +
        '<div class="eg-empty"><i class="fa-solid fa-moon"></i><p></p></div>' +
        '<div class="eg-drop" hidden></div></div>' +
      '<div class="eg-foot"></div>'; // thanh dưới của nhóm (zoom, lỗi, dọn code, Ln/Ch, thụt lề, xuống dòng, mã hóa): EditorBarView.js
    g.tabsEl = el.querySelector('.tabs'); g.host = el.querySelector('.eg-host'); g.drop = el.querySelector('.eg-drop'); g.foot = el.querySelector('.eg-foot');
    groupLabels(g);
    el._g = g;
    groups.push(g);
    if (hooks.foot) hooks.foot(g);
    return g;
  }

  /** <summary>Tìm nút cha của một nút trong cây (null nếu là gốc).</summary> */
  function parentOf(node, from){
    from = from || root;
    if (!from.kids) return null;
    for (var i = 0; i < from.kids.length; i++) {
      if (from.kids[i] === node) return from;
      var p = parentOf(node, from.kids[i]);
      if (p) return p;
    }
    return null;
  }
  function leafOf(g, from){
    from = from || root;
    if (from.g) return from.g === g ? from : null;
    for (var i = 0; i < from.kids.length; i++) { var l = leafOf(g, from.kids[i]); if (l) return l; }
    return null;
  }
  /** <summary>Các nhóm theo thứ tự trên màn hình (trái → phải, trên → dưới).</summary> */
  function ordered(node, out){
    node = node || root; out = out || [];
    if (node.g) out.push(node.g); else node.kids.forEach(function(k){ ordered(k, out); });
    return out;
  }

  /**
   * <summary>Chia nhóm g, đặt nhóm mới ở phía side ('right' | 'left' | 'down' | 'up'). Trả nhóm mới.</summary>
   */
  function split(g, side){
    var n = makeGroup(), leaf = leafOf(g), dir = side === 'left' || side === 'right' ? 'row' : 'col';
    var after = side === 'right' || side === 'down', nl = { g: n }, p = parentOf(leaf);
    if (p && p.dir === dir) {
      var i = p.kids.indexOf(leaf), half = p.sizes[i] / 2;
      p.sizes[i] = half;
      p.kids.splice(i + (after ? 1 : 0), 0, nl);
      p.sizes.splice(i + (after ? 1 : 0), 0, half);
    } else {
      // Thay lá bằng nhánh mới gồm lá cũ + lá mới
      var copy = { g: leaf.g };
      delete leaf.g;
      leaf.dir = dir; leaf.kids = after ? [copy, nl] : [nl, copy]; leaf.sizes = [.5, .5];
    }
    maxed = null;
    layout();
    return n;
  }

  /** <summary>Gỡ nhóm khỏi cây (không hỏi lưu: tab đã được đóng/chuyển trước đó).</summary> */
  function removeGroup(g){
    if (groups.length < 2) return;
    var at = ordered().indexOf(g), leaf = leafOf(g), p = parentOf(leaf), i = p.kids.indexOf(leaf);
    p.kids.splice(i, 1);
    var gone = p.sizes.splice(i, 1)[0];
    p.sizes[Math.max(0, i - 1)] += gone;
    if (p.kids.length === 1) { // nhánh còn một con: nhập con vào nhánh
      var only = p.kids[0];
      delete p.dir; delete p.kids; delete p.sizes;
      Object.assign(p, only);
      var pp = parentOf(p);
      if (p.kids && pp && pp.dir === p.dir) { // cùng hướng với nhánh ông: dàn phẳng
        var j = pp.kids.indexOf(p), s = pp.sizes[j];
        pp.kids.splice.apply(pp.kids, [j, 1].concat(p.kids));
        pp.sizes.splice.apply(pp.sizes, [j, 1].concat(p.sizes.map(function(x){ return x * s; })));
      }
    }
    disposeEditor(g);
    groups.splice(groups.indexOf(g), 1);
    if (maxed === g) maxed = null;
    if (cur === g) cur = null;
    layout();
    if (!cur) focusGroup(ordered()[Math.max(0, at - 1)] || groups[0]);
  }

  /** <summary>Hủy Monaco của nhóm (bỏ model trước để Monaco không báo lỗi "Canceled" của tác vụ nền).</summary> */
  function disposeEditor(g){
    if (!g.editor) return;
    g.editor.setModel(null);
    var ed = g.editor; g.editor = null;
    setTimeout(function(){ ed.dispose(); }, 0);
  }

  /** <summary>Đổi chỗ nhóm với nhóm kề theo hướng side, nếu có cùng nhánh.</summary> */
  function moveGroup(g, side){
    var leaf = leafOf(g), dir = side === 'left' || side === 'right' ? 'row' : 'col', node = leaf, p;
    while ((p = parentOf(node)) && p.dir !== dir) node = p;
    if (!p) { // không có nhánh cùng hướng: chia mới rồi chuyển hết tab sang
      if (groups.length < 2) return;
      var leafP = parentOf(leaf), i0 = leafP.kids.indexOf(leaf);
      leafP.kids.splice(i0, 1); var s0 = leafP.sizes.splice(i0, 1)[0]; leafP.sizes[Math.max(0, i0 - 1)] += s0;
      if (leafP.kids.length === 1) { var only = leafP.kids[0]; delete leafP.dir; delete leafP.kids; delete leafP.sizes; Object.assign(leafP, only); }
      var old = root, nl = { g: g };
      root = { dir: dir, kids: side === 'left' || side === 'up' ? [nl, old] : [old, nl], sizes: side === 'left' || side === 'up' ? [.4, .6] : [.6, .4] };
      layout(); return;
    }
    var i = p.kids.indexOf(node), j = i + (side === 'right' || side === 'down' ? 1 : -1);
    if (j < 0 || j >= p.kids.length) return;
    var t = p.kids[i]; p.kids[i] = p.kids[j]; p.kids[j] = t;
    var s = p.sizes[i]; p.sizes[i] = p.sizes[j]; p.sizes[j] = s;
    layout();
  }

  /** <summary>Chia đều kích thước mọi nhóm.</summary> */
  function evenSizes(node){
    node = node || root;
    if (node.kids) { node.sizes = node.kids.map(function(){ return 1 / node.kids.length; }); node.kids.forEach(evenSizes); }
    if (node === root) layout();
  }

  /** <summary>Đổi bố cục ngang ↔ dọc.</summary> */
  function flip(node){
    node = node || root;
    if (node.kids) { node.dir = node.dir === 'row' ? 'col' : 'row'; node.kids.forEach(flip); }
    if (node === root) layout();
  }

  /** <summary>Chọn nhóm đang dùng. focusOnly: chỉ đổi trạng thái, không gọi focus() vào editor.</summary> */
  function focusGroup(g, focusOnly){
    if (!g) return;
    var changed = cur !== g;
    cur = g;
    groups.forEach(function(x){ x.el.classList.toggle('cur', x === g); });
    if (changed) { hooks.active(fileOf(g)); if (g.editor && fileOf(g)) hooks.pos(g.editor.getPosition()); save(); }
    if (!focusOnly && g.editor && fileOf(g)) g.editor.focus();
  }
  //#endregion

  //#region [Layout] Vẽ cây bố cục và thanh chia
  /** <summary>Vẽ lại cây bố cục. Phần tử của nhóm (và Monaco bên trong) được giữ nguyên, chỉ gắn lại.</summary> */
  function layout(){
    function build(node, size){
      var el;
      if (node.g) el = node.g.el;
      else {
        el = document.createElement('div');
        el.className = 'eg-split ' + node.dir;
        node.kids.forEach(function(k, i){
          if (i) el.appendChild(sash(node, i, el));
          el.appendChild(build(k, node.sizes[i]));
        });
      }
      el.style.flex = size + ' 1 0px';
      return el;
    }
    var active = document.activeElement;
    area.textContent = '';
    area.appendChild(build(root, 1));
    area.classList.toggle('maxed', !!maxed);
    groups.forEach(function(g){ g.el.classList.toggle('max', g === maxed); g.el.classList.toggle('solo', groups.length === 1); });
    if (active && area.contains(active) && active.focus) active.focus({ preventScroll: true });
    refreshEmpty();
    save();
  }

  /** <summary>Thanh chia giữa kids[i-1] và kids[i]: kéo để đổi tỉ lệ, nhấp đôi để chia đều.</summary> */
  function sash(node, i, box){
    var s = document.createElement('div'), row = node.dir === 'row';
    s.className = 'eg-sash';
    s.setAttribute('role', 'separator');
    s.addEventListener('pointerdown', function(e){
      e.preventDefault(); s.setPointerCapture(e.pointerId); s.classList.add('drag');
      var full = row ? box.clientWidth : box.clientHeight, a = node.sizes[i - 1], b = node.sizes[i], p0 = row ? e.clientX : e.clientY;
      var sumW = node.sizes.reduce(function(x, y){ return x + y; }, 0), min = 120 / full * sumW;
      s.onpointermove = function(ev){
        var d = ((row ? ev.clientX : ev.clientY) - p0) / full * sumW;
        d = Math.max(min - a, Math.min(b - min, d));
        node.sizes[i - 1] = a + d; node.sizes[i] = b - d;
        var kids = [].filter.call(box.children, function(c){ return !c.classList.contains('eg-sash'); });
        kids[i - 1].style.flex = node.sizes[i - 1] + ' 1 0px'; kids[i].style.flex = node.sizes[i] + ' 1 0px';
      };
      s.onpointerup = function(){ s.onpointermove = s.onpointerup = null; s.classList.remove('drag'); save(); };
    });
    s.addEventListener('dblclick', function(){ evenSizes(node); layout(); });
    return s;
  }

  /** <summary>Trạng thái trống: chỉ một nhóm và không có tab → hiện màn hình chào.</summary> */
  function refreshEmpty(){
    var any = groups.some(function(g){ return g.tabs.length; });
    wsEl.classList.toggle('has-tab', any || groups.length > 1);
    groups.forEach(function(g){ g.el.classList.toggle('empty', !g.tabs.length); });
  }
  //#endregion

  //#region [Tabs]
  function idx(g, path){ for (var i = 0; i < g.tabs.length; i++) if (g.tabs[i].p === path) return i; return -1; }

  /** <summary>Vẽ thanh tab của một nhóm. Tab ghim đứng đầu.</summary> */
  function renderTabs(g){
    g.tabs.sort(function(a, b){ return (b.pin ? 1 : 0) - (a.pin ? 1 : 0); });
    g.tabsEl.innerHTML = g.tabs.map(function(t){
      if (isView(t.p)) return viewTab(g, t);
      var p = t.p, fi = S.ui.fileIcon(p), dup = g.tabs.some(function(o){ return o.p !== p && W.baseOf(o.p) === W.baseOf(p); });
      var st = state[p], stTip = !st ? '' : ' ' + (st.kind === 'gone' ? tr('(deleted on disk: Ctrl+S creates it again)') : st.kind === 'changed' ? tr('(changed on disk: Ctrl+S lets you compare)') : tr('(could not save: {0})', st.err && st.err.name || 'error'));
      return '<div class="tab' + (p === g.active ? ' on' : '') + (isDirty(p) ? ' dirty' : '') + (t.pin ? ' pin' : '') + (g.preview === p ? ' preview' : '') + (st ? ' ' + st.kind : '') +
        '" role="tab" draggable="true" data-p="' + esc(p) + '" title="' + esc(p) + stTip + (g.preview === p ? ' ' + tr('(preview: double-click to keep open)') : '') + '">' +
        '<i class="ic ' + fi.cls + ' ' + fi.ic + '"></i><span class="nm">' + esc(W.baseOf(p)) + '</span>' +
        (dup && W.parentOf(p) ? '<span class="dir">' + esc(W.parentOf(p)) + '</span>' : '') +
        tabBtns(t) + '</div>';
    }).join('');
    var on = g.tabsEl.querySelector('.tab.on');
    if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  /** <summary>Nút cuối tab: ghim / bỏ ghim (kiểu Visual Studio) rồi nút đóng.</summary> */
  function tabBtns(t){
    return '<button class="icon-btn pn" data-' + (t.pin ? 'unpin' : 'pin') + ' title="' + esc(tr(t.pin ? 'Unpin' : 'Pin')) + '"><i class="fa-solid fa-thumbtack"></i></button>' +
      '<button class="icon-btn x" data-close title="' + esc(tr('Close (Ctrl+W)')) + '"><i class="fa-solid fa-xmark"></i></button>';
  }

  /** <summary>HTML tab của một công cụ: icon + tên theo ngôn ngữ giao diện.</summary> */
  function viewTab(g, t){
    var v = VIEWS[t.p], nm = v.title();
    return '<div class="tab view' + (t.p === g.active ? ' on' : '') + (t.pin ? ' pin' : '') + '" role="tab" draggable="true" data-p="' + esc(t.p) + '" title="' + esc(nm) + '">' +
      (/^data:image\//.test(v.icon || '') ? '<img class="ic view ic-img" src="' + esc(v.icon) + '" alt="">' : '<i class="ic view ' + v.icon + '"></i>') + '<span class="nm">' + esc(nm) + '</span>' +
      tabBtns(t) + '</div>';
  }

  /** <summary>Gắn phần tử của công cụ vào thân nhóm g (lấy khỏi nhóm cũ nếu có), ẩn Monaco của nhóm.</summary> */
  function mountView(g, path){
    var v = VIEWS[path];
    if (!v.el) { v.el = v.create(); v.el.classList.add('eg-view'); v.el.tabIndex = -1; if (v.keep) v.el.dataset.keep = '1'; }
    if (g.editor && g.editor.getModel()) g.editor.setModel(null);
    groups.forEach(function(o){ if (o !== g && o.viewEl === v.el) unmountView(o); });
    if (g.viewEl && g.viewEl !== v.el) unmountView(g);
    var body = g.el.querySelector('.eg-body');
    if (v.el.parentNode !== body) body.appendChild(v.el); // gắn lại vào chỗ cũ sẽ làm iframe tải lại
    v.el.hidden = false;
    g.viewEl = v.el; g.host.hidden = true;
    if (v.onShow) v.onShow();
  }
  /** <summary>Gỡ công cụ khỏi nhóm g (nếu nó còn nằm ở đó) và hiện lại Monaco.</summary> */
  function unmountView(g){
    if (g.viewEl && g.viewEl.parentNode === g.el.querySelector('.eg-body')) {
      if (g.viewEl.dataset.keep) g.viewEl.hidden = true; else g.viewEl.remove();
    }
    g.viewEl = null; g.host.hidden = false;
  }
  /** <summary>Tab công cụ 'keep' không còn mở ở nhóm nào: bỏ phần tử, báo công cụ (onClose).</summary> */
  function dropView(path){
    var v = VIEWS[path];
    if (!v || !v.keep || !v.el || groups.some(function(o){ return idx(o, path) >= 0; })) return;
    groups.forEach(function(o){ if (o.viewEl === v.el) unmountView(o); });
    v.el.remove(); v.el = null;
    if (v.onClose) v.onClose();
  }

  /**
   * <summary>Mở tệp (hoặc công cụ 'view:&lt;id&gt;') trong một nhóm.</summary>
   * <param name="o">{ group, line, col, preview: mở dạng xem trước, index: vị trí chèn tab, focus (mặc định true), pin }</param>
   */
  async function openFile(path, o){
    o = o || {};
    if (!openable(path)) return;
    if (isView(path)) { // công cụ: chỉ một nơi; đang mở ở nhóm khác thì chuyển sang nhóm được chọn (hoặc chỉ hiện lên)
      var at0 = openIn(path)[0];
      if (at0 && !o.group) o.group = at0;
      else if (at0 && o.group !== at0) await closeTab(at0, path, { force: true });
      o.preview = false;
    }
    try { await loadMonaco(); } catch(e) { S.ui.toast('Could not load the code editor. Check the internet connection and reload.', 'err'); return; }
    if (!openable(path)) return; // dự án đã đóng trong lúc chờ nạp Monaco
    var g = o.group || cur || groups[0], i = idx(g, path);
    if (i < 0) {
      var at = o.index != null ? o.index : idx(g, g.active) + 1 || g.tabs.length;
      if (o.preview && g.preview && g.preview !== path) { // thay tab xem trước cũ
        var pi = idx(g, g.preview), old = g.preview;
        if (pi >= 0 && !isDirty(old)) {
          g.tabs.splice(pi, 1); if (at > pi) at--;
          if (g.active === old) g.active = null;
          delete g.views[old]; g.mru = g.mru.filter(function(x){ return x !== old; }); dropModel(old);
        }
      }
      at = Math.max(at, g.tabs.filter(function(t){ return t.pin; }).length);
      g.tabs.splice(Math.min(at, g.tabs.length), 0, { p: path, pin: !!o.pin });
      g.preview = o.preview ? path : g.preview === path ? null : g.preview;
    } else if (!o.preview && g.preview === path) g.preview = null;
    show(g, path, o.line, o.focus !== false, o.col);
  }

  /** <summary>Đưa tệp (đã có tab) lên editor của nhóm.</summary> */
  function show(g, path, line, focus, col){
    if (g.active && g.active !== path && g.editor && g.editor.getModel()) g.views[g.active] = g.editor.saveViewState();
    g.active = path;
    g.mru = [path].concat(g.mru.filter(function(x){ return x !== path; }));
    if (isView(path)) {
      mountView(g, path);
      renderTabs(g); refreshEmpty();
      if (focus) { focusGroup(g); VIEWS[path].el.focus({ preventScroll: true }); }
      if (g === cur) { hooks.active(null); hooks.pos(null); }
      save();
      return;
    }
    unmountView(g);
    var ed = ensureEditor(g), e = modelOf(path);
    if (ed.getModel() !== e.model) { ed.setModel(e.model); if (g.views[path]) ed.restoreViewState(g.views[path]); }
    if (line) { ed.revealLineInCenter(line); ed.setPosition({ lineNumber: line, column: col || 1 }); }
    renderTabs(g); refreshEmpty();
    if (focus) { focusGroup(g); ed.focus(); }
    if (g === cur) { hooks.active(path); hooks.pos(ed.getPosition()); }
    save();
  }

  /**
   * <summary>Đóng tab. Hỏi lưu nếu tệp chưa lưu và không còn mở ở nhóm khác.</summary>
   * <param name="o">{ force: không hỏi, keepGroup: không tự đóng nhóm rỗng }</param>
   * <returns>Promise&lt;boolean&gt; false nếu người dùng hủy.</returns>
   */
  async function closeTab(g, path, o){
    o = o || {};
    var i = idx(g, path);
    if (i < 0) return true;
    if (!o.force && isDirty(path) && openIn(path).length === 1) {
      var v = await S.ui.dialog({ title: tr('Save changes to {0}?', W.baseOf(path)), html: '<p>' + esc(tr('Your changes will be lost if you don\'t save them.')) + '</p>', ok: 'Save', extra: { x: 'discard', label: 'Don\'t save' } });
      if (!v) return false;
      if (v !== 'discard' && !await saveFile(path)) return false;
    }
    i = idx(g, path); // danh sách có thể đổi trong lúc chờ hộp thoại
    if (i < 0) return true;
    if (!o.force) closed.push(path);
    g.tabs.splice(i, 1);
    delete g.views[path];
    g.mru = g.mru.filter(function(x){ return x !== path; });
    if (g.preview === path) g.preview = null;
    if (isView(path) && VIEWS[path] && g.viewEl === VIEWS[path].el) unmountView(g);
    if (isView(path)) dropView(path);
    if (g.active === path) {
      g.active = null;
      var next = g.mru.filter(function(x){ return idx(g, x) >= 0; })[0] || (g.tabs[Math.min(i, g.tabs.length - 1)] || {}).p;
      if (next) show(g, next, null, g === cur && area.contains(document.activeElement));
      else if (g.editor) g.editor.setModel(null);
    }
    dropModel(path);
    if (!g.tabs.length && !o.keepGroup && groups.length > 1) removeGroup(g);
    else { renderTabs(g); refreshEmpty(); }
    if (g === cur && !g.active) { hooks.active(null); hooks.pos(null); }
    save();
    return true;
  }

  /** <summary>Đóng nhiều tab của một nhóm; dừng nếu người dùng hủy.</summary> */
  async function closeMany(g, list){ for (var p of list) if (!await closeTab(g, p)) return false; return true; }

  /** <summary>Đóng mọi tab mở tệp path ở mọi nhóm (vd khi tệp bị xóa).</summary> */
  function closePath(path, force){
    groups.slice().forEach(function(g){ if (idx(g, path) >= 0) closeTab(g, path, { force: force }); });
  }

  /** <summary>Đóng cả nhóm (hỏi lưu từng tệp).</summary> */
  async function closeGroup(g){
    if (!await closeMany(g, g.tabs.map(function(t){ return t.p; }))) return;
    if (groups.indexOf(g) >= 0 && groups.length > 1) removeGroup(g);
  }

  function setPin(g, path, pin){ var t = g.tabs[idx(g, path)]; if (!t) return; t.pin = pin; if (pin && g.preview === path) g.preview = null; renderTabs(g); save(); }

  /**
   * <summary>Chuyển (hoặc sao chép) một tab sang nhóm khác, giữ vị trí cuộn/con trỏ.</summary>
   * <param name="copy">true = giữ tab ở nhóm cũ.</param>
   */
  async function moveTab(from, path, to, index, copy){
    if (isView(path)) copy = false; // công cụ chỉ mở ở một nơi
    if (from === to) {
      var i = idx(from, path), t = from.tabs[i];
      if (index == null || index === i || index === i + 1) return;
      from.tabs.splice(i, 1); from.tabs.splice(index > i ? index - 1 : index, 0, t);
      renderTabs(from); save(); return; // renderTabs xếp lại: tab ghim luôn đứng đầu
    }
    var view = from.active === path && from.editor && from.editor.getModel() ? from.editor.saveViewState() : from.views[path], pin = (from.tabs[idx(from, path)] || {}).pin;
    if (view) to.views[path] = view;
    var j = idx(to, path);
    if (j >= 0 && index != null) { to.tabs.splice(j, 1); if (index > j) index--; }
    await openFile(path, { group: to, index: j >= 0 && index == null ? j : index, pin: pin });
    if (!copy) await closeTab(from, path, { force: true });
  }

  /** <summary>Mở lại tab vừa đóng.</summary> */
  function reopen(){
    while (closed.length) { var p = closed.pop(); if (openable(p)) return openFile(p); }
  }
  //#endregion

  //#region [Tab events]
  area.addEventListener('mousedown', function(e){
    var el = e.target.closest('.eg');
    if (el && el._g !== cur) focusGroup(el._g, !!e.target.closest('.eg-body'));
  });

  area.addEventListener('click', function(e){
    var el = e.target.closest('.eg');
    if (!el) return;
    var g = el._g, t = e.target.closest('.tab'), a = e.target.closest('[data-ga]');
    if (a) {
      if (a.dataset.ga === 'split') splitActive(g, e.altKey ? 'down' : 'right');
      else { var r = a.getBoundingClientRect(); S.ui.menu(r.right - 220, r.bottom + 2, groupMenu(g)); }
      return;
    }
    if (!t) return;
    if (e.target.closest('[data-close]')) closeTab(g, t.dataset.p);
    else if (e.target.closest('[data-unpin]')) setPin(g, t.dataset.p, false);
    else if (e.target.closest('[data-pin]')) setPin(g, t.dataset.p, true);
    else openFile(t.dataset.p, { group: g });
  });
  area.addEventListener('dblclick', function(e){
    var t = e.target.closest('.tab'), el = e.target.closest('.eg');
    if (t && el._g.preview === t.dataset.p) { el._g.preview = null; renderTabs(el._g); save(); }
  });
  area.addEventListener('auxclick', function(e){ var t = e.target.closest('.tab'); if (t && e.button === 1) closeTab(e.target.closest('.eg')._g, t.dataset.p); });
  area.addEventListener('mousedown', function(e){ if (e.button === 1 && e.target.closest('.tab')) e.preventDefault(); }); // không bật cuộn tự động
  // Lăn chuột trên thanh tab: cuộn ngang
  area.addEventListener('wheel', function(e){
    var bar = e.target.closest('.tabs');
    if (!bar || e.ctrlKey || !e.deltaY) return;
    bar.scrollLeft += e.deltaY; e.preventDefault();
  }, { passive: false });

  area.addEventListener('contextmenu', function(e){
    var t = e.target.closest('.tab'), el = e.target.closest('.eg');
    if (!el || !e.target.closest('.eg-bar')) return;
    e.preventDefault();
    var g = el._g;
    if (!t) { S.ui.menu(e.clientX, e.clientY, groupMenu(g)); return; }
    var p = t.dataset.p, tab = g.tabs[idx(g, p)], others = g.tabs.filter(function(x){ return x.p !== p && !x.pin; }).map(function(x){ return x.p; });
    var right = g.tabs.slice(idx(g, p) + 1).filter(function(x){ return !x.pin; }).map(function(x){ return x.p; });
    var items = [
      { label: 'Close', kbd: 'Ctrl+W', icon: 'fa-solid fa-xmark', run: function(){ closeTab(g, p); } },
      { label: 'Close others', icon: '', run: function(){ closeMany(g, others); } },
      { label: 'Close to the right', icon: '', run: function(){ closeMany(g, right); } },
      { label: 'Close saved', icon: '', run: function(){ closeMany(g, g.tabs.filter(function(x){ return !x.pin && !isDirty(x.p); }).map(function(x){ return x.p; })); } },
      { label: 'Close all', icon: '', run: function(){ closeMany(g, g.tabs.filter(function(x){ return !x.pin; }).map(function(x){ return x.p; })); } },
      '-',
      tab.pin ? { label: 'Unpin', icon: 'fa-solid fa-thumbtack-slash', run: function(){ setPin(g, p, false); } }
              : { label: 'Pin', icon: 'fa-solid fa-thumbtack', run: function(){ setPin(g, p, true); } }
    ];
    if (g.preview === p) items.push({ label: 'Keep open', icon: 'fa-solid fa-lock', run: function(){ g.preview = null; renderTabs(g); save(); } });
    items.push('-',
      { label: 'Split right', icon: 'fa-solid fa-table-columns', kbd: 'Ctrl+\\', run: function(){ splitWith(g, p, 'right', true); } },
      { label: 'Split down', icon: 'fa-solid fa-table-columns fa-rotate-90', run: function(){ splitWith(g, p, 'down', true); } },
      { label: 'Move to new group on the right', icon: 'fa-solid fa-arrow-right-to-bracket', run: function(){ splitWith(g, p, 'right', false); } },
      { label: 'Move to new group below', icon: 'fa-solid fa-arrow-down', run: function(){ splitWith(g, p, 'down', false); } });
    if (groups.length > 1) items.push({ label: 'Move to next group', icon: 'fa-solid fa-angles-right', kbd: 'Ctrl+Alt+→', run: function(){ toNeighbor(g, p, 1); } });
    if (!isView(p)) items.push('-',
      { label: 'Reveal in Explorer', icon: 'fa-regular fa-copy', run: function(){ hooks.reveal(p); } },
      { label: 'Copy path', icon: 'fa-regular fa-clipboard', run: function(){ if (navigator.clipboard) navigator.clipboard.writeText(p).then(function(){ S.ui.toast('Path copied.'); }); } });
    S.ui.menu(e.clientX, e.clientY, items);
  });

  /** <summary>Menu "…" của nhóm.</summary> */
  function groupMenu(g){
    var many = groups.length > 1, items = [
      { label: 'Split right', icon: 'fa-solid fa-table-columns', kbd: 'Ctrl+\\', run: function(){ splitActive(g, 'right'); } },
      { label: 'Split down', icon: 'fa-solid fa-table-columns fa-rotate-90', run: function(){ splitActive(g, 'down'); } },
      { label: 'Split left', icon: '', run: function(){ splitActive(g, 'left'); } },
      { label: 'Split up', icon: '', run: function(){ splitActive(g, 'up'); } },
      '-',
      { label: 'Close all in group', icon: 'fa-solid fa-xmark', run: function(){ closeMany(g, g.tabs.filter(function(x){ return !x.pin; }).map(function(x){ return x.p; })); } },
      { label: 'Close saved in group', icon: '', run: function(){ closeMany(g, g.tabs.filter(function(x){ return !x.pin && !isDirty(x.p); }).map(function(x){ return x.p; })); } },
      { label: 'Reopen closed tab', icon: 'fa-solid fa-rotate-left', kbd: 'Alt+Shift+T', run: reopen }
    ];
    if (many) items.push('-',
      { label: 'Close group', icon: 'fa-regular fa-square-minus', run: function(){ closeGroup(g); } },
      { label: maxed === g ? 'Restore group size' : 'Maximize group', icon: maxed === g ? 'fa-solid fa-down-left-and-up-right-to-center' : 'fa-solid fa-up-right-and-down-left-from-center', run: function(){ toggleMax(g); } },
      { label: 'Move group left', icon: 'fa-solid fa-arrow-left', run: function(){ moveGroup(g, 'left'); } },
      { label: 'Move group right', icon: 'fa-solid fa-arrow-right', run: function(){ moveGroup(g, 'right'); } },
      { label: 'Move group up', icon: 'fa-solid fa-arrow-up', run: function(){ moveGroup(g, 'up'); } },
      { label: 'Move group down', icon: 'fa-solid fa-arrow-down', run: function(){ moveGroup(g, 'down'); } },
      { label: 'Even group sizes', icon: 'fa-solid fa-grip-lines-vertical', run: function(){ evenSizes(); } },
      { label: 'Flip layout', icon: 'fa-solid fa-arrows-rotate', kbd: 'Alt+Shift+0', run: function(){ flip(); } },
      { label: 'Join all groups', icon: 'fa-solid fa-object-group', run: joinAll });
    return items;
  }

  /** <summary>Chia nhóm và mở tệp đang xem của nhóm ở nhóm mới (như VS Code "Split Editor").</summary> */
  function splitActive(g, side){
    if (!g.active) { split(g, side); return; }
    splitWith(g, g.active, side, true);
  }
  function splitWith(g, path, side, copy){
    if (!copy && g.tabs.length === 1) return; // chuyển tab duy nhất sang nhóm mới = không đổi gì
    var n = split(g, side);
    moveTab(g, path, n, null, copy);
  }

  /** <summary>Chuyển tab sang nhóm kế bên (d = 1 | -1) theo thứ tự trên màn hình; không có thì chia mới.</summary> */
  function toNeighbor(g, path, d){
    if (!path) return;
    var list = ordered(), to = list[list.indexOf(g) + d];
    if (!to) { if (g.tabs.length < 2) return; to = split(g, d > 0 ? 'right' : 'left'); }
    moveTab(g, path, to, null, false);
  }

  /** <summary>Gộp mọi nhóm về nhóm đang dùng.</summary> */
  async function joinAll(){
    var keep = cur || groups[0];
    for (var g of groups.slice()) if (g !== keep) for (var t of g.tabs.slice()) await moveTab(g, t.p, keep, null, false);
  }

  function toggleMax(g){ maxed = maxed === g ? null : g; layout(); }
  //#endregion

  //#region [Drag] Kéo tab: đổi thứ tự, sang nhóm khác, thả vào mép để chia
  var drag = null; // { g, p } (tab) hoặc { file } (tệp kéo từ Explorer)

  area.addEventListener('dragstart', function(e){
    var t = e.target.closest('.tab');
    if (!t) return;
    drag = { g: t.closest('.eg')._g, p: t.dataset.p };
    e.dataTransfer.effectAllowed = 'copyMove';
    e.dataTransfer.setData('application/x-everlyn-tab', t.dataset.p); // không dùng text/plain: Monaco sẽ chèn chữ khi thả
    t.classList.add('dragging');
  });
  // Trong lúc kéo (tab hoặc tệp từ Explorer): iframe của công cụ không được nuốt sự kiện kéo/thả,
  // nếu không thì không thả được tab vào nhóm đang hiện một công cụ (không chia, không chuyển nhóm được)
  document.addEventListener('dragstart', function(){ document.body.classList.add('ed-dragging'); }, true);
  ['dragend', 'drop'].forEach(function(n){ document.addEventListener(n, function(){ document.body.classList.remove('ed-dragging'); }, true); });
  area.addEventListener('dragend', function(){ drag = null; clearDrop(); area.querySelectorAll('.dragging').forEach(function(x){ x.classList.remove('dragging'); }); });

  function clearDrop(){
    area.querySelectorAll('.drop-before,.drop-after,.drop-end').forEach(function(x){ x.classList.remove('drop-before', 'drop-after', 'drop-end'); });
    groups.forEach(function(g){ g.drop.hidden = true; g.drop.className = 'eg-drop'; });
  }

  /** <summary>Vị trí chèn khi thả trên thanh tab: { index, tab, after }.</summary> */
  function tabSpot(g, e){
    var t = e.target.closest('.tab');
    if (!t) return { index: g.tabs.length, tab: null };
    var r = t.getBoundingClientRect(), after = e.clientX > r.left + r.width / 2;
    return { index: idx(g, t.dataset.p) + (after ? 1 : 0), tab: t, after: after };
  }

  /** <summary>Vùng thả trong thân nhóm: mép 1/4 = chia theo hướng đó, giữa = chuyển vào nhóm.</summary> */
  function zone(g, e){
    var r = g.el.querySelector('.eg-body').getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    var m = Math.min(x, 1 - x, y, 1 - y);
    if (m > .25) return 'center';
    return m === x ? 'left' : m === 1 - x ? 'right' : m === y ? 'up' : 'down';
  }

  area.addEventListener('dragover', function(e){
    var src = drag || (S.editors.dragFile ? { file: S.editors.dragFile } : null), el = e.target.closest('.eg');
    if (!src || !el) return;
    e.preventDefault(); e.stopPropagation(); // bắt ở pha capture, trước Monaco
    var copy = e.ctrlKey || e.altKey;
    e.dataTransfer.dropEffect = copy && !src.file ? 'copy' : 'move';
    clearDrop();
    var g = el._g;
    if (e.target.closest('.eg-bar')) {
      var s = tabSpot(g, e);
      if (s.tab) s.tab.classList.add(s.after ? 'drop-after' : 'drop-before'); else g.tabsEl.classList.add('drop-end');
    } else {
      var z = zone(g, e);
      if (src.g === g && z !== 'center' && g.tabs.length === 1 && !copy) z = 'center';
      g.drop.hidden = false; g.drop.classList.add('z-' + z);
    }
  }, true);
  area.addEventListener('dragleave', function(e){ if (!area.contains(e.relatedTarget)) clearDrop(); });
  area.addEventListener('drop', function(e){
    var src = drag || (S.editors.dragFile ? { file: S.editors.dragFile } : null), el = e.target.closest('.eg');
    clearDrop();
    if (!src || !el) return;
    e.preventDefault(); e.stopPropagation();
    var g = el._g, copy = e.ctrlKey || e.altKey;
    drag = null; S.editors.dragFile = null;
    if (e.target.closest('.eg-bar')) {
      var s = tabSpot(g, e);
      if (src.file) openFile(src.file, { group: g, index: s.index });
      else moveTab(src.g, src.p, g, s.index, copy);
      return;
    }
    var z = zone(g, e);
    if (z === 'center') {
      if (src.file) openFile(src.file, { group: g });
      else if (src.g !== g) moveTab(src.g, src.p, g, null, copy);
      return;
    }
    if (src.file) { openFile(src.file, { group: split(g, z) }); return; }
    if (src.g === g && g.tabs.length === 1 && !copy) return;
    var n = split(g, z);
    moveTab(src.g, src.p, n, null, copy);
  }, true);
  //#endregion

  //#region [Zoom] Ctrl + lăn chuột trên vùng editor: zoom theo nấc (cộng dồn để touchpad không nhảy quá nhanh)
  var wheelSum = 0;
  area.addEventListener('wheel', function(e){
    if (!(e.ctrlKey || e.metaKey) || !e.target.closest('.eg-body')) return;
    e.preventDefault(); e.stopPropagation();
    wheelSum += e.deltaMode ? e.deltaY * 33 : e.deltaY;
    if (Math.abs(wheelSum) < 40) return;
    S.settings.zoom(wheelSum < 0 ? 1 : -1);
    wheelSum = 0;
  }, { passive: false, capture: true });
  //#endregion

  //#region [Save] Ghi ra ổ đĩa, tự lưu, lỗi + cách khắc phục, tệp bị sửa/xóa ở ngoài
  // state[path] = { kind: 'failed', err } (lưu lỗi) | { kind: 'gone' } (tệp đã bị xóa ở ngoài)
  //   | { kind: 'changed' } (tệp bị sửa ở ngoài trong lúc còn sửa chưa lưu) – hiện trên tab và thanh trạng thái
  var state = {}, saving = {}, autoTimers = {}, AUTO_DELAY = 1000;

  function setState(path, st){ if (st) state[path] = st; else delete state[path]; markDirty(path); }

  /** <summary>Đặt nội dung model như vừa đọc từ đĩa: giữ được Undo, không tính là sửa, không kích hoạt tự lưu.</summary> */
  function setFromDisk(path, text){
    var e = models[path];
    if (!e) return;
    if (e.model.getValue() !== text) {
      e.silent = true;
      e.model.pushEditOperations([], [{ range: e.model.getFullModelRange(), text: text }], function(){ return null; });
      e.model.pushStackElement();
      e.silent = false;
    }
    e.saved = e.model.getAlternativeVersionId();
    setState(path, null);
  }

  /**
   * <summary>Lưu một tệp. Trả true khi thành công.</summary>
   * <param name="o">{ auto: tự lưu (không mở hộp thoại, không xin quyền), force: ghi đè dù tệp bị sửa ở ngoài }</param>
   */
  async function saveFile(path, o){
    o = o || {};
    path = typeof path === 'string' ? path : cur && cur.active;
    if (!path || !models[path] || !ws) return false;
    if (saving[path]) { await saving[path]; if (!isDirty(path) && !o.force) return true; }
    var e = models[path], ver = e.model.getAlternativeVersionId(), text = e.model.getValue(), w = ws;
    var job = (async function(){
      // Ctrl+S là cú bấm của người dùng: xin lại quyền ngay nếu trình duyệt đã quên (sau khi khởi động lại...)
      if (!o.auto && await w.permission(false) !== 'granted') await w.permission(true);
      var st = state[path], force = o.force || (st && st.kind === 'gone');
      // Đĩa đã có bản mới (phát hiện khi quét lại) trong lúc còn sửa chưa lưu: hỏi trước khi ghi đè
      if (!force && st && (st.kind === 'changed' || (st.err && st.err.name === 'ConflictError'))) throw S.disk.conflict(path, w.files[path]);
      await w.write(path, text, { force: force });
    })();
    saving[path] = job; hooks.saveState();
    try {
      await job;
      if (ws !== w || !models[path]) return true;
      e.saved = ver; setState(path, null);
      return true;
    } catch(err) {
      console.error(err);
      if (ws !== w || !models[path]) return false;
      setState(path, { kind: 'failed', err: err });
      if (o.auto) { autoFailed(path, err); return false; }
      return resolveFailure(path, err);
    } finally {
      if (saving[path] === job) delete saving[path];
      hooks.saveState();
    }
  }

  /** <summary>Hộp thoại khắc phục khi lưu lỗi; chạy hành động được chọn. Trả true nếu cuối cùng đã lưu được.</summary> */
  async function resolveFailure(path, err){
    var a = await S.disk.fixDialog(err, { op: 'save', name: W.baseOf(path) });
    if (!models[path]) return false;
    if (a === 'allow') { await ws.permission(true); return saveFile(path); }
    if (a === 'retry') return saveFile(path, { force: err.name === 'NotFoundError' });
    if (a === 'overwrite') return saveFile(path, { force: true });
    if (a === 'compare') a = await compare(path, err.diskText);
    if (a === 'overwrite') return saveFile(path, { force: true });
    if (a === 'reload') { // đọc lại để cập nhật thời điểm sửa đã biết, rồi thay nội dung editor (Ctrl+Z vẫn lấy lại được bản của bạn)
      try { setFromDisk(path, await ws.read(path)); } catch(e) { S.disk.fixDialog(e, { op: 'read', name: W.baseOf(path), actions: [] }); return false; }
      return true;
    }
    if (a === 'saveAs') return saveAs(path);
    return false;
  }

  /** <summary>Lưu nội dung đang sửa vào một tệp khác do người dùng chọn (lối thoát khi tệp gốc không ghi được).</summary> */
  async function saveAs(path){
    var h;
    try { h = await showSaveFilePicker({ id: 'studio-file', startIn: 'documents', suggestedName: W.baseOf(path), types: [{ description: 'Lua script', accept: { 'text/plain': ['.lua', '.txt', '.json'] } }] }); } catch(e) { return false; }
    try { await S.disk.write(h, (ws.bom[path] ? '﻿' : '') + models[path].model.getValue()); }
    catch(e) { S.disk.fixDialog(e, { op: 'save', name: h.name, actions: [] }); return false; }
    S.ui.toast(tr('Saved a copy as “{0}”. “{1}” in the project is still unsaved.', h.name, W.baseOf(path)), 'ok');
    return false;
  }

  /**
   * <summary>So sánh bản đang sửa với bản trên đĩa (Monaco diff, bên trái = trên đĩa). Trả 'overwrite' | 'reload' | null.</summary>
   */
  async function compare(path, diskText){
    var diff = null, orig = null;
    var v = await S.ui.dialog({
      title: tr('Compare “{0}”', W.baseOf(path)), wide: true,
      html: '<p class="dk-cmp-lab"><span>' + esc(tr('On disk (changed outside)')) + '</span><span>' + esc(tr('Your version (unsaved)')) + '</span></p><div class="dk-diff" id="dkDiff"></div>' +
        '<div class="dk-acts"><button class="btn btn-primary" data-x="overwrite"><i class="fa-solid fa-file-pen"></i> ' + esc(tr('Keep mine (overwrite)')) + '</button>' +
        '<button class="btn" data-x="reload"><i class="fa-solid fa-file-import"></i> ' + esc(tr('Use disk version')) + '</button></div>',
      onOpen: function(d){
        d.classList.add('xwide');
        orig = monaco.editor.createModel(diskText || '', models[path].model.getLanguageId());
        diff = monaco.editor.createDiffEditor(d.querySelector('#dkDiff'), { theme: 'studio', automaticLayout: true, readOnly: true, originalEditable: false, renderSideBySide: true, minimap: { enabled: false }, fontSize: S.settings.fontSize() });
        diff.setModel({ original: orig, modified: models[path].model });
      }
    });
    if (diff) { diff.setModel(null); diff.dispose(); }
    if (orig) orig.dispose();
    document.getElementById('dlg').classList.remove('xwide');
    return v === 'overwrite' || v === 'reload' ? v : null;
  }

  /** <summary>Lưu mọi tệp chưa lưu. Dừng ở tệp đầu tiên người dùng không khắc phục được.</summary> */
  async function saveAll(){
    var n = 0, list = dirtyPaths();
    for (var p of list) { if (await saveFile(p)) n++; else break; }
    if (n) S.ui.toast(tn(n, 'Saved {0} file.', 'Saved {0} files.'), 'ok');
    return n === list.length;
  }

  //#region [Auto save] Tắt / sau 1 giây ngừng gõ / khi rời editor hoặc cửa sổ (giống VS Code)
  var autoNotified = {};
  function autoSoon(path){
    clearTimeout(autoTimers[path]);
    autoTimers[path] = setTimeout(function(){ delete autoTimers[path]; if (isDirty(path) && !state[path]) saveFile(path, { auto: true }); }, AUTO_DELAY);
  }
  function autoSaveAll(){ dirtyPaths().forEach(function(p){ if (!state[p]) saveFile(p, { auto: true }); }); } // tệp đang lỗi/xung đột: chờ người dùng xử lý
  /** <summary>Tự lưu lỗi: không mở hộp thoại giữa lúc gõ; báo một lần, chi tiết + cách khắc phục ở thanh trạng thái.</summary> */
  function autoFailed(path, err){
    var key = path + '|' + err.name;
    if (autoNotified[key]) return;
    autoNotified[key] = 1;
    S.ui.toast(tr('Auto save could not save {0}. Click the red save status in the status bar to see how to fix it.', W.baseOf(path)), 'err');
  }
  addEventListener('blur', function(){ if (ws && S.settings.get('autoSave') === 'focus') autoSaveAll(); });
  document.addEventListener('visibilitychange', function(){ if (document.hidden && ws && S.settings.get('autoSave') !== 'off') autoSaveAll(); });
  S.settings.on(function(k, v){ if (k === 'autoSave' && v !== 'off' && ws && !S.prefs.drafting()) autoSaveAll(); });
  // Trong hộp cài đặt, Auto save chỉ có hiệu lực khi bấm Save
  S.prefs.onCommit(function(keys){ if (keys.indexOf('autoSave') >= 0 && S.settings.get('autoSave') !== 'off' && ws) autoSaveAll(); });
  //#endregion

  /**
   * <summary>Áp thay đổi trên đĩa (S.shell sau ws.rescan()): tệp không có sửa chưa lưu thì nạp bản mới;
   * có sửa chưa lưu thì giữ, lần lưu sau sẽ hỏi Compare / Overwrite; tệp bị xóa thì đánh dấu trên tab.</summary>
   * <returns>{ reloaded: [path], kept: [path], gone: [path] }</returns>
   */
  function diskChanged(r){
    var out = { reloaded: [], kept: [], gone: [] };
    r.changed.concat(r.added).forEach(function(p){
      if (!models[p]) return;
      if (isDirty(p)) { out.kept.push(p); setState(p, { kind: 'changed' }); return; }
      setFromDisk(p, ws.files[p]); out.reloaded.push(p);
    });
    r.removed.forEach(function(p){
      if (!models[p]) return;
      if (!openIn(p).length && !isDirty(p)) { dropModel(p); return; }
      setState(p, { kind: 'gone' }); out.gone.push(p);
    });
    // Tệp được tạo lại ở ngoài: bỏ dấu "đã xóa"
    r.added.forEach(function(p){ if (state[p] && state[p].kind === 'gone') setState(p, null); });
    return out;
  }

  /** <summary>Tình trạng lưu cho thanh trạng thái: { dirty, saving, failed: [path], gone: [path] }.</summary> */
  function saveState(){
    var failed = [], gone = [];
    Object.keys(state).forEach(function(p){ (state[p].kind === 'gone' ? gone : failed).push(p); }); // failed gồm cả 'changed'
    return { dirty: dirtyPaths().length, saving: Object.keys(saving).length, failed: failed, gone: gone };
  }

  /** <summary>Mở lại hộp thoại khắc phục của tệp lưu lỗi đầu tiên (bấm "Save failed" ở thanh trạng thái).</summary> */
  function fixFirst(){
    var p = Object.keys(state).filter(function(x){ return state[x].kind !== 'gone'; })[0];
    if (!p) return;
    openFile(p);
    resolveFailure(p, state[p].err || S.disk.conflict(p, ws.files[p]));
  }
  //#endregion

  //#region [Persist] Lưu bố cục + tab + vị trí con trỏ/cuộn theo dự án
  var saveTimer = null;
  /** <summary>View state của tab trong nhóm: tab đang hiện lấy trực tiếp từ editor, tab khác lấy bản đã nhớ.</summary> */
  function viewOf(g, p){
    if (g.active === p && g.editor && g.editor.getModel()) { try { return g.editor.saveViewState(); } catch(e){} }
    return g.views[p] || undefined;
  }
  /** <summary>Ghi bố cục (hẹn 300 ms). Chỉ siêu dữ liệu: đường dẫn, con trỏ, cuộn, chỗ gập; không có nội dung tệp.</summary> */
  function save(){
    if (!layoutKey) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 300);
  }
  function flush(){
    clearTimeout(saveTimer);
    if (!layoutKey || !root) return;
    function ser(n){
      if (!n.g) return { dir: n.dir, sizes: n.sizes, kids: n.kids.map(ser) };
      return { tabs: n.g.tabs.map(function(t){ return { p: t.p, pin: t.pin || undefined, v: viewOf(n.g, t.p) }; }), active: n.g.active, preview: n.g.preview, cur: n.g === cur || undefined };
    }
    S.prefs.set(layoutKey, ser(root));
  }
  // Đóng tab/tải lại trang: ghi ngay phần đang chờ để không mất vị trí cuộn cuối cùng
  addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', function(){ if (document.hidden) flush(); });

  /** <summary>Dựng lại bố cục đã lưu; bỏ tab của tệp không còn tồn tại.</summary> */
  function restore(data){
    var want = [];
    function de(n){
      if (n.kids) {
        var kids = n.kids.map(de).filter(Boolean);
        if (!kids.length) return null;
        if (kids.length === 1) return kids[0];
        var s = n.sizes || [], sz = n.kids.map(function(k, i){ return s[i] || 1; }), tot = 0;
        return { dir: n.dir === 'col' ? 'col' : 'row', kids: kids, sizes: kids.map(function(k, i){ return sz[i]; }).map(function(x){ tot += x; return x; }).map(function(x){ return x / tot; }) };
      }
      var tabs = (n.tabs || []).filter(function(t){ return t && typeof t.p === 'string' && openable(t.p); });
      if (!tabs.length) return null;
      var g = makeGroup();
      g.tabs = tabs.map(function(t){ return { p: t.p, pin: !!t.pin }; });
      tabs.forEach(function(t){ if (t.v && typeof t.v === 'object') g.views[t.p] = t.v; }); // con trỏ, cuộn, chỗ gập lần trước
      g.preview = tabs.some(function(t){ return t.p === n.preview; }) ? n.preview : null;
      want.push([g, idx(g, n.active) >= 0 ? n.active : g.tabs[0].p, n.cur]);
      return { g: g };
    }
    root = data && de(data);
    if (!root) return false;
    layout();
    want.forEach(function(w){ renderTabs(w[0]); });
    var focus = (want.filter(function(w){ return w[2]; })[0] || want[0])[0];
    cur = focus;
    loadMonaco().then(function(){
      want.forEach(function(w){ show(w[0], w[1], null, false); });
      focusGroup(focus, true);
      hooks.active(fileOf(focus));
    }).catch(function(){});
    return true;
  }
  //#endregion

  //#region [Public]
  /** <summary>Gắn dự án (hoặc null). Gọi sau khi đã đóng hết tab (reset).</summary> */
  function attach(w, id){
    ws = w; layoutKey = null;
    groups.forEach(disposeEditor);
    groups = []; closed = []; maxed = null; cur = null;
    var ok = w && id && S.settings.get('restoreSession') && restore(S.prefs.get('layout.' + id, null));
    if (!ok) { cur = makeGroup(); root = { g: cur }; layout(); }
    focusGroup(cur, true);
    layoutKey = w && id ? 'layout.' + id : null;
  }

  /** <summary>Hỏi lưu tệp chưa lưu rồi đóng hết. Trả true nếu được phép rời dự án.</summary> */
  async function leave(){
    var dirty = dirtyPaths();
    if (dirty.length) {
      var v = await S.ui.dialog({
        title: 'Save changes before closing?',
        html: '<p>' + esc(tn(dirty.length, '{0} file has unsaved changes:', '{0} files have unsaved changes:')) + '</p><ul>' + dirty.map(function(p){ return '<li><b>' + esc(p) + '</b></li>'; }).join('') + '</ul>',
        ok: 'Save all', extra: { x: 'discard', label: 'Don\'t save' }
      });
      if (!v) return false;
      if (v !== 'discard') for (var p of dirty) if (!await saveFile(p)) return false;
    }
    flush(); layoutKey = null;
    Object.keys(autoTimers).forEach(function(p){ clearTimeout(autoTimers[p]); });
    autoTimers = {}; state = {}; autoNotified = {};
    Object.keys(models).forEach(function(p){ models[p].model.dispose(); });
    models = {};
    groups.forEach(function(g){ if (g.editor) g.editor.setModel(null); unmountView(g); });
    Object.keys(VIEWS).forEach(function(p){ var v = VIEWS[p]; if (v.keep && v.el) { v.el.remove(); v.el = null; if (v.onClose) v.onClose(); } });
    return true;
  }

  /**
   * <summary>Đổi tên/di chuyển tệp: tạo model mới cho đường dẫn mới, chép nội dung chưa lưu, giữ tab và vị trí.</summary>
   * <param name="moved">{ đường dẫn cũ: đường dẫn mới }</param>
   */
  function renamed(moved){
    Object.keys(moved).forEach(function(o){
      var n = moved[o], old = models[o];
      if (!old) return;
      var text = old.model.getValue(), dirty = isDirty(o), views = {};
      groups.forEach(function(g){ if (g.active === o && g.editor) views[g.id] = g.editor.saveViewState(); });
      delete models[o];
      var e = modelOf(n);
      if (dirty) e.model.setValue(text);
      groups.forEach(function(g){
        var i = idx(g, o);
        if (i < 0) return;
        g.tabs[i].p = n;
        if (g.preview === o) g.preview = n;
        g.mru = g.mru.map(function(x){ return x === o ? n : x; });
        g.views[n] = views[g.id] || g.views[o]; delete g.views[o];
        if (g.active === o) { g.active = n; g.editor.setModel(e.model); if (g.views[n]) g.editor.restoreViewState(g.views[n]); }
        renderTabs(g);
      });
      old.model.dispose();
    });
    if (cur) hooks.active(fileOf(cur));
    save();
  }

  /** <summary>Chạy một lệnh Monaco trên editor đang dùng.</summary> */
  function trigger(id){ if (cur && cur.editor && fileOf(cur)) { cur.editor.focus(); cur.editor.trigger('menu', id, null); } }

  /** <summary>Nhảy giữa các tab của nhóm (d = 1 | -1).</summary> */
  function cycleTab(d){
    var g = cur; if (!g || g.tabs.length < 2) return;
    var i = idx(g, g.active);
    openFile(g.tabs[(i + d + g.tabs.length) % g.tabs.length].p, { group: g });
  }

  /** <summary>Đến nhóm thứ n (1 = đầu tiên trên màn hình); nhóm chưa có thì chia sang phải.</summary> */
  function focusNth(n){
    var list = ordered();
    if (list[n - 1]) { focusGroup(list[n - 1]); return; }
    if (n === list.length + 1 && cur && fileOf(cur)) splitActive(list[list.length - 1], 'right');
  }

  // Đổi ngôn ngữ giao diện: chữ trên khung nhóm và tiêu đề tab
  S.i18n.on(function(){ groups.forEach(function(g){ groupLabels(g); renderTabs(g); }); });

  S.editors = {
    hooks: hooks, dragFile: null, load: loadMonaco, attach: attach, leave: leave, open: openFile,
    anyDirty: function(){ return dirtyPaths().length > 0; }, openPaths: openPaths,
    textOf: function(p){ return models[p] ? models[p].model.getValue() : null; },
    /** <summary>Model Monaco của tệp (tạo nếu chưa có), dùng cho definition/references sang tệp khác.</summary> */
    modelFor: function(p){ return modelOf(p).model; },
    save: saveFile, saveAll: saveAll, saveState: saveState, fixFirst: fixFirst, diskChanged: diskChanged, renamed: renamed, closePath: closePath, reopen: reopen, trigger: trigger,
    /** <summary>Tệp đang hiện ở nhóm đang chọn (null nếu không có, hoặc nhóm đang hiện một công cụ).</summary> */
    active: function(){ return fileOf(cur); },
    /** <summary>Editor Monaco của nhóm đang chọn (null nếu chưa có hoặc đang hiện một công cụ).</summary> */
    editor: function(){ return fileOf(cur) ? cur.editor : null; },
    closeActive: function(){ if (cur && cur.active) closeTab(cur, cur.active); },
    split: function(side){ if (cur) splitActive(cur, side || 'right'); },
    closeGroup: function(){ if (cur) closeGroup(cur); },
    moveActive: function(d){ if (cur) toNeighbor(cur, cur.active, d); },
    focusNth: focusNth, cycleTab: cycleTab, flip: function(){ flip(); }, even: function(){ evenSizes(); },
    groupCount: function(){ return groups.length; },
    groups: function(){ return groups.slice(); },
    workspace: function(){ return ws; },
    /** <summary>Đường dẫn tệp của một model Monaco (null nếu không thuộc dự án).</summary> */
    pathOf: function(model){ for (var p in models) if (models[p].model === model) return p; return null; },
    isDirty: isDirty, markDirty: markDirty,
    toggleMax: function(){ if (cur && groups.length > 1) toggleMax(cur); },
    /**
     * <summary>Đăng ký một công cụ mở được thành tab (đường dẫn 'view:&lt;id&gt;').</summary>
     * <param name="o">{ title(): tên trên tab (đã dịch), icon: lớp Font Awesome, create(): phần tử gốc (tạo một lần), onShow(): gọi mỗi khi hiện }</param>
     */
    registerView: function(path, o){ VIEWS[path] = o; },
    /** <summary>Bỏ đăng ký tab công cụ (gỡ công cụ). Gọi sau khi đã đóng tab của nó.</summary> */
    unregisterView: function(path){ var v = VIEWS[path]; if (v && v.el) { v.el.remove(); v.el = null; } delete VIEWS[path]; },
    /** <summary>Mở tệp trong một nhóm mới bên phải nhóm đang chọn (nhóm hiện tại giữ nguyên).</summary> */
    openBeside: function(path){ return openFile(path, { group: split(cur || groups[0], 'right') }); },
    isView: isView
  };
  //#endregion
})(window.Studio = window.Studio || {});
