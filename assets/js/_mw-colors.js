/**
 * <summary>
 * Màu riêng cho API Mini World (semantic tokens của Monaco).
 * - mwModule: tên module / bảng API (Player, Chat, Actor, ScriptSupportEvent, JSON...).
 * - mwMethod: hàm của module (Player:getNickname, Chat:sendSystemMsg...) và hàm toàn cục của API (printtag, warn...).
 * - mwConst:  nhóm hằng số, giá trị trong nhóm (PLAYERATTR.MAX_HP) và hằng toàn cục.
 * - mwEvent:  chuỗi tên sự kiện trong registerEvent("Game.AnyPlayer.EnterGame", ...).
 * Chỉ tô tên toàn cục thật sự của API: biến local trùng tên, hoặc tên do script tự khai báo, giữ màu thường.
 * Màu lấy từ các biến --ed-mw-* của bộ màu code (themes/code/*.css), _editors.js đưa vào theme Monaco.
 * </summary>
 */
(function(S){
  'use strict';

  var TYPES = ['mwModule', 'mwMethod', 'mwConst', 'mwEvent'];
  var IX = { mwModule: 0, mwMethod: 1, mwConst: 2, mwEvent: 3 };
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
    var ev = S.mwEvents && S.mwEvents.events();
    if (ev) an.calls.forEach(function(c){
      var fn = c.method || (c.fn && c.fn.op === 'index' ? c.fn.key : c.fn && c.fn.op === 'name' ? c.fn.name : null);
      var a = c.args && c.args[0];
      if (!NAME_FNS[fn] || !a || a.op !== 'str' || !ev[a.v]) return;
      out.push([a.at, a.v.length + 2, IX.mwEvent]);
    });
    return out.sort(function(a, b){ return a[0] - b[0]; });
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
