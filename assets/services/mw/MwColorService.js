/**
 * <summary>
 * Màu riêng cho API Mini World (semantic tokens của Monaco).
 * - mwModule: tên module / bảng API (Player, Chat, Actor, ScriptSupportEvent, JSON...).
 * - mwMethod: hàm của module (Player:getNickname, Chat:sendSystemMsg...) và hàm toàn cục của API (printtag, warn...).
 * - mwConst:  nhóm hằng số, giá trị trong nhóm (PLAYERATTR.MAX_HP) và hằng toàn cục.
 * - mwParam:  trường của CurEventParam (cả param.CurEventParam, data.curparams) và của tham số hàm xử lý sự kiện (e.eventobjid).
 * - mwEvent:  chuỗi tên sự kiện trong registerEvent("Game.AnyPlayer.EnterGame", ...) / registerEvent([=[...]=], ...).
 *             Mặc định tắt (giữ màu chuỗi), bật bằng cài đặt 'mwEventColor'.
 * Chỉ tô tên toàn cục thật sự của API: biến local trùng tên, hoặc tên do script tự khai báo, giữ màu thường.
 * Cùng provider còn tô tên trong code Lua thường (collectLua): biến local, tham số, self, tên hàm khai báo / gọi,
 * toàn cục tự tạo, field, thư viện Lua. Tắt được bằng cài đặt 'nameColors'; màu chỉnh ở Themes › Syntax colors (SyntaxColorsView.js).
 * Màu lấy từ các biến --ed-mw-* của bộ màu code (themes/code/*.css), EditorView.js đưa vào theme Monaco.
 * </summary>
 */
