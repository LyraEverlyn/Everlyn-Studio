/**
 * <summary>
 * [Symbols] Hệ thống tham chiếu cho biến và hàm Lua, luôn trong đúng phạm vi Mini World (Creative Tools / từng UI, bỏ script đang tắt):
 * - Tìm ký hiệu tại con trỏ: biến cục bộ (chính xác theo phạm vi từ vựng), tên toàn cục, trường của bảng (a.b, a:b(), { b = ... }).
 * - Mọi chỗ dùng của ký hiệu (references), phân biệt chỗ ghi (gán) và chỗ đọc.
 *   Trường được so theo kiểu suy luận (Shop.buy và shop:buy() của cùng bảng Shop là một), không đoán theo chữ.
 * - Gắn vào Monaco: go to definition, find/peek references, tô sáng chỗ dùng, đổi tên (F2) trên mọi tệp cùng phạm vi,
 *   CodeLens "N references" phía trên hàm và biến cấp tệp (bấm để xem nhanh danh sách).
 * Phân tích tệp lấy từ S.intellisense (parser _lua-parse.js + kiểu _lua-types.js); chữ hiển thị theo ngôn ngữ tài liệu (English / Tiếng Việt).
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';
  var P = S.luaParse, IS = S.intellisense;

  //#region [Helpers]
  function lang(){ return S.settings.get('docsLang') === 'vi' ? 'vi' : 'en'; }
  function isOp(t, v){ return t && (t.t === 'op' || t.t === 'kw') && t.v === v; }

  /** <summary>Các tệp cùng phạm vi với path (gồm chính nó, kể cả khi nó đang tắt).</summary> */
  function scopeFiles(path){ return [path].concat(S.scopes.peers(path)); }

  /** <summary>Bản đồ vị trí → chỗ dùng trường của một tệp (tạo một lần cho mỗi lần phân tích).</summary> */
  function fieldAt(an){
    if (an._fieldAt) return an._fieldAt;
    var m = an._fieldAt = Object.create(null);
    an.fieldRefs.forEach(function(r){ m[r.at] = r; });
    return m;
  }

  /** <summary>Vị trí các lần gán toàn cục của một tên trong tệp.</summary> */
  function globalWrites(an, name){
    var w = Object.create(null);
    (an.globals[name] || []).forEach(function(d){ w[d.at] = 1; });
    return w;
  }
  //#endregion

  //#region [Resolve] Ký hiệu tại một vị trí
  /**
   * <summary>Ký hiệu tại offset (đứng trong hoặc ngay sau tên).</summary>
   * <returns>{ kind: 'local'|'global'|'field', name, at, len, sym?, ref? } hoặc null (từ khóa, chuỗi, số...)</returns>
   */
  function symbolAt(path, off){
    var an = IS.analysis(path), toks = an.tokens, k = P.tokenIndex(an, off);
    if (!toks[k] || toks[k].s > off) k--;
    var t = toks[k];
    if (!t || t.t !== 'name' || off < t.s || off > t.e) return null;
    var base = { name: t.v, at: t.s, len: t.e - t.s, path: path };
    var fr = fieldAt(an)[t.s];
    if (fr && (fr.table || isOp(toks[k - 1], '.') || isOp(toks[k - 1], ':'))) return Object.assign(base, { kind: 'field', ref: fr });
    if (isOp(toks[k - 1], '.') || isOp(toks[k - 1], ':')) return null;
    var s = an.refAt[t.s];
    if (s && s.name === t.v) return Object.assign(base, { kind: 'local', sym: s });
    return Object.assign(base, { kind: 'global' });
  }

  /** <summary>Trường (đối tượng field của _lua-types) mà một chỗ dùng trỏ tới; null nếu không suy ra được kiểu.</summary> */
  function fieldOf(env, r){
    try {
      if (r.table) { var t = env.ev(r.table); return t.k === 'table' && Object.prototype.hasOwnProperty.call(t.fields, r.key) ? t.fields[r.key] : null; }
      return env.member(env.ev(r.obj), r.key, !!r.method).field;
    } catch (e) { return null; }
  }
  //#endregion

  //#region [References]
  /**
   * <summary>Mọi chỗ dùng của ký hiệu tại offset.</summary>
   * <param name="onlyHere">true: chỉ tìm trong tệp path (dùng cho tô sáng, nhanh hơn).</param>
   * <returns>{ sym: kết quả symbolAt, locs: [{ path, at, len, write, decl }], field?, builtin? } hoặc null</returns>
   */
  function references(path, off, onlyHere){
    var sy = symbolAt(path, off);
    if (!sy) return null;
    var locs = [], len = sy.name.length;
    if (sy.kind === 'local') {
      var s = sy.sym, sets = Object.create(null);
      (s.sets || []).forEach(function(a){ sets[a] = 1; });
      if (!s.implicit) locs.push({ path: path, at: s.at, len: len, write: true, decl: true });
      s.refs.forEach(function(a){ locs.push({ path: path, at: a, len: len, write: !!sets[a] }); });
      return { sym: sy, locs: locs };
    }
    var files = onlyHere ? [path] : scopeFiles(path);
    if (sy.kind === 'global') {
      files.forEach(function(p){
        var an = IS.analysis(p), w = globalWrites(an, sy.name);
        an.globalRefs.forEach(function(g){ if (g.name === sy.name) locs.push({ path: p, at: g.at, len: len, write: !!w[g.at] }); });
      });
      var env = IS.envFor(path);
      return { sym: sy, locs: locs, builtin: !env.defs[sy.name] && !!env.ext[sy.name] };
    }
    // Trường: so theo đối tượng field suy ra từ kiểu; không suy ra được thì so theo tên với các chỗ cũng không suy ra được
    var envF = IS.envFor(path), F = fieldOf(envF, sy.ref);
    files.forEach(function(p){
      IS.analysis(p).fieldRefs.forEach(function(r){
        if (r.key !== sy.name) return;
        var G = fieldOf(envF, r);
        if (G === F || (F && G && F.lib && G.lib && F.type === G.type)) locs.push({ path: p, at: r.at, len: len, write: !!(r.write || (r.node && r.node.write)) });
      });
    });
    return { sym: sy, locs: locs, field: F, builtin: !!(F && (F.lib || F.builtin)) };
  }

  /**
   * <summary>Nơi khai báo của ký hiệu tại offset.</summary>
   * <returns>[{ path, at, len }] (rỗng nếu là thư viện chuẩn / không biết) hoặc null nếu không phải tên</returns>
   */
  function definitions(path, off){
    var sy = symbolAt(path, off);
    if (!sy) return null;
    var len = sy.name.length;
    if (sy.kind === 'local') return sy.sym.implicit ? [] : [{ path: path, at: sy.sym.at, len: len }];
    var env = IS.envFor(path);
    if (sy.kind === 'global') return (env.defs[sy.name] || []).map(function(d){ return { path: d.path, at: d.at, len: len }; });
    var F = fieldOf(env, sy.ref);
    if (F && F.path != null && F.at != null) return [{ path: F.path, at: F.at, len: len }];
    return [];
  }
  //#endregion

  //#region [Rename]
  var NAME = /^[A-Za-z_]\w*$/;

  /** <summary>Lỗi khi đổi tên (chuỗi theo ngôn ngữ tài liệu) hoặc null nếu hợp lệ.</summary> */
  function renameError(r, newName){
    var vi = lang() === 'vi';
    if (!NAME.test(newName)) return vi ? '“' + newName + '” không phải tên hợp lệ trong Lua.' : '“' + newName + '” is not a valid Lua name.';
    if (P.KEYWORDS[newName]) return vi ? '“' + newName + '” là từ khóa của Lua.' : '“' + newName + '” is a Lua keyword.';
    if (r.sym.kind === 'local') {
      // Tên mới bị một biến cục bộ khác thấy được ở chỗ dùng nào đó → code đổi nghĩa
      var an = IS.analysis(r.sym.path), clash = null;
      r.locs.forEach(function(l){
        if (clash) return;
        P.visible(an, l.at).forEach(function(v){ if (v.name === newName && v !== r.sym.sym) clash = v; });
      });
      if (clash) return vi ? 'Đã có biến cục bộ “' + newName + '” ở đây; đổi tên sẽ làm code đổi nghĩa.' : 'A local named “' + newName + '” is already visible here; renaming would change what the code means.';
    }
    return null;
  }

  /** <summary>Không đổi tên được: hàm/bảng của thư viện chuẩn hoặc API có sẵn.</summary> */
  function builtinMsg(name){
    return lang() === 'vi' ? '“' + name + '” có sẵn trong Lua / Mini World, không đổi tên được.' : '“' + name + '” is built in (Lua / Mini World) and cannot be renamed.';
  }
  //#endregion

  //#region [CodeLens] Số chỗ dùng phía trên hàm và biến cấp tệp
  /**
   * <summary>Các khai báo của tệp cần CodeLens: hàm (cục bộ, toàn cục, A.b, A:b) và biến/bảng cấp tệp.</summary>
   * <returns>[{ at, count }]</returns>
   */
  function lenses(path){
    var an = IS.analysis(path), out = [], seen = Object.create(null);
    function add(at, count, plain){ if (seen[at]) return; seen[at] = 1; out.push({ at: at, count: count, plain: !!plain }); }

    // Biến cục bộ: hàm ở mọi cấp, biến thường chỉ ở cấp tệp
    an.syms.forEach(function(s){
      if (s.implicit || s.kind === 'param' || s.kind === 'for') return;
      var fn = s.kind === 'localfn' || (s.init && s.init.op === 'func');
      if (!fn && s.scope !== an.root) return;
      add(s.at, s.refs.length, !fn);
    });

    // Toàn cục khai báo trong tệp: đếm chỗ dùng trên cả phạm vi (trừ chính chỗ khai báo)
    var counts = Object.create(null);
    scopeFiles(path).forEach(function(p){ IS.analysis(p).globalRefs.forEach(function(g){ counts[g.name] = (counts[g.name] || 0) + 1; }); });
    Object.keys(an.globals).forEach(function(nm){
      var d = an.globals[nm][0], top = P.scopeAt(an, d.at) === an.root;
      if (d.kind === 'function' || top) add(d.at, (counts[nm] || 1) - 1);
    });

    // Hàm của bảng: function A.b() / function A:b()
    an.fieldRefs.forEach(function(r){
      if (!r.fnDecl) return;
      var r2 = references(path, r.at);
      if (r2) add(r.at, r2.locs.length - 1);
    });
    // Dòng khai báo nhiều biến (local ok, x, y, z = ...): bỏ CodeLens của các biến thường, tránh "1 reference | 1 reference | ..."
    var perLine = Object.create(null);
    out.forEach(function(l){ l.line = lineNo(an, l.at); perLine[l.line] = (perLine[l.line] || 0) + 1; });
    return out.filter(function(l){ return !l.plain || perLine[l.line] < 2; });
  }

  /** <summary>Số dòng (đếm từ 1) của một offset.</summary> */
  function lineNo(an, at){
    var l = an._lensLines;
    if (!l) { l = an._lensLines = [0]; for (var i = an.src.indexOf('\n'); i >= 0; i = an.src.indexOf('\n', i + 1)) l.push(i + 1); }
    var lo = 0, hi = l.length - 1;
    while (lo < hi) { var mid = (lo + hi + 1) >> 1; if (l[mid] <= at) lo = mid; else hi = mid - 1; }
    return lo + 1;
  }

  function lensTitle(n){
    if (lang() === 'vi') return n + ' tham chiếu';
    return n + (n === 1 ? ' reference' : ' references');
  }
  //#endregion

  //#region [Monaco]
  function pathOf(model){ return S.scopes.pathOfModel(model); }

  /** <summary>Vị trí trong tệp → Location của Monaco (tạo model cho tệp chưa mở).</summary> */
  function location(p, at, len){
    var model = S.editors.modelFor(p), s = model.getPositionAt(at), e = model.getPositionAt(at + len);
    return { uri: model.uri, range: new monaco.Range(s.lineNumber, s.column, e.lineNumber, e.column) };
  }

  /** <summary>Editor đang hiện model (ưu tiên nhóm đang dùng).</summary> */
  function editorOf(model){
    var gs = S.editors.groups(), cur = gs.filter(function(g){ return g.editor && g.editor.hasTextFocus && g.editor.hasTextFocus(); })[0];
    if (cur && cur.editor.getModel() === model) return cur.editor;
    for (var i = 0; i < gs.length; i++) if (gs[i].editor && gs[i].editor.getModel() === model) return gs[i].editor;
    return null;
  }

  var installed = false;
  /** <summary>Đăng ký provider với Monaco (một lần, sau khi Monaco đã nạp; gọi từ S.scopes.install).</summary> */
  function install(){
    if (installed) return;
    installed = true;
    function safe(fn, dflt){ return function(){ try { return fn.apply(null, arguments); } catch (e) { console.warn('[symbols]', e); return dflt; } }; }

    // Tô sáng mọi chỗ dùng trong tệp (chỗ ghi đậm hơn chỗ đọc)
    monaco.languages.registerDocumentHighlightProvider('lua', {
      provideDocumentHighlights: safe(function(model, pos){
        var path = pathOf(model);
        if (!path) return [];
        var r = references(path, model.getOffsetAt(pos), true);
        if (!r) return [];
        var K = monaco.languages.DocumentHighlightKind;
        return r.locs.filter(function(l){ return l.path === path; }).map(function(l){
          return { range: location(path, l.at, l.len).range, kind: l.write ? K.Write : K.Read };
        });
      }, [])
    });

    // Đổi tên (F2): mọi tệp cùng phạm vi; tệp chưa mở thành "chưa lưu" (Ctrl+Alt+S lưu hết)
    monaco.languages.registerRenameProvider('lua', {
      resolveRenameLocation: safe(function(model, pos){
        var path = pathOf(model), r = path && references(path, model.getOffsetAt(pos));
        if (!r) return { rejectReason: lang() === 'vi' ? 'Hãy đặt con trỏ vào tên biến hoặc hàm.' : 'Put the cursor on a variable or function name.' };
        if (r.builtin) return { rejectReason: builtinMsg(r.sym.name) };
        return { range: location(path, r.sym.at, r.sym.len).range, text: r.sym.name };
      }, null),
      provideRenameEdits: safe(function(model, pos, newName){
        var path = pathOf(model), r = path && references(path, model.getOffsetAt(pos));
        if (!r) return null;
        if (r.builtin) return { edits: [], rejectReason: builtinMsg(r.sym.name) };
        var err = renameError(r, newName);
        if (err) return { edits: [], rejectReason: err };
        var files = Object.create(null);
        var edits = r.locs.map(function(l){
          files[l.path] = 1;
          return { resource: location(l.path, l.at, l.len).uri, textEdit: { range: location(l.path, l.at, l.len).range, text: newName }, versionId: undefined };
        });
        var others = Object.keys(files).filter(function(p){ return p !== path && S.editors.openPaths().indexOf(p) < 0; });
        if (others.length) setTimeout(function(){
          S.ui.toast((lang() === 'vi' ? 'Đã đổi tên trong ' + (others.length + 1) + ' tệp. Ctrl+Alt+S để lưu tất cả.' : 'Renamed in ' + (others.length + 1) + ' files. Ctrl+Alt+S saves them all.'), 'ok');
        }, 50);
        return { edits: edits };
      }, null)
    });

    // CodeLens: "N references" phía trên khai báo, bấm để xem nhanh (peek) danh sách
    var lensCmd = monaco.editor.registerCommand ? 'everlyn.peekReferences' : null;
    if (lensCmd) monaco.editor.registerCommand(lensCmd, function(_, uri, line, col){
      var model = monaco.editor.getModel(uri), ed = model && editorOf(model);
      if (!ed) return;
      ed.setPosition({ lineNumber: line, column: col });
      ed.focus();
      ed.trigger('codelens', 'editor.action.referenceSearch.trigger', null);
    });
    monaco.languages.registerCodeLensProvider('lua', {
      provideCodeLenses: safe(function(model){
        var path = pathOf(model);
        if (!path || !S.settings.get('codeLens')) return { lenses: [], dispose: function(){} };
        var list = lenses(path).map(function(l, i){
          var p = model.getPositionAt(l.at);
          return {
            range: new monaco.Range(p.lineNumber, 1, p.lineNumber, 1), id: 'refs' + i,
            command: { id: lensCmd || '', title: lensTitle(l.count), arguments: [model.uri, p.lineNumber, p.column + 1] }
          };
        });
        return { lenses: list, dispose: function(){} };
      }, { lenses: [], dispose: function(){} }),
      resolveCodeLens: function(model, lens){ return lens; }
    });
  }
  //#endregion

  S.symbols = {
    symbolAt: symbolAt, references: references, definitions: definitions, lenses: lenses, install: install,
    /** <summary>Location của Monaco cho một vị trí (dùng chung với _scopes.js).</summary> */
    location: location
  };
})(window.Studio = window.Studio || {});
