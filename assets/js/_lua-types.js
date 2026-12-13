/**
 * <summary>
 * [Lua types] Kiểu và suy luận kiểu cho gợi ý code.
 * - Kiểu: { k: 'nil'|'boolean'|'number'|'string'|'function'|'table'|'thread'|'any'|'union' }.
 *   table: { fields: {tên: Field}, mixins: [table] (gộp nhiều nơi khai báo cùng một bảng toàn cục), meta: metatable, name }.
 *   function: { params: [{ name, type, opt, desc }], vararg, rets: [kiểu] | hàm tính lười, method (khai báo bằng ':'), doc, name }.
 *   Field: { name, node | type, at, path, doc, kind }.
 * - Env: môi trường của một phạm vi Mini World (tệp hiện tại + tệp cùng phạm vi đang bật). Gộp biến toàn cục của mọi tệp,
 *   áp các lần gán trường (Config.x = ..., function Class:m() ...), rồi tính kiểu biểu thức lười, có nhớ (memo).
 * - Nguồn toàn cục ngoài code người dùng đến từ "provider" (S.intellisense.addProvider): thư viện chuẩn Lua là provider đầu tiên;
 *   API Mini World và ID sẽ cắm vào sau theo cùng cách, không cần sửa file này.
 * Tài liệu (doc) của thư viện là cặp [en, vi]; S.luaTypes.text(doc) chọn theo cài đặt ngôn ngữ.
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';

  //#region [Kinds]
  var ANY = { k: 'any' }, NIL = { k: 'nil' }, NUM = { k: 'number' }, STR = { k: 'string' }, BOOL = { k: 'boolean' }, THREAD = { k: 'thread' };
  var PRIM = { any: ANY, nil: NIL, number: NUM, integer: NUM, string: STR, boolean: BOOL, thread: THREAD, userdata: ANY };

  function table(name){ return { k: 'table', fields: Object.create(null), mixins: [], meta: null, name: name || null }; }
  function func(o){ o.k = 'function'; o.params = o.params || []; o.rets = o.rets || []; return o; }
  function vague(t){ return !t || t === ANY || t === NIL; }

  /** <summary>Chọn bản tài liệu theo ngôn ngữ đang chọn: doc là chuỗi hoặc cặp [en, vi].</summary> */
  function text(doc){
    if (!doc) return '';
    if (typeof doc === 'string') return doc;
    var vi = S.settings && S.settings.get('docsLang') === 'vi';
    return (vi ? doc[1] : doc[0]) || doc[0] || '';
  }
  //#endregion

  //#region [Signatures] Chuỗi chữ ký "f(a:number, b?:string) -> string" → kiểu hàm
  /** <summary>Đọc tên kiểu "number|nil", "string...", "table" thành kiểu (tên lạ → any nhưng giữ tên để hiển thị).</summary> */
  function parseType(s, named){
    s = (s || '').trim().replace(/\.\.\.$/, '').replace(/\?$/, '');
    if (!s) return ANY;
    var parts = splitTop(s, '|').map(function(x){ return x.trim(); }).filter(Boolean);
    var ts = parts.map(function(x){
      if (PRIM[x]) return PRIM[x];
      if (x === 'table') return table();
      if (x === 'function') return func({});
      var fm = /^function\s*\((.*)\)$/.exec(x);
      if (fm) return func({ params: paramsOf(fm[1], named) }); // hàm gọi lại: function(a:boolean, b:Kiểu)
      return named ? named(x) : { k: 'any', label: x };
    });
    if (ts.length === 1) return ts[0];
    return { k: 'union', of: ts };
  }

  /** <summary>Tách chuỗi theo dấu sep ở cấp ngoài cùng (bỏ qua dấu nằm trong ngoặc).</summary> */
  function splitTop(s, sep){
    var out = [], depth = 0, cur = '';
    for (var i = 0; i < s.length; i++) {
      var c = s[i];
      if (c === '(' || c === '{') depth++;
      else if (c === ')' || c === '}') depth--;
      if (c === sep && depth === 0) { out.push(cur); cur = ''; } else cur += c;
    }
    out.push(cur);
    return out;
  }

  /** <summary>Danh sách tham số "a:number, b:Kiểu" → [{ name, type, label }].</summary> */
  function paramsOf(s, named){
    return splitTop(s, ',').map(function(x){ return x.trim(); }).filter(Boolean).map(function(x){
      var m = /^([A-Za-z_]\w*|\.\.\.)\s*(?::\s*(.+))?$/.exec(x);
      return m ? { name: m[1], type: parseType(m[2], named), label: m[2] || '' } : null;
    }).filter(Boolean);
  }

  function parseSig(sig, doc){
    sig = sig.trim();
    var m = /^([\w.]+)\s*:\s*(.+)$/.exec(sig);
    if (m && sig.indexOf('(') < 0) { var v = parseType(m[2]); return { name: m[1], type: v, doc: doc, value: true }; }
    m = /^([\w.:]+)\((.*?)\)\s*(?:->\s*(.+))?$/.exec(sig);
    if (!m) return null;
    var f = func({ name: m[1], doc: doc, sig: sig, params: [], rets: [] });
    m[2].split(',').map(function(x){ return x.trim(); }).filter(Boolean).forEach(function(ps){
      var pm = /^(\.\.\.|[A-Za-z_]\w*)(\?)?\s*(?::\s*(.+))?$/.exec(ps);
      if (!pm) return;
      if (pm[1] === '...') { f.vararg = true; f.varType = pm[3] || 'any'; return; }
      f.params.push({ name: pm[1], type: parseType(pm[3]), label: pm[3] || '', opt: !!pm[2] });
    });
    if (m[3]) m[3].split(/,\s*/).forEach(function(r){ f.rets.push(parseType(r)); });
    f.retLabel = m[3] || '';
    f.retCount = !m[3] ? 0 : /\.\.\./.test(m[3]) ? null : f.rets.length; // "any..." = số giá trị không cố định
    return { name: m[1], type: f, doc: doc };
  }
  //#endregion

  //#region [Std] Thư viện chuẩn → kiểu (dựng một lần)
  var STD = null;
  /** <summary>Kiểu của các hàm/bảng toàn cục chuẩn: { globals: {tên: {type, doc, kind}}, string: bảng hàm chuỗi }.</summary> */
  function std(){
    if (STD) return STD;
    var lib = S.luaLib, g = Object.create(null);
    lib.GLOBALS.forEach(function(e){
      var r = parseSig(e[0], [e[1], e[2]]);
      if (r) g[r.name] = { name: r.name, type: r.type, doc: r.doc, kind: r.value ? 'value' : 'function', source: 'Lua' };
    });
    Object.keys(lib.LIBS).forEach(function(nm){
      var L = lib.LIBS[nm], t = table(nm);
      t.doc = [L[0], L[1]]; t.lib = true;
      L[2].forEach(function(e){
        var r = parseSig(e[0], [e[1], e[2]]);
        if (!r) return;
        if (r.type.k === 'function') r.type.name = nm + '.' + r.name;
        t.fields[r.name] = { name: r.name, type: r.type, doc: r.doc, kind: r.value ? 'value' : 'function', lib: nm };
      });
      g[nm] = { name: nm, type: t, doc: t.doc, kind: 'lib', source: 'Lua' };
    });
    STD = { globals: g, string: g.string.type };
    return STD;
  }
  //#endregion

  //#region [Env]
  /**
   * <summary>Tạo môi trường kiểu cho một phạm vi.</summary>
   * <param name="files">[{ path, an }] — an = kết quả S.luaParse.parse; tệp đầu là tệp đang sửa.</param>
   * <param name="providers">Nguồn toàn cục ngoài (thư viện chuẩn, sau này API Mini World...).</param>
   */
  function Env(files, providers){
    var memo = new Map(), symMemo = new Map(), env = this;
    var defs = Object.create(null);      // tên toàn cục → [{ path, node, at, kind, doc }]
    var gtype = Object.create(null);     // tên toàn cục → kiểu đã gộp
    var ext = Object.create(null);       // tên → mục của provider
    var nodePath = new Map();

    providers.forEach(function(pv){
      (pv.globals ? pv.globals() : []).forEach(function(e){ if (!(e.name in ext)) ext[e.name] = e; });
    });

    files.forEach(function(f){
      (f.an.tables || []).forEach(function(t){ nodePath.set(t, f.path); }); // trường của bảng biết mình nằm ở tệp nào
      Object.keys(f.an.globals).forEach(function(nm){
        f.an.globals[nm].forEach(function(d){
          (defs[nm] = defs[nm] || []).push({ path: f.path, node: d.node, at: d.at, kind: d.kind, doc: d.doc, name: nm });
          if (d.node) nodePath.set(d.node, f.path);
        });
      });
    });

    //#region [Eval]
    function ev(n){
      if (!n) return NIL;
      if (memo.has(n)) return memo.get(n);
      memo.set(n, ANY); // chặn vòng lặp (a = a or {})
      var t = compute(n);
      memo.set(n, t || ANY);
      return t || ANY;
    }

    function compute(n){
      switch (n.op) {
        case 'nil': return NIL;
        case 'true': case 'false': return BOOL;
        case 'num': return NUM;
        case 'str': return STR;
        case 'vararg': return ANY;
        case 'paren': return first(ev(n.e));
        case 'name': return n.sym ? symType(n.sym) : globalType(n.name);
        case 'index': return n.key != null ? member(ev(n.obj), n.key, false).type : elem(ev(n.obj));
        case 'call': return callRets(n)[0] || NIL;
        case 'pick': return n.e.op === 'call' ? (callRets(n.e)[n.idx] || NIL) : (n.idx === 0 ? ev(n.e) : NIL);
        case 'func': return funcType(n);
        case 'table': return tableType(n);
        case 'iter': return iterType(n);
        case 'un': return n.o === 'not' ? BOOL : NUM;
        case 'bin':
          if (n.o === '..') return STR;
          if ('+-*/%^'.indexOf(n.o) >= 0) return NUM;
          if (n.o === 'and') return ev(n.r);
          if (n.o === 'or') { var l = ev(n.l); return vague(l) ? ev(n.r) : l; }
          return BOOL;
      }
      return ANY;
    }

    function first(t){ return t; }

    /** <summary>Kiểu của biến cục bộ: chú thích @type, giá trị khởi tạo, rồi tới lần gán đầu tiên có kiểu rõ.</summary> */
    function symType(s){
      if (symMemo.has(s)) return symMemo.get(s);
      symMemo.set(s, ANY);
      var t = ANY;
      if (s.ann) t = annType(s.ann);
      else {
        t = ev(s.init);
        for (var i = 0; vague(t) && i < s.assigns.length; i++) t = ev(s.assigns[i]);
        if (s.kind === 'param' && vague(t)) t = ctxParam(s) || ANY;
      }
      if (t.k === 'table' && !t.name) t.name = s.name;
      symMemo.set(s, t);
      return t;
    }

    /** <summary>Kiểu viết trong chú thích (---@param p Player): tên lạ thì tìm bảng cùng tên trong phạm vi.</summary> */
    function annType(s){
      return parseType(s, function(x){ var g = globalType(x); return g.k === 'table' ? g : { k: 'any', label: x }; });
    }

    //#region [Context] Kiểu tham số theo nơi hàm được truyền vào: registerEvent("X", function(e) ...), Trigger:setTriggerFunc(id, function(a, data) ...)
    var fnCtx = null;
    /** <summary>Hàm (node) → lời gọi nhận nó làm đối số: viết liền, hoặc tên hàm local / toàn cục truyền vào.</summary> */
    function ctxMap(){
      if (fnCtx) return fnCtx;
      fnCtx = new Map();
      files.forEach(function(f){
        f.an.calls.forEach(function(c){
          (c.args || []).forEach(function(a, i){
            var fn = null;
            if (a.op === 'func') fn = a;
            else if (a.op === 'name' && a.sym && a.sym.init && a.sym.init.op === 'func' && !a.sym.assigns.length) fn = a.sym.init;
            else if (a.op === 'name' && !a.sym && defs[a.name] && defs[a.name].length === 1 && defs[a.name][0].node && defs[a.name][0].node.op === 'func') fn = defs[a.name][0].node;
            if (fn && !fnCtx.has(fn)) fnCtx.set(fn, { call: c, idx: i });
          });
        });
      });
      return fnCtx;
    }
    /**
     * <summary>Kiểu của tham số s khi hàm chứa nó là đối số của một lời gọi đã biết kiểu: tham số kiểu hàm có params (function(a:boolean, ...))
     * hoặc có cb(call, vị trí tham số) tự tính (vd theo tên sự kiện ở đối số đầu).</summary>
     */
    function ctxParam(s){
      if (!s.fn) return null;
      var c = ctxMap().get(s.fn);
      if (!c) return null;
      var fnT = callee(c.call);
      if (!fnT || fnT.k !== 'function') return null;
      var idx = c.idx;
      if (c.call.method && !fnT.method) idx++;      // obj:f(...) với hàm khai báo bằng "." → bỏ self
      else if (!c.call.method && fnT.method) idx--; // obj.f(obj, ...) với hàm khai báo bằng ":"
      var p = fnT.params[idx];
      if (!p) return null;
      if (p.cb) return p.cb(c.call, s.pi, env) || null;
      var cb = p.type && p.type.k === 'function' ? p.type.params[s.pi] : null;
      return cb && cb.type && !vague(cb.type) ? cb.type : null;
    }
    //#endregion

    function tableType(n){
      var t = table(), path = pathOf(n);
      n.items.forEach(function(it){ t.fields[it.key] = { name: it.key, node: it.value, at: it.at, path: path, kind: 'field' }; if (it.value) nodePath.set(it.value, path); });
      if (n.arr.length) t.arrNode = n.arr[0];
      return t;
    }

    function funcType(n){
      var f = func({ name: n.name, node: n, method: n.method, vararg: n.vararg, doc: n.doc ? n.doc.text : '', path: pathOf(n) });
      f.params = n.params.map(function(p){
        return { name: p.name, type: p.ann ? annType(p.ann.type) : ANY, label: p.ann ? p.ann.type : '', opt: p.ann ? p.ann.opt : false, desc: p.ann ? p.ann.desc : '' };
      });
      var cached = null, count;
      // Số giá trị trả về tối đa: ---@return (có "..." thì không rõ), không thì dài nhất trong các lệnh return;
      // return kết thúc bằng lời gọi hàm hoặc ... thì không rõ (null)
      Object.defineProperty(f, 'retCount', { get: function(){
        if (count !== undefined) return count;
        if (n.doc && n.doc.returns.length) return (count = n.doc.returns.some(function(r){ return /\.\.\./.test(r.type); }) ? null : n.doc.returns.length);
        count = 0;
        n.returns.forEach(function(l){
          var last = l[l.length - 1];
          if (count === null) return;
          if (last && (last.op === 'call' || last.op === 'vararg')) count = null;
          else count = Math.max(count, l.length);
        });
        return count;
      } });
      // Kiểu trả về tính lười: có thể phụ thuộc chính hàm này (đệ quy)
      Object.defineProperty(f, 'rets', { get: function(){
        if (cached) return cached;
        cached = [];
        if (n.doc && n.doc.returns.length) { cached = n.doc.returns.map(function(r){ return annType(r.type); }); f.retLabel = n.doc.returns.map(function(r){ return r.type; }).join(', '); return cached; }
        var max = 0;
        n.returns.forEach(function(l){ max = Math.max(max, l.length && l[l.length - 1].op === 'call' ? l.length : l.length); });
        for (var i = 0; i < max; i++) {
          var best = NIL;
          for (var r = 0; r < n.returns.length && vague(best); r++) {
            var l = n.returns[r], last = l.length - 1, node = i < last ? l[i] : i === last ? (l[last].op === 'call' ? { op: 'pick', e: l[last], idx: 0 } : l[last]) : (l[last] && l[last].op === 'call' ? { op: 'pick', e: l[last], idx: i - last } : null);
            best = node ? ev(node) : NIL;
          }
          cached.push(best);
        }
        return cached;
      } });
      return f;
    }

    /** <summary>Kiểu trả về của một lời gọi (xử lý riêng setmetatable: trả về chính bảng, gắn metatable).</summary> */
    function callRets(n){
      var fnT = callee(n);
      if (fnT && fnT.k === 'function' && fnT === std().globals.setmetatable.type) {
        var t = ev(n.args[0]), mt = ev(n.args[1]);
        if (t.k === 'table' && mt.k === 'table') { t.meta = mt; if (!t.name && mt.name) t.name = mt.name; }
        return [t];
      }
      if (fnT && fnT.k === 'function') return fnT.rets;
      if (fnT && fnT.k === 'table' && fnT.meta) { var c = member(fnT.meta, '__call', false).type; if (c.k === 'function') return c.rets; }
      return [ANY];
    }

    /** <summary>Hàm được gọi: f(...) hoặc obj:method(...).</summary> */
    function callee(n){
      if (n.method) return member(ev(n.fn), n.method, true).type;
      return ev(n.fn);
    }

    /** <summary>Phần tử mảng: bảng dựng bằng {a, b} thì lấy kiểu phần tử đầu.</summary> */
    function elem(t){ return t.k === 'table' && t.arrNode ? ev(t.arrNode) : ANY; }

    /** <summary>Biến vòng for ... in: ipairs(t) → số, phần tử; pairs(t) → khóa, phần tử.</summary> */
    function iterType(n){
      var s = n.src;
      if (s && s.op === 'call' && s.fn.op === 'name' && !s.fn.sym && (s.fn.name === 'ipairs' || s.fn.name === 'pairs')) {
        if (n.idx === 0) return s.fn.name === 'ipairs' ? NUM : ANY;
        return n.idx === 1 ? elem(ev(s.args[0])) : NIL;
      }
      return ANY;
    }
    //#endregion

    //#region [Globals]
    /** <summary>Kiểu của một tên toàn cục trong phạm vi: gộp các nơi gán; không có thì hỏi provider (thư viện chuẩn...).</summary> */
    // _G: bảng "mọi toàn cục của phạm vi này" (trường = toàn cục người dùng khai báo trong phạm vi + thư viện/API)
    var G = table('_G'); G.isG = true;
    function gField(key){
      if (key === '_G' || !(defs[key] || ext[key])) return null;
      var d = defs[key] && defs[key][0];
      return { name: key, type: globalType(key), doc: d ? d.doc && (d.doc.text != null ? d.doc.text : d.doc) : ext[key].doc,
        kind: defs[key] ? (d.kind === 'function' ? 'function' : 'field') : ext[key].kind, path: d ? d.path : null, at: d ? d.at : null };
    }

    function globalType(nm){
      if (nm === '_G' && !defs._G) { if (ext._G) G.doc = ext._G.doc; return G; }
      if (nm in gtype) return gtype[nm];
      gtype[nm] = ANY;
      var list = defs[nm], e = ext[nm], t = ANY;
      if (list) {
        var tables = [], other = null;
        list.forEach(function(d){
          var x = ev(d.node);
          if (x.k === 'table') { if (tables.indexOf(x) < 0) tables.push(x); }
          else if (!other || vague(other)) other = x;
        });
        if (tables.length) {
          t = table(nm); t.mixins = tables;
          if (e && e.type.k === 'table') tables.push(e.type);
        } else t = other || ANY;
      } else if (e) {
        // Bảng của provider: bọc lại để code người dùng thêm trường (math.clamp = ...) không sửa bảng gốc
        t = e.type.k === 'table' ? Object.assign(table(nm), { mixins: [e.type], doc: e.type.doc, lib: e.type.lib }) : e.type;
      }
      gtype[nm] = t;
      return t;
    }
    //#endregion

    //#region [Members]
    /**
     * <summary>Trường của một kiểu (bảng: trường riêng, bảng gộp, metatable.__index; chuỗi: hàm của string).</summary>
     * <returns>{ type, field } — type = ANY khi không biết.</returns>
     */
    function member(t, key, method){
      var f = findField(t, key, 0);
      if (f) return { type: fieldType(f), field: f };
      return { type: ANY, field: null };
    }

    function findField(t, key, depth){
      if (!t || depth > 6) return null;
      if (t.k === 'union') { for (var i = 0; i < t.of.length; i++) { var u = findField(t.of[i], key, depth + 1); if (u) return u; } return null; }
      if (t.k === 'string') return std().string.fields[key] || null;
      if (t.k !== 'table') return null;
      if (t.isG) return gField(key);
      if (Object.prototype.hasOwnProperty.call(t.fields, key)) return t.fields[key];
      for (var m = 0; m < t.mixins.length; m++) { var x = findField(t.mixins[m], key, depth + 1); if (x) return x; }
      if (t.meta) { var idx = findField(t.meta, '__index', depth + 1); if (idx) return findField(fieldType(idx), key, depth + 1); }
      return null;
    }

    function fieldType(f){ if (f.type) return f.type; var t = ev(f.node); if (t.k === 'table' && !t.name) t.name = f.name; return t; }

    /** <summary>Mọi trường của một kiểu (dùng cho gợi ý sau dấu . hoặc :).</summary> */
    function members(t){
      var out = Object.create(null), seen = [];
      (function walk(x, depth){
        if (!x || depth > 6 || seen.indexOf(x) >= 0) return;
        seen.push(x);
        if (x.k === 'union') return x.of.forEach(function(u){ walk(u, depth + 1); });
        if (x.k === 'string') x = std().string;
        if (x.k !== 'table') return;
        if (x.isG) { Object.keys(defs).concat(Object.keys(ext)).forEach(function(k){ if (!(k in out)) { var f = gField(k); if (f) out[k] = f; } }); return; }
        Object.keys(x.fields).forEach(function(k){ if (!(k in out)) out[k] = x.fields[k]; });
        x.mixins.forEach(function(m){ walk(m, depth + 1); });
        if (x.meta) { var idx = findField(x.meta, '__index', depth + 1); if (idx) walk(fieldType(idx), depth + 1); }
      })(t, 0);
      return Object.keys(out).map(function(k){ return { name: k, field: out[k], type: fieldType(out[k]) }; });
    }
    //#endregion

    function pathOf(n){ return nodePath.get(n) || null; }

    //#region [Writes] Áp các lần gán trường của mọi tệp vào bảng tương ứng
    files.forEach(function(f){
      f.an.writes.forEach(function(w){
        if (w.value) nodePath.set(w.value, f.path);
        var o = ev(w.obj);
        if (o.k !== 'table') return;
        var cur = Object.prototype.hasOwnProperty.call(o.fields, w.key) ? o.fields[w.key] : null;
        var fld = { name: w.key, node: w.value, at: w.at, path: f.path, doc: w.doc, kind: w.value && w.value.op === 'func' ? 'function' : 'field' };
        if (!cur) o.fields[w.key] = fld;
        else if (vague(fieldType(cur)) && w.value) { memo.delete(w.value); o.fields[w.key] = fld; }
      });
    });
    files.forEach(function(f){ f.an.funcs.forEach(function(fn){ if (!nodePath.has(fn)) nodePath.set(fn, f.path); }); });
    //#endregion

    env.ev = ev; env.symType = symType; env.globalType = globalType; env.member = member; env.members = members; env.fieldType = fieldType;
    env.callee = callee; env.annType = annType; env.ctxParam = ctxParam;
    env.defs = defs; env.ext = ext;
    /** <summary>Danh sách tên toàn cục do code người dùng khai báo trong phạm vi.</summary> */
    env.userGlobals = function(){ return Object.keys(defs).map(function(nm){ return { name: nm, defs: defs[nm], type: globalType(nm) }; }); };
  }
  //#endregion

  //#region [Display]
  /** <summary>Tên kiểu ngắn gọn để hiển thị: number, string, table Config, fun(a, b): string...</summary> */
  function show(t, depth){
    depth = depth || 0;
    if (!t) return 'any';
    switch (t.k) {
      case 'any': return t.label || 'any';
      case 'union': return t.of.map(function(x){ return show(x, depth + 1); }).join('|');
      case 'table': return t.name ? (t.lib ? 'lib ' + t.name : 'table ' + t.name) : 'table';
      case 'function': return depth > 1 ? 'function' : 'fun(' + paramList(t, false) + ')' + retText(t, depth);
      default: return t.k;
    }
  }

  function paramList(f, dropFirst){
    var ps = f.params.map(function(p){ return p.name + (p.opt ? '?' : '') + (p.label ? ': ' + p.label : (p.type && p.type.k !== 'any' ? ': ' + show(p.type, 2) : '')); });
    if (dropFirst) ps = ps.slice(1);
    if (f.vararg) ps.push('...' + (f.varType && f.varType !== 'any' ? ': ' + f.varType : ''));
    return ps.join(', ');
  }

  function retText(f, depth){
    if (f.retLabel) return ': ' + f.retLabel;
    var r = f.rets;
    if (!r || !r.length) return '';
    return ': ' + r.map(function(x){ return show(x, (depth || 0) + 2); }).join(', ');
  }
  //#endregion

  S.luaTypes = {
    ANY: ANY, NIL: NIL, NUM: NUM, STR: STR, BOOL: BOOL, vague: vague,
    table: table, func: func, parseSig: parseSig, parseType: parseType, splitTop: splitTop, std: std, Env: Env,
    text: text, show: show, paramList: paramList, retText: retText
  };
})(window.Studio = window.Studio || {});