(function(S){
  'use strict';

  // 4 loại đầu: API Mini World. Các loại lua*: tên trong code Lua thường (màu chỉnh ở Themes › Syntax colors, SyntaxColorsView.js)
  var TYPES = ['mwModule', 'mwMethod', 'mwConst', 'mwEvent', 'mwParam', 'luaLocal', 'luaParam', 'luaSelf', 'luaFnDecl', 'luaFnCall', 'luaGlobal', 'luaField', 'luaLib', 'luaLibFn'];
  var IX = {};
  TYPES.forEach(function(t, i){ IX[t] = i; });
  var NAME_FNS = { registerEvent: 1, unregEvent: 1, triggerEvent: 1, dispatchEvent: 1 };
  var SRC = 'Mini World';
  var emitter = null;

  //#region [Classify]
  /** <summary>Loại của một tên toàn cục API (null nếu không phải API hoặc script đã tự khai báo tên này).</summary> */
  function kindOf(env, nm){
    if (!env || env.defs[nm]) return null;
    var e = env.ext[nm];
    if (!e || e.source !== SRC) return null;
    if (e.kind === 'lib') return e.type && e.type.mw === 'enum' ? 'enum' : 'module';
    if (e.kind === 'function' || (e.type && e.type.k === 'function')) return 'func';
    return 'const';
  }

  /** <summary>Danh sách [vị trí, độ dài, loại] cần tô trong tệp.</summary> */
  function collect(path){
    var IS = S.intellisense, an = IS.analysis(path), env = IS.envFor(path), out = [];
    if (S.settings && S.settings.get('mwColors') === false) { collectLua(an, env, out); return out.sort(function(a, b){ return a[0] - b[0]; }); }
    var cls = { module: 'mwModule', enum: 'mwConst', func: 'mwMethod', 'const': 'mwConst' };
    an.globalRefs.forEach(function(g){
      var k = kindOf(env, g.name);
      if (k) out.push([g.at, g.name.length, IX[cls[k]]]);
    });
    an.fieldRefs.forEach(function(f){
      var o = f.obj;
      if (!o || o.op !== 'name' || o.sym || f.fnDecl) return;
      var k = kindOf(env, o.name);
      if (k !== 'module' && k !== 'enum') return;
      var t = env.ext[o.name].type;
      if (!t.fields || !t.fields[f.key]) return;
      out.push([f.at, f.key.length, IX[k === 'enum' ? 'mwConst' : 'mwMethod']]);
    });
    // Trường sự kiện: CurEventParam.X, e.eventobjid (theo kiểu đã suy ra của bảng phía trước)
    an.fieldRefs.forEach(function(f){
      if (!f.obj || f.fnDecl || f.method) return;
      var t = env.ev(f.obj);
      if (!t || t.k !== 'table') return;
      var ev = t.mwCur || t.evHandler !== undefined || (t.mixins || []).some(function(m){ return m.mwCur; });
      if (!ev) return;
      var m = env.member(t, f.key, false);
      if (m.field && !m.field.path) out.push([f.at, f.key.length, IX.mwParam]);
    });
    // Tên sự kiện: mặc định giữ màu chuỗi; chỉ tô riêng khi bật 'mwEventColor'. Tô cả chuỗi, kể cả [[...]] / [=[...]=]
    var ev = S.settings && S.settings.get('mwEventColor') === true && S.mwEvents && S.mwEvents.events();
    if (ev) an.calls.forEach(function(c){
      var fn = c.method || (c.fn && c.fn.op === 'index' ? c.fn.key : c.fn && c.fn.op === 'name' ? c.fn.name : null);
      var a = c.args && c.args[0];
      if (!NAME_FNS[fn] || !a || a.op !== 'str' || !ev[a.v]) return;
      out.push([a.at, (a.e != null ? a.e : a.at + a.v.length + 2) - a.at, IX.mwEvent]);
    });
    collectLua(an, env, out);
    return out.sort(function(a, b){ return a[0] - b[0] || b[1] - a[1]; });
  }

  /**
   * <summary>Tên trong code Lua thường: biến local, tham số, self, tên hàm (khai báo / gọi), toàn cục tự tạo, field, thư viện Lua.
   * Chỗ nào API Mini World đã tô thì bỏ qua.</summary>
   */
  function collectLua(an, env, out){
    if (S.settings && S.settings.get('nameColors') === false) return;
    var taken = {}, called = {}, fnDecl = {};
    out.forEach(function(x){ taken[x[0]] = 1; });
    function add(at, len, t){ if (at == null || taken[at]) return; taken[at] = 1; out.push([at, len, IX[t]]); }
    // Vị trí tên đang được gọi: f(), a.f(), a:f()
    an.calls.forEach(function(c){
      if (c.method) return; // a:f() → fieldRefs (method)
      var f = c.fn;
      if (f && (f.op === 'name' || f.op === 'index')) called[f.at] = 1;
    });
    // Hàm toàn cục khai báo trong tệp: function foo() / foo = function() ...
    Object.keys(an.globals || {}).forEach(function(nm){
      an.globals[nm].forEach(function(g){ if (g.kind === 'function' || (g.node && g.node.op === 'func')) fnDecl[g.at] = 1; });
    });
    var isFn = function(sym){ return sym.kind === 'localfn' || (sym.init && sym.init.op === 'func') || sym.assigns.some(function(v){ return v && v.op === 'func'; }); };
    var KIND = { local: 'luaLocal', 'for': 'luaLocal', param: 'luaParam', self: 'luaSelf', localfn: 'luaLocal' };
    an.syms.forEach(function(sym){
      var t = KIND[sym.kind] || 'luaLocal', fn = isFn(sym), n = sym.name.length;
      if (!sym.implicit) add(sym.at, n, fn ? 'luaFnDecl' : t);
      sym.refs.forEach(function(at){ add(at, n, (called[at] || fn) && t !== 'luaSelf' ? 'luaFnCall' : t); });
      (sym.sets || []).forEach(function(at){ add(at, n, t); });
    });
    an.globalRefs.forEach(function(g){
      var e = env && !env.defs[g.name] ? env.ext[g.name] : null, n = g.name.length;
      if (e && e.source === 'Lua') add(g.at, n, e.kind === 'lib' ? 'luaLib' : e.kind === 'function' || (e.type && e.type.k === 'function') ? 'luaLibFn' : 'luaLib');
      else if (e) return; // nguồn khác (vd API Mini World): đã tô ở trên hoặc để màu thường
      else {
        var gfn = env && (env.defs[g.name] || []).some(function(d){ return d.kind === 'function' || (d.node && d.node.op === 'func'); });
        add(g.at, n, fnDecl[g.at] ? 'luaFnDecl' : called[g.at] || gfn ? 'luaFnCall' : 'luaGlobal');
      }
    });
    an.fieldRefs.forEach(function(f){
      var n = f.key.length, o = f.obj;
      if (f.fnDecl) return add(f.at, n, 'luaFnDecl');
      var lib = o && o.op === 'name' && !o.sym && env && !env.defs[o.name] && env.ext[o.name] && env.ext[o.name].source === 'Lua';
      if (f.method || called[f.at]) add(f.at, n, lib ? 'luaLibFn' : 'luaFnCall');
      else add(f.at, n, 'luaField');
    });
  }
  //#endregion

  //#region [Provider]
  function provide(model){
    var path = S.scopes && S.scopes.pathOfModel(model);
    if (!path || !S.intellisense) return { data: new Uint32Array(0) };
    var list;
    try { list = collect(path); } catch (e) { console.warn('[mw-colors]', e); return { data: new Uint32Array(0) }; }
    var data = [], pl = 0, pc = 0, last = -1;
    list.forEach(function(x){
      if (x[0] < last) return; // chồng lấn
      var p = model.getPositionAt(x[0]), line = p.lineNumber - 1, col = p.column - 1;
      var len = Math.min(x[1], model.getLineMaxColumn(p.lineNumber) - p.column);
      if (len <= 0) return;
      data.push(line - pl, line === pl ? col - pc : col, len, x[2], 0);
      pl = line; pc = col; last = x[0] + x[1];
    });
    return { data: new Uint32Array(data) };
  }

  var installed = false;
  /** <summary>Đăng ký provider (sau khi Monaco đã nạp).</summary> */
  function install(){
    if (installed) return;
    installed = true;
    emitter = new monaco.Emitter();
    monaco.languages.registerDocumentSemanticTokensProvider('lua', {
      onDidChange: emitter.event,
      getLegend: function(){ return { tokenTypes: TYPES, tokenModifiers: [] }; },
      provideDocumentSemanticTokens: provide,
      releaseDocumentSemanticTokens: function(){}
    });
  }
  //#endregion

  S.mwColors = {
    install: install, TYPES: TYPES,
    /** <summary>Tô lại (vừa nạp xong dữ liệu API hoặc đổi ngôn ngữ tài liệu).</summary> */
    refresh: function(){ if (emitter) emitter.fire(); },
    _collect: collect
  };
})(window.Studio = window.Studio || {});
