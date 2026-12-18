/**
 * <summary>
 * [Scopes] Phạm vi code của Mini World. Engine chạy mỗi nơi trong một môi trường riêng, code giữa các nơi không thấy nhau:
 * - "Công cụ sáng tạo" (thư mục creative/): một phạm vi chung cho mọi nhóm, mọi script (_GScriptFenv_).
 * - "Chỉnh sửa UI" (thư mục ui/&lt;Tên UI&gt;/): mỗi UI một phạm vi riêng (_UScriptFenv_), UI này không thấy UI khác.
 * - Tệp nằm ngoài hai thư mục trên (dự án cũ): chung một phạm vi "Other files".
 * Cấu trúc thư mục: creative/&lt;Nhóm&gt;/&lt;script&gt;.lua và ui/&lt;Tên UI&gt;/&lt;Nhóm&gt;/&lt;script&gt;.lua.
 * Script hoặc nhóm bị tắt (checkbox trong Explorer) không chạy trong game nên cũng không tính vào phạm vi.
 * Gắn vào Monaco: go to definition, find references cho Lua, chỉ trong cùng phạm vi (chính xác từ SymbolService.js, dò theo chữ khi không suy ra được).
 * Gợi ý code, signature help, hover nằm ở IntellisenseService.js.
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';
  var CREATIVE = 'creative', UI = 'ui';
  // Tên hiển thị của các phạm vi: đọc lúc dùng nên luôn theo ngôn ngữ giao diện (tiếng Việt theo tên trong game)
  var LABEL_EN = { creative: 'Creative Tools', ui: 'UI Editor', other: 'Other files' }, LABEL = {};
  Object.keys(LABEL_EN).forEach(function(k){ Object.defineProperty(LABEL, k, { enumerable: true, get: function(){ return S.i18n.t(LABEL_EN[k]); } }); });
  var ws = null;

  //#region [Scope]
  /**
   * <summary>Phạm vi của một đường dẫn.</summary>
   * <returns>{ id, kind: 'creative'|'ui'|'other'|'loose', ui?: tên UI, label }</returns>
   */
  function scopeOf(path){
    var parts = path.split('/');
    if (parts[0] === CREATIVE && parts.length > 1) return { id: 'creative', kind: 'creative', label: LABEL.creative };
    if (parts[0] === UI) {
      // Tệp nằm thẳng trong ui/ không thuộc UI nào: tự đứng riêng
      if (parts.length < 3) return { id: 'loose:' + path, kind: 'loose', label: S.i18n.t('{0} (no UI)', LABEL.ui) };
      return { id: 'ui:' + parts[1], kind: 'ui', ui: parts[1], label: LABEL.ui + ' › ' + parts[1] };
    }
    return { id: 'other', kind: 'other', label: LABEL.other };
  }

  /** <summary>Các tệp .lua đang bật cùng phạm vi với path (không gồm chính nó).</summary> */
  function peers(path){
    if (!ws || ws.single) return [];
    var id = scopeOf(path).id;
    return Object.keys(ws.files).filter(function(p){
      return p !== path && /\.lua$/i.test(p) && scopeOf(p).id === id && ws.enabled(p);
    });
  }

  function textOf(p){ var t = S.editors.textOf(p); return t == null ? ws.files[p] || '' : t; }
  //#endregion

  //#region [Lexer] Che chú thích và chuỗi bằng dấu cách (giữ nguyên vị trí, xuống dòng)
  /** <summary>Trả chuỗi cùng độ dài, chú thích và nội dung chuỗi thay bằng dấu cách.</summary> */
  function clean(src){
    var out = src.split(''), n = src.length, i = 0;
    function blank(a, b){ for (var k = a; k < b && k < n; k++) if (out[k] !== '\n') out[k] = ' '; }
    /** <summary>Độ dài dấu mở chuỗi dài [[ hoặc [==[ tại vị trí j, 0 nếu không phải.</summary> */
    function longOpen(j){
      if (src[j] !== '[') return 0;
      var k = j + 1; while (src[k] === '=') k++;
      return src[k] === '[' ? k - j + 1 : 0;
    }
    function longEnd(j, eq){ var close = ']' + '='.repeat(eq) + ']', e = src.indexOf(close, j); return e < 0 ? n : e + close.length; }
    while (i < n) {
      var c = src[i];
      if (c === '-' && src[i + 1] === '-') {
        var lo = longOpen(i + 2), e;
        if (lo) e = longEnd(i + 2 + lo, lo - 2);
        else { e = src.indexOf('\n', i); if (e < 0) e = n; }
        blank(i, e); i = e;
      } else if (c === '"' || c === "'") {
        var j = i + 1;
        while (j < n && src[j] !== c && src[j] !== '\n') j += src[j] === '\\' ? 2 : 1;
        blank(i + 1, j); i = j + 1;
      } else if (c === '[' && longOpen(i)) {
        var l = longOpen(i), end = longEnd(i + l, l - 2);
        blank(i + l, end - l); i = end;
      } else i++;
    }
    return out.join('');
  }
  //#endregion

  //#region [Symbols] Quét định nghĩa trong một tệp
  var cache = {}; // path → { text, data }
  var ID = '[A-Za-z_]\\w*';

  /**
   * <summary>Quét một tệp Lua.</summary>
   * <returns>{ clean, lines: vị trí đầu dòng, locals: {tên: [vị trí]}, globals: [{ name, kind, at }] (thấy được từ tệp khác),
   *   defs: mọi định nghĩa trong tệp kể cả của bảng cục bộ (local Cloud = {}; function Cloud:add()) }</returns>
   */
  function scan(path){
    var text = textOf(path), c = cache[path];
    if (c && c.text === text) return c.data;
    var cl = clean(text), lines = [0], locals = Object.create(null), globals = [], defs = [], m, seen = Object.create(null);
    for (var i = 0; i < cl.length; i++) if (cl[i] === '\n') lines.push(i + 1);

    // Độ sâu ngoặc nhọn: tên đứng trước '=' bên trong { } là trường của bảng, không phải biến
    var depth = new Int16Array(cl.length + 1), d = 0;
    for (i = 0; i < cl.length; i++) { if (cl[i] === '{') d++; depth[i] = d; if (cl[i] === '}') d = Math.max(0, d - 1); }

    function addLocal(name, at){ (locals[name] = locals[name] || []).push(at); }
    function addGlobal(name, kind, at){
      var base = name.split(/[.:]/)[0];
      if (!defs.some(function(x){ return x.name === name; })) defs.push({ name: name, kind: kind, at: at });
      if (locals[base] || seen[name]) return;
      seen[name] = 1; globals.push({ name: name, kind: kind, at: at });
    }

    var reLocalFn = new RegExp('\\blocal\\s+function\\s+(' + ID + ')', 'g');
    while ((m = reLocalFn.exec(cl))) addLocal(m[1], m.index + m[0].length - m[1].length);
    var reLocal = new RegExp('\\blocal\\s+(?!function\\b)(' + ID + '(?:\\s*,\\s*' + ID + ')*)', 'g');
    while ((m = reLocal.exec(cl))) {
      var at0 = m.index + m[0].length - m[1].length;
      m[1].split(',').forEach(function(part){ var nm = part.trim(); addLocal(nm, at0 + m[1].indexOf(nm)); });
    }
    // Tham số hàm và biến của vòng for cũng là biến cục bộ
    var reParams = new RegExp('\\bfunction\\b[^(]*\\(([^)]*)\\)', 'g');
    while ((m = reParams.exec(cl))) {
      var pa = m.index + m[0].length - 1 - m[1].length;
      m[1].split(',').forEach(function(part){ var nm = part.trim(); if (/^[A-Za-z_]\w*$/.test(nm)) addLocal(nm, pa + m[1].indexOf(nm)); });
    }
    var reFor = new RegExp('\\bfor\\s+(' + ID + '(?:\\s*,\\s*' + ID + ')*)', 'g');
    while ((m = reFor.exec(cl))) {
      var fa = m.index + m[0].length - m[1].length;
      m[1].split(',').forEach(function(part){ var nm = part.trim(); addLocal(nm, fa + m[1].indexOf(nm)); });
    }

    var reFn = new RegExp('(^|[^\\w.:])(local\\s+)?function\\s+(' + ID + '(?:[.:]' + ID + ')*)\\s*\\(', 'g');
    while ((m = reFn.exec(cl))) if (!m[2]) addGlobal(m[3], 'function', m.index + m[0].indexOf(m[3], m[1].length + 8));

    var reSet = new RegExp('(^|[;\\s)\\]}])(' + ID + '(?:\\.' + ID + ')*)\\s*=(?!=)', 'gm');
    while ((m = reSet.exec(cl))) {
      var at = m.index + m[1].length, name = m[2];
      if (depth[at] > 0 && name.indexOf('.') < 0) continue; // trường trong { }
      var before = cl.slice(Math.max(0, at - 12), at);
      if (/\b(local|for)\s+$/.test(before)) continue;
      var after = cl.slice(m.index + m[0].length).match(/^\s*(\{|function\b)?/);
      addGlobal(name, after && after[1] === 'function' ? 'function' : 'variable', at);
      if (after && after[1] === '{') tableFields(name, m.index + m[0].length + after[0].length - 1);
    }

    /** <summary>Trường cấp 1 của bảng gán cho biến toàn cục: Config = { welcome = ... } → Config.welcome.</summary> */
    function tableFields(base, open){
      var lvl = 0;
      for (var k = open; k < cl.length; k++) {
        if (cl[k] === '{') lvl++;
        else if (cl[k] === '}') { if (--lvl === 0) return; }
        else if (lvl === 1 && /[A-Za-z_]/.test(cl[k]) && !/[\w.]/.test(cl[k - 1] || '')) {
          var fm = /^([A-Za-z_]\w*)\s*=(?!=)\s*(function\b)?/.exec(cl.slice(k, k + 200));
          if (fm) addGlobal(base + '.' + fm[1], fm[2] ? 'function' : 'field', k);
          while (/\w/.test(cl[k + 1] || '')) k++;
        }
      }
    }

    var data = { clean: cl, lines: lines, locals: locals, globals: globals, defs: defs };
    cache[path] = { text: text, data: data };
    return data;
  }

  function lineOf(lines, at){ var lo = 0, hi = lines.length - 1; while (lo < hi) { var mid = (lo + hi + 1) >> 1; if (lines[mid] <= at) lo = mid; else hi = mid - 1; } return lo; }
  /** <summary>Vị trí (offset) → { lineNumber, column } của Monaco.</summary> */
  function posOf(data, at){ var l = lineOf(data.lines, at); return { lineNumber: l + 1, column: at - data.lines[l] + 1 }; }
  //#endregion

  //#region [Monaco] Gợi ý, definition, references trong cùng phạm vi
  function pathOf(model){ var p = decodeURIComponent(model.uri.path.slice(1)); return ws && p in ws.files ? p : null; }

  /** <summary>Biểu thức có dấu chấm tại con trỏ, vd Config.welcome (từ đầu biểu thức đến hết từ đang đứng).</summary> */
  function dottedAt(model, pos){
    var w = model.getWordAtPosition(pos);
    if (!w) return null;
    var line = model.getLineContent(pos.lineNumber), head = line.slice(0, w.startColumn - 1);
    var pre = /((?:[A-Za-z_]\w*\s*[.:]\s*)*)$/.exec(head)[1].replace(/\s+/g, '');
    return { full: pre + w.word, word: w.word, dotted: !!pre, range: new monaco.Range(pos.lineNumber, w.startColumn, pos.lineNumber, w.endColumn) };
  }

  /** <summary>Mọi định nghĩa toàn cục trong phạm vi: tệp hiện tại + các tệp cùng phạm vi đang bật.</summary> */
  function scopeGlobals(path){
    var out = [];
    [path].concat(peers(path)).forEach(function(p){ scan(p).globals.forEach(function(g){ out.push({ name: g.name, kind: g.kind, at: g.at, path: p }); }); });
    return out;
  }

  function location(p, at, len){
    var data = scan(p), s = posOf(data, at), model = S.editors.modelFor(p);
    return { uri: model.uri, range: new monaco.Range(s.lineNumber, s.column, s.lineNumber, s.column + len) };
  }

  var installed = false;
  /** <summary>Đăng ký provider cho Lua (một lần, sau khi Monaco đã nạp).</summary> */
  function install(){
    if (installed) return;
    installed = true;
    // Gợi ý, signature help, hover: IntellisenseService.js (phân tích phạm vi từ vựng + kiểu)
    if (S.intellisense) S.intellisense.install();
    // Tham chiếu chính xác (tô sáng, đổi tên, CodeLens): SymbolService.js; lỗi và cảnh báo: DiagnosticService.js
    if (S.symbols) S.symbols.install();
    if (S.diagnostics) S.diagnostics.install();
    if (S.folding) S.folding.install(); // thu gọn: --#region, khối ---, thân hàm/if/for (FoldingService.js)
    if (S.mwEvents) S.mwEvents.install(); // API sự kiện Mini World (dữ liệu mã hóa, MwEventService.js)
    if (S.mwIds) S.mwIds.install(); // ID khối, vật phẩm, sinh vật (InsertIdView.js)

    monaco.languages.registerDefinitionProvider('lua', {
      provideDefinition: function(model, pos){
        var path = pathOf(model), d = path && dottedAt(model, pos);
        if (!d) return null;
        // Phân tích chính xác (biến cục bộ, toàn cục, trường theo kiểu): SymbolService.js; không ra thì dò theo chữ như cũ
        var defs = S.symbols && S.symbols.definitions(path, model.getOffsetAt(pos));
        if (defs && defs.length) return defs.map(function(x){ return S.symbols.location(x.path, x.at, x.len); });
        // Biến cục bộ: theo đúng phạm vi từ vựng (parser của LuaParserService.js)
        var loc = !d.dotted && S.intellisense && S.intellisense.localAt(path, model.getOffsetAt({ lineNumber: pos.lineNumber, column: d.range.startColumn }));
        if (loc) return loc.decl == null ? null : location(path, loc.decl, d.word.length);
        var data = scan(path), base = d.full.split(/[.:]/)[0];
        if (!d.dotted && data.locals[d.word]) {
          var off = model.getOffsetAt(pos), list = data.locals[d.word].filter(function(a){ return a <= off; });
          var at = list.length ? list[list.length - 1] : data.locals[d.word][0];
          return location(path, at, d.word.length);
        }
        var want = d.full.replace(/:/g, '.');
        function same(g){ return g.name.replace(/:/g, '.') === want; }
        var hits = data.defs.filter(same).map(function(g){ return { name: g.name, at: g.at, path: path }; });
        if (!hits.length && !data.locals[base]) hits = scopeGlobals(path).filter(same);
        return hits.map(function(g){
          var nm = g.name.split(/[.:]/).pop(), t = scan(g.path).clean, k = t.indexOf(nm, g.at);
          return location(g.path, k >= 0 && k - g.at < 200 ? k : g.at, nm.length);
        });
      }
    });

    monaco.languages.registerReferenceProvider('lua', {
      provideReferences: function(model, pos){
        var path = pathOf(model), d = path && dottedAt(model, pos);
        if (!d) return [];
        var refs = S.symbols && S.symbols.references(path, model.getOffsetAt(pos));
        if (refs && refs.locs.length) return refs.locs.map(function(x){ return S.symbols.location(x.path, x.at, x.len); });
        var loc = !d.dotted && S.intellisense && S.intellisense.localAt(path, model.getOffsetAt({ lineNumber: pos.lineNumber, column: d.range.startColumn }));
        if (loc) return loc.refs.map(function(at){ return location(path, at, d.word.length); });
        var data = scan(path), base = d.full.split(/[.:]/)[0], files = [path];
        if (!data.locals[base]) files = files.concat(peers(path)); // biến cục bộ: chỉ tìm trong tệp này
        var parts = d.full.split(/[.:]/).map(function(x){ return x.replace(/[$^\\]/g, '\\$&'); });
        var re = new RegExp('(^|[^\\w.:])' + parts.join('\\s*[.:]\\s*') + '(?!\\w)', 'g'), out = [];
        files.forEach(function(p){
          var cl = scan(p).clean, m;
          // Tệp khác khai báo local cùng tên thì đó là biến khác: bỏ qua
          if (p !== path && scan(p).locals[base]) return;
          while ((m = re.exec(cl))) {
            var start = m.index + m[1].length, txt = m[0].slice(m[1].length);
            out.push(location(p, start + txt.length - d.word.length, d.word.length));
          }
        });
        return out;
      }
    });

    // Go to definition sang tệp khác: mở tệp đó trong nhóm editor hiện tại
    monaco.editor.registerEditorOpener({
      openCodeEditor: function(src, resource, sel){
        var p = decodeURIComponent(resource.path.slice(1));
        if (!ws || !(p in ws.files)) return false;
        S.editors.open(p, { line: sel ? sel.startLineNumber || sel.lineNumber : null, col: sel ? sel.startColumn || sel.column : null });
        return true;
      }
    });
  }
  //#endregion

  S.scopes = {
    LABEL: LABEL, scopeOf: scopeOf, peers: peers, scan: scan, install: install, textOf: textOf, pathOfModel: pathOf,
    /** <summary>Gắn workspace đang mở (null khi đóng dự án).</summary> */
    attach: function(w){ ws = w; cache = {}; if (S.intellisense) S.intellisense.reset(); if (S.diagnostics) S.diagnostics.reset(); },
    /** <summary>Workspace đang mở (null nếu chưa mở dự án).</summary> */
    workspace: function(){ return ws; }
  };
})(window.Studio = window.Studio || {});
