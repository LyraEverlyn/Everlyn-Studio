/**
 * <summary>
 * [Lua parse] Bộ tách token + parser Lua 5.1 chịu lỗi (code đang gõ dở vẫn phân tích được phần còn lại).
 * Kết quả của một tệp (S.luaParse.parse(text)):
 * - tokens, comments: để biết con trỏ có nằm trong chuỗi/chú thích không và để đọc ngược biểu thức tại con trỏ.
 * - Cây phạm vi từ vựng (scope): tệp → hàm → khối do/if/for/while/repeat; mỗi phạm vi giữ biến cục bộ (symbol) theo thứ tự khai báo.
 * - Symbol: biến local, tham số, biến vòng for, local function, self; có vị trí khai báo, nơi bắt đầu thấy được (from),
 *   biểu thức khởi tạo (init), các lần gán lại (assigns) và mọi chỗ dùng (refs). Dùng cho gợi ý, definition, references, biến không dùng.
 * - globals: các lần gán cho tên toàn cục; writes: gán trường (a.b = ..., function a:b() ...); globalRefs: chỗ đọc tên toàn cục.
 * - _G (khi không bị che bởi biến local tên _G): _G.x, _G["x"] và function _G.x() được coi đúng là toàn cục x
 *   (node name có viaG = true, vị trí là chỗ chữ x) → gợi ý, tham chiếu, đổi tên, "chưa khai báo" đều hiểu như x.
 * Biểu thức được giữ dạng node chưa tính kiểu; kiểu tính lười ở LuaTypeService.js (cần biết tệp khác cùng phạm vi).
 * Chú thích ngay trên một khai báo là tài liệu của nó; hỗ trợ ---@param tên kiểu, ---@return kiểu, ---@type kiểu.
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';

  var KW = Object.create(null); 'and break do else elseif end false for function if in local nil not or repeat return then true until while'.split(' ').forEach(function(k){ KW[k] = 1; });

  //#region [Lexer]
  /**
   * <summary>Tách token. Token: { t: 'name'|'kw'|'num'|'str'|'op'|'eof', v, s, e } (s, e = offset đầu/cuối).</summary>
   * <returns>{ tokens, comments: [{ s, e, text }], errors: lỗi tách token (chuỗi chưa đóng...) }</returns>
   */
  function lex(src){
    var n = src.length, i = 0, toks = [], comments = [], errors = [];
    function longOpen(j){ if (src[j] !== '[') return -1; var k = j + 1; while (src[k] === '=') k++; return src[k] === '[' ? k - j - 1 : -1; }
    /** <summary>Cuối chuỗi/chú thích dài; không có dấu đóng thì ghi lỗi tại dấu mở (s) và coi như kéo tới cuối tệp.</summary> */
    function longClose(j, eq, s, what){ var c = ']' + '='.repeat(eq) + ']', e = src.indexOf(c, j); if (e < 0) { errors.push({ at: s, len: j - s, msg: 'unfinished long ' + what, code: 'syntax' }); return n; } return e + c.length; }
    while (i < n) {
      var c = src[i], s = i;
      if (c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\f' || c === '\v') { i++; continue; }
      if (c === '-' && src[i + 1] === '-') {
        var lq = longOpen(i + 2), e;
        if (lq >= 0) e = longClose(i + 4 + lq, lq, s, 'comment');
        else { e = src.indexOf('\n', i); if (e < 0) e = n; }
        comments.push({ s: s, e: e, text: src.slice(s, e), long: lq >= 0 });
        i = e; continue;
      }
      if (/[A-Za-z_]/.test(c)) {
        while (i < n && /\w/.test(src[i])) i++;
        var w = src.slice(s, i);
        toks.push({ t: KW[w] ? 'kw' : 'name', v: w, s: s, e: i }); continue;
      }
      if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] || ''))) {
        if (c === '0' && /[xX]/.test(src[i + 1] || '')) { i += 2; while (i < n && /[0-9a-fA-F]/.test(src[i])) i++; }
        else {
          while (i < n && /[0-9.]/.test(src[i])) i++;
          if (/[eE]/.test(src[i] || '')) { i++; if (/[+-]/.test(src[i] || '')) i++; while (i < n && /[0-9]/.test(src[i])) i++; }
        }
        toks.push({ t: 'num', v: src.slice(s, i), s: s, e: i }); continue;
      }
      if (c === '"' || c === "'") {
        var j = i + 1;
        while (j < n && src[j] !== c && src[j] !== '\n') j += src[j] === '\\' ? 2 : 1;
        var closed = src[j] === c;
        i = closed ? j + 1 : j;
        if (!closed) errors.push({ at: s, len: j - s, msg: 'unfinished string', code: 'syntax' });
        toks.push({ t: 'str', v: src.slice(s + 1, j), s: s, e: i, open: !closed }); continue;
      }
      if (c === '[') {
        var lv = longOpen(i);
        if (lv >= 0) {
          var le = longClose(i + 2 + lv, lv, s, 'string');
          toks.push({ t: 'str', v: src.slice(i + 2 + lv, Math.max(i + 2 + lv, le - 2 - lv)), s: s, e: le, long: true });
          i = le; continue;
        }
      }
      var three = src.substr(i, 3), two = src.substr(i, 2);
      if (three === '...') { toks.push({ t: 'op', v: '...', s: s, e: i + 3 }); i += 3; continue; }
      if (two === '..' || two === '==' || two === '~=' || two === '<=' || two === '>=' || two === '::') { toks.push({ t: 'op', v: two, s: s, e: i + 2 }); i += 2; continue; }
      toks.push({ t: 'op', v: c, s: s, e: i + 1 }); i++;
    }
    toks.push({ t: 'eof', v: '', s: n, e: n });
    return { tokens: toks, comments: comments, errors: errors };
  }
  //#endregion

  //#region [Docs] Chú thích làm tài liệu + annotation kiểu
  /**
   * <summary>Khối chú thích "--" liền ngay trên vị trí at (không cách dòng trống), bỏ dấu "--".</summary>
   * <returns>{ text, params: {tên: {type, desc}}, returns: [{type, desc}], type } hoặc null</returns>
   */
  function docAbove(src, comments, at){
    var lineStart = src.lastIndexOf('\n', at - 1) + 1, lines = [], k = comments.length - 1;
    // Chỉ chú thích đứng riêng dòng, ngay phía trên
    while (k >= 0 && comments[k].e > lineStart) k--;
    var expect = lineStart;
    for (; k >= 0; k--) {
      var cm = comments[k], ls = src.lastIndexOf('\n', cm.s - 1) + 1;
      var gap = src.slice(cm.e, expect);
      if (!/^[ \t\r]*\n?[ \t\r]*$/.test(gap) || /\S/.test(src.slice(ls, cm.s))) break;
      lines.unshift(cm.long ? cm.text.replace(/^--\[=*\[|\]=*\]$/g, '') : cm.text.replace(/^-{2,}\s?/, ''));
      expect = ls;
    }
    if (!lines.length) return null;
    var d = { text: '', params: Object.create(null), returns: [], type: null }, plain = [];
    lines.join('\n').split('\n').forEach(function(l){
      var m;
      if ((m = /^\s*@param\s+([A-Za-z_]\w*|\.\.\.)(\?)?\s+(\S+)\s*(.*)$/.exec(l))) d.params[m[1]] = { type: m[3], desc: m[4], opt: !!m[2] || /\?$/.test(m[3]) };
      else if ((m = /^\s*@return\s+(\S+)\s*(.*)$/.exec(l))) d.returns.push({ type: m[1], desc: m[2] });
      else if ((m = /^\s*@type\s+(\S+)/.exec(l))) d.type = m[1];
      else if (!/^\s*@/.test(l)) plain.push(l);
    });
    d.text = plain.join('\n').trim();
    return d;
  }
  //#endregion

  //#region [Parser]
  /**
   * <summary>Phân tích một tệp Lua. Không bao giờ ném lỗi: chỗ sai cú pháp được bỏ qua và ghi vào errors.</summary>
   */
  function parse(src){
    var L = lex(src), toks = L.tokens, p = 0, errors = L.errors.slice();
    var root = newScope(null, 0, 'file'), scope = root, fn = null, loops = [];
    // calls: mọi lời gọi (kiểm tra số tham số); fieldRefs: mọi chỗ dùng trường a.b / a:b() / { b = ... } (tham chiếu, đổi tên);
    // unreachable: đoạn code sau return/break/error(...) không bao giờ chạy; dupKeys: khóa trùng trong { }
    // ops: mọi phép toán một / hai ngôi (kiểm tra kiểu: "abc" + 1); dynWrites: gán a[expr] = v với khóa không cố định (bảng "mở")
    // multi: phép gán / khai báo có vế phải (a, b, c = ...): names [{ name, at }] (name null khi đích là a[expr]) + list biểu thức vế phải (cảnh báo khai báo dư biến nhận giá trị trả về)
    var out = { src: src, tokens: toks, comments: L.comments, root: root, syms: [], globals: Object.create(null), writes: [], globalRefs: [], refAt: Object.create(null), errors: errors, funcs: [],
      calls: [], fieldRefs: [], unreachable: [], dupKeys: [], tables: [], multi: [], ops: [], dynWrites: [] };

    function newScope(parent, s, kind){ var sc = { s: s, e: src.length, parent: parent, kids: [], syms: [], kind: kind }; if (parent) parent.kids.push(sc); return sc; }
    function open(kind, s){ scope = newScope(scope, s, kind); return scope; }
    function close(e){ scope.e = e; scope = scope.parent; }

    function tk(){ return toks[p]; }
    function is(v){ var t = toks[p]; return (t.t === 'op' || t.t === 'kw') && t.v === v; }
    function nx(){ var t = toks[p]; if (t.t !== 'eof') p++; return t; }
    function fail(msg){ var t = toks[p]; var e = new Error(msg); e.tok = t; throw e; }
    function want(v){ if (is(v)) return nx(); fail("'" + v + "' expected"); }
    function name(){ if (tk().t === 'name') return nx(); fail('name expected'); }
    /**
     * <summary>Đóng một khối bằng 'end'; thiếu 'end' (đang gõ dở) thì coi như khối kéo tới cuối tệp.</summary>
     * <param name="op">Token mở khối (function, if, do...): lỗi thiếu 'end' được báo tại đó cho dễ tìm.</param>
     */
    function closeEnd(op){
      if (is('end')) return nx().e;
      if (tk().t === 'eof') { errors.push(op ? { at: op.s, len: op.e - op.s, msg: "'end' expected to close '" + op.v + "'", code: 'syntax', open: op.v } : { at: src.length, msg: "'end' expected" }); return src.length; }
      fail("'end' expected" + (op ? " to close '" + op.v + "'" : ''));
    }

    /** <summary>Khai báo biến cục bộ trong phạm vi hiện tại.</summary> */
    function declare(t, kind, from, extra){
      var sym = { name: t.v, kind: kind, at: t.s, from: from, scope: scope, init: null, assigns: [], refs: [], doc: null };
      if (extra) for (var k in extra) sym[k] = extra[k];
      scope.syms.push(sym); out.syms.push(sym); out.refAt[t.s] = sym;
      return sym;
    }
    /** <summary>Tìm biến cục bộ đang thấy được theo tên (khai báo gần nhất).</summary> */
    function lookup(nm){
      for (var sc = scope; sc; sc = sc.parent) for (var i = sc.syms.length - 1; i >= 0; i--) {
        var s = sc.syms[i]; if (s.name === nm && s.from <= toks[p].s) return s;
      }
      return null;
    }
    function nameNode(t){
      var sym = lookup(t.v), n = { op: 'name', name: t.v, at: t.s, sym: sym };
      if (sym) { sym.refs.push(t.s); out.refAt[t.s] = sym; } else out.globalRefs.push({ name: t.v, at: t.s });
      return n;
    }
    /** <summary>Toàn cục nm viết qua _G (at = vị trí chữ nm trong code).</summary> */
    function gName(nm, at){
      out.globalRefs.push({ name: nm, at: at, viaG: true });
      return { op: 'name', name: nm, at: at, sym: null, viaG: true };
    }
    /** <summary>e là _G toàn cục (không phải biến local tên _G).</summary> */
    function isG(e){ return e && e.op === 'name' && e.name === '_G' && !e.sym && !e.viaG; }
    /** <summary>Đang đứng ở ["tên"] (chuỗi thường, tên hợp lệ): trả token chuỗi, không thì null.</summary> */
    function gKey(){
      var a = toks[p], b = toks[p + 1], c = toks[p + 2];
      return a && a.t === 'op' && a.v === '[' && b && b.t === 'str' && !b.long && !b.open && /^[A-Za-z_]\w*$/.test(b.v) && !KW[b.v] && c && c.t === 'op' && c.v === ']' ? b : null;
    }

    //#region [Expressions]
    var BIN = { 'or': [1, 1], 'and': [2, 2], '<': [3, 3], '>': [3, 3], '<=': [3, 3], '>=': [3, 3], '~=': [3, 3], '==': [3, 3],
      '..': [5, 4], '+': [6, 6], '-': [6, 6], '*': [7, 7], '/': [7, 7], '%': [7, 7], '^': [10, 9] };
    var UNARY = 8;

    function expr(limit){
      limit = limit || 0;
      var left, t = tk();
      if ((t.t === 'kw' && t.v === 'not') || (t.t === 'op' && (t.v === '-' || t.v === '#'))) {
        nx(); left = { op: 'un', o: t.v, e: expr(UNARY), at: t.s }; out.ops.push(left);
      } else left = simple();
      for (;;) {
        var o = tk(), pr = (o.t === 'op' || o.t === 'kw') && BIN[o.v];
        if (!pr || pr[0] <= limit) break;
        nx();
        left = { op: 'bin', o: o.v, l: left, r: expr(pr[1]), at: o.s }; out.ops.push(left);
      }
      return left;
    }

    function simple(){
      var t = tk();
      if (t.t === 'num') { nx(); return { op: 'num', at: t.s }; }
      if (t.t === 'str') { nx(); return { op: 'str', at: t.s, e: t.e, v: t.v }; }
      if (t.t === 'kw') {
        if (t.v === 'nil' || t.v === 'true' || t.v === 'false') { nx(); return { op: t.v, at: t.s }; }
        if (t.v === 'function') { nx(); return body(t, null, null); }
      }
      if (is('...')) { nx(); return { op: 'vararg', at: t.s }; }
      if (is('{')) return table();
      return suffixed();
    }

    function primary(){
      var t = tk();
      if (t.t === 'name') { nx(); return nameNode(t); }
      if (is('(')) { nx(); var e = expr(); want(')'); return { op: 'paren', e: e, at: t.s }; }
      fail('unexpected ' + (t.t === 'eof' ? 'end of file' : "'" + t.v + "'"));
    }

    function suffixed(){
      var st = tk().s, e = primary();
      for (;;) {
        var t = tk();
        if (isG(e) && is('.') && toks[p + 1] && toks[p + 1].t === 'name') { nx(); var gk = name(); e = gName(gk.v, gk.s); continue; }
        if (isG(e) && gKey()) { var gs = gKey(); nx(); nx(); nx(); e = gName(gs.v, gs.s + 1); continue; }
        if (is('.')) { nx(); var k = name(); e = { op: 'index', obj: e, key: k.v, at: k.s }; out.fieldRefs.push({ obj: e.obj, key: k.v, at: k.s, node: e }); }
        else if (is('[')) {
          nx(); var ke = expr(); want(']');
          e = { op: 'index', obj: e, key: ke.op === 'str' ? ke.v : null, keyNode: ke, at: t.s };
        }
        else if (is(':')) {
          nx(); var m = name();
          out.fieldRefs.push({ obj: e, key: m.v, at: m.s, method: true });
          e = { op: 'call', fn: e, method: m.v, at: m.s, s: st };
          e.args = args(); e.e = toks[p - 1].e; out.calls.push(e);
        }
        else if (is('(') || is('{') || t.t === 'str') { e = { op: 'call', fn: e, method: null, at: t.s, s: st }; e.args = args(); e.e = toks[p - 1].e; out.calls.push(e); }
        else return e;
      }
    }

    function args(){
      var t = tk();
      if (t.t === 'str') { nx(); return [{ op: 'str', v: t.v, at: t.s, e: t.e }]; }
      if (is('{')) return [table()];
      want('(');
      var list = is(')') ? [] : exprList();
      want(')');
      return list;
    }

    function exprList(){ var l = [expr()]; while (is(',')) { nx(); l.push(expr()); } return l; }

    function table(){
      var t = want('{'), node = { op: 'table', items: [], arr: [], at: t.s, end: t.e }, seen = Object.create(null);
      out.tables.push(node);
      function key(nm, at, len){ if (seen[nm]) out.dupKeys.push({ key: nm, at: at, len: len, first: seen[nm] }); else seen[nm] = at; }
      while (!is('}')) {
        if (tk().t === 'eof') break;
        var k = tk();
        if (k.t === 'name' && toks[p + 1].v === '=' && toks[p + 1].t === 'op') {
          nx(); nx(); key(k.v, k.s, k.e - k.s);
          out.fieldRefs.push({ table: node, key: k.v, at: k.s, write: true });
          node.items.push({ key: k.v, at: k.s, value: expr() });
        } else if (is('[')) {
          nx(); var ke = expr(), kt = toks[p - 1]; want(']'); want('=');
          var v = expr();
          if (ke.op === 'str') { key(ke.v, ke.at, kt.e - ke.at); node.items.push({ key: ke.v, at: ke.at, value: v }); }
          else if (ke.op !== 'num') node.dyn = true; // { [k] = v }: không biết hết tên trường
        } else node.arr.push(expr());
        if (is(',') || is(';')) nx(); else break;
      }
      if (is('}')) node.end = nx().e; else node.end = tk().s;
      return node;
    }

    /**
     * <summary>Thân hàm: (tham số) khối end. selfOf = node của bảng khi khai báo bằng dấu ':' (tham số ngầm self).</summary>
     */
    function body(startTok, selfOf, nameStr){
      var f = { op: 'func', at: startTok.s, params: [], vararg: false, returns: [], method: !!selfOf, name: nameStr, doc: docAbove(src, L.comments, startTok.s) };
      var outer = fn, outerLoops = loops; fn = f; loops = [];
      var lp = want('(');
      var sc = open('function', lp.s);
      f.scope = sc;
      if (selfOf) f.selfSym = declare({ v: 'self', s: lp.s }, 'self', lp.s, { init: selfOf, implicit: true });
      var pars = [];
      while (!is(')')) {
        if (is('...')) { nx(); f.vararg = true; break; }
        pars.push(name());
        if (is(',')) nx(); else break;
      }
      want(')');
      pars.forEach(function(t, i){
        var ann = f.doc && f.doc.params[t.v];
        // fn + pi: hàm chứa tham số và vị trí (để suy kiểu theo ngữ cảnh: hàm truyền vào registerEvent, Trigger:setTriggerFunc...)
        f.params.push({ name: t.v, sym: declare(t, 'param', t.s, { ann: ann ? ann.type : null, desc: ann ? ann.desc : '', fn: f, pi: i }), ann: ann });
      });
      block();
      var end = closeEnd(startTok.v === 'function' ? startTok : { v: 'function', s: startTok.s, e: startTok.e });
      close(end);
      f.end = end; fn = outer; loops = outerLoops;
      out.funcs.push(f);
      return f;
    }
    //#endregion

    //#region [Statements]
    /** <summary>Giá trị thứ i của danh sách biểu thức (biểu thức cuối có thể trả nhiều giá trị).</summary> */
    function pick(list, i){
      if (!list || !list.length) return null;
      var last = list.length - 1;
      if (i < last) return list[i];
      return i === last ? (list[last].op === 'call' ? { op: 'pick', e: list[last], idx: 0 } : list[last]) : { op: 'pick', e: list[last], idx: i - last };
    }

    function addGlobal(nm, at, value, kind, doc){
      var g = out.globals[nm] = out.globals[nm] || [];
      g.push({ name: nm, at: at, node: value, kind: kind, doc: doc });
    }

    /** <summary>Gán vào một đích: tên cục bộ, tên toàn cục hoặc trường của bảng.</summary> */
    function assignTo(target, value, doc){
      if (target.op === 'name') {
        if (target.sym) { target.sym.assigns.push(value); target.sym.sets = (target.sym.sets || []).concat(target.at); }
        else addGlobal(target.name, target.at, value, 'var', doc);
      } else if (target.op === 'index' && target.key != null) {
        target.write = true;
        out.writes.push({ obj: target.obj, key: target.key, at: target.at, value: value, doc: doc });
      } else if (target.op === 'index' && !(target.keyNode && target.keyNode.op === 'num')) out.dynWrites.push({ obj: target.obj, at: target.at });
    }

    function closer(t){ return t.t === 'eof' || (t.t === 'kw' && (t.v === 'end' || t.v === 'else' || t.v === 'elseif' || t.v === 'until')); }

    /**
     * <summary>Một khối lệnh. Trả về cách khối kết thúc: 'r' (chắc chắn thoát hàm: return, error(), vòng lặp vô tận),
     * 'b' (chắc chắn thoát vòng lặp: break) hoặc null. Lệnh nằm sau chỗ đã thoát được ghi vào out.unreachable.</summary>
     */
    function block(){
      var ended = null, unr = null;
      while (true) {
        var t = tk();
        if (closer(t)) return ended;
        var before = p, f = null;
        if (ended && !unr) { unr = { s: t.s, e: t.e }; out.unreachable.push(unr); }
        try {
          if (is('return')) { ret(); f = 'r'; }
          else f = statement();
          // Lua 5.1: return và break phải là lệnh cuối của khối
          if (f && (t.v === 'return' || t.v === 'break') && t.t === 'kw' && !closer(tk())) {
            errors.push({ at: tk().s, len: tk().e - tk().s, msg: "'" + t.v + "' must be the last statement of a block", code: 'syntax', last: t.v });
            if (!unr) unr = { skip: true }; // đã báo lỗi, không báo thêm "không tới được"
          }
        } catch (e) {
          if (!e.tok) throw e;
          errors.push({ at: e.tok.s, len: e.tok.e - e.tok.s, msg: e.message });
          if (p === before) nx(); // luôn tiến ít nhất một token
        }
        if (unr && !unr.skip) unr.e = toks[p - 1].e;
        if (f && !ended) ended = f;
      }
    }

    function ret(){
      nx();
      var list = [];
      if (!(tk().t === 'eof' || is('end') || is('else') || is('elseif') || is('until') || is(';'))) list = exprList();
      if (is(';')) nx();
      if (fn) fn.returns.push(list); else out.fileReturn = list;
    }

    function cond(){ return expr(); }

    /** <summary>Một lệnh. Trả về như block(): 'r' | 'b' | null.</summary> */
    function statement(){
      var t = tk(), lp, r;
      if (is(';')) { nx(); return null; }
      if (t.t === 'kw') switch (t.v) {
        case 'break':
          nx();
          if (!loops.length) { errors.push({ at: t.s, len: t.e - t.s, msg: "'break' outside a loop", code: 'syntax' }); return null; }
          loops[loops.length - 1].brk = true;
          if (is(';')) nx();
          return 'b';
        case 'do': nx(); open('block', t.e); r = block(); close(closeEnd(t)); return r;
        case 'while': {
          nx(); var c = cond(), d = want('do'); open('block', d.e);
          loops.push(lp = { brk: false }); block(); loops.pop();
          close(closeEnd(t));
          return c.op === 'true' && !lp.brk ? 'r' : null; // while true do ... end không có break: không bao giờ ra
        }
        case 'repeat': {
          nx(); open('block', t.e);
          loops.push(lp = { brk: false }); r = block(); loops.pop();
          want('until'); var u = cond(); close(toks[p - 1].e);
          if (r === 'r') return 'r'; // thân chạy ít nhất một lần
          return (u.op === 'false' || u.op === 'nil') && !lp.brk ? 'r' : null;
        }
        case 'if': return ifStat();
        case 'for': return forStat();
        case 'function': funcStat(); return null;
        case 'local': localStat(); return null;
      }
      return exprStat();
    }

    function ifStat(){
      var it = nx(), all = [];
      cond(); var th = want('then');
      open('block', th.e); all.push(block());
      while (is('elseif')) { close(tk().s); nx(); cond(); th = want('then'); open('block', th.e); all.push(block()); }
      var hasElse = is('else');
      if (hasElse) { close(tk().s); var el = nx(); open('block', el.e); all.push(block()); }
      close(closeEnd(it));
      // Mọi nhánh (có else) đều thoát thì lệnh sau if không tới được
      if (!hasElse || all.some(function(x){ return !x; })) return null;
      return all.every(function(x){ return x === 'r'; }) ? 'r' : 'b';
    }

    function forStat(){
      var f = nx(), n1 = name();
      if (is('=')) {
        nx(); expr(); want(','); expr(); if (is(',')) { nx(); expr(); }
        var d = want('do');
        open('block', f.s);
        declare(n1, 'for', d.e, { init: { op: 'num', at: n1.s }, loopAt: f.s });
        loops.push({}); block(); loops.pop(); close(closeEnd(f));
        return null;
      }
      var names = [n1];
      while (is(',')) { nx(); names.push(name()); }
      want('in');
      var list = exprList(), d2 = want('do');
      open('block', f.s);
      names.forEach(function(nt, i){ declare(nt, 'for', d2.e, { init: { op: 'iter', src: list[0], idx: i, at: nt.s }, loopAt: f.s }); });
      loops.push({}); block(); loops.pop(); close(closeEnd(f));
      return null;
    }

    function funcStat(){
      var ft = nx(), doc = docAbove(src, L.comments, ft.s), first = name(), target = nameNode(first), path = first.v, selfOf = null;
      if (isG(target) && is('.') && toks[p + 1] && toks[p + 1].t === 'name') { nx(); var gk = name(); target = gName(gk.v, gk.s); path = gk.v; } // function _G.x()
      while (is('.') || is(':')) {
        var colon = nx().v === ':', k = name(), obj = target;
        path += (colon ? ':' : '.') + k.v;
        target = { op: 'index', obj: obj, key: k.v, at: k.s };
        out.fieldRefs.push({ obj: obj, key: k.v, at: k.s, node: target, method: colon });
        if (colon) { selfOf = obj; break; }
      }
      if (target.op === 'index') out.fieldRefs[out.fieldRefs.length - 1].fnDecl = true; // function A.b() / A:b(): khai báo hàm của bảng
      var f = body(ft, selfOf, path);
      f.doc = doc;
      assignTo(target, f, doc);
      if (target.op === 'name' && !target.sym) out.globals[target.name][out.globals[target.name].length - 1].kind = 'function';
    }

    function localStat(){
      var lt = nx(), doc = docAbove(src, L.comments, lt.s);
      if (is('function')) {
        nx();
        var nt = name(), sym = declare(nt, 'localfn', nt.s, { doc: doc });
        var f = body(lt, null, nt.v); f.doc = doc;
        sym.init = f;
        return;
      }
      var names = [name()];
      while (is(',')) { nx(); names.push(name()); }
      var list = null;
      if (is('=')) { nx(); list = exprList(); }
      var from = toks[p - 1].e;
      if (list) out.multi.push({ names: names.map(function(t){ return { name: t.v, at: t.s }; }), list: list, local: true });
      // local ok, value = f(): các biến nhận nhiều giá trị trả về của cùng một lời gọi (biến đầu giữ chỗ cho biến sau)
      var tail = list && list.length && /^(call|vararg)$/.test(list[list.length - 1].op) ? list.length - 1 : -1;
      names.forEach(function(nt, i){
        var s = declare(nt, 'local', from, { doc: doc, ann: doc && doc.type });
        if (tail >= 0 && i >= tail) s.multiAt = names[tail].s;
        s.init = pick(list, i);
        if (s.init && s.init.op === 'func' && !s.init.doc) s.init.doc = doc;
        if (s.init && s.init.op === 'func' && !s.init.name) s.init.name = nt.v;
      });
    }

    function exprStat(){
      var st = tk(), doc = docAbove(src, L.comments, st.s), e = suffixed();
      if (is('=') || is(',')) {
        var targets = [e];
        while (is(',')) { nx(); targets.push(suffixed()); }
        want('=');
        var list = exprList();
        out.multi.push({ names: targets.map(function(tg){ return { name: tg.op === 'name' ? tg.name : tg.key, at: tg.at }; }), list: list });
        targets.forEach(function(tg, i){
          var v = pick(list, i);
          if (v && v.op === 'func' && !v.name) v.name = tg.op === 'name' ? tg.name : tg.key;
          assignTo(tg, v, doc);
          if (v && v.op === 'func' && !v.doc) v.doc = doc;
        });
        return null;
      }
      if (e.op !== 'call') fail('syntax error near ' + (tk().v ? "'" + tk().v + "'" : 'end of file'));
      // error(...) (hàm chuẩn, không phải biến cục bộ cùng tên) dừng hàm đang chạy
      return e.fn.op === 'name' && !e.fn.sym && e.fn.name === 'error' && !e.method ? 'r' : null;
    }
    //#endregion

    block();
    while (tk().t !== 'eof') { // 'end' thừa ở cấp tệp
      errors.push({ at: tk().s, msg: "unexpected '" + tk().v + "'" });
      nx(); block();
    }
    root.e = src.length;
    return out;
  }
  //#endregion

  //#region [Queries]
  /** <summary>Phạm vi sâu nhất chứa offset.</summary> */
  function scopeAt(an, off){
    var sc = an.root;
    for (;;) {
      var kid = null;
      for (var i = 0; i < sc.kids.length; i++) { var k = sc.kids[i]; if (k.s <= off && off <= k.e) { kid = k; break; } }
      if (!kid) return sc;
      sc = kid;
    }
  }

  /** <summary>Các biến cục bộ thấy được tại offset; biến bị che (trùng tên, khai báo trong hơn) bị loại.</summary> */
  function visible(an, off){
    var seen = Object.create(null), out = [];
    for (var sc = scopeAt(an, off); sc; sc = sc.parent) {
      for (var i = sc.syms.length - 1; i >= 0; i--) {
        var s = sc.syms[i];
        if (s.from > off || seen[s.name]) continue;
        seen[s.name] = 1; out.push(s);
      }
    }
    return out;
  }

  /** <summary>Chỉ số token đầu tiên có s >= off (tìm nhị phân).</summary> */
  function tokenIndex(an, off){
    var t = an.tokens, lo = 0, hi = t.length - 1;
    while (lo < hi) { var mid = (lo + hi) >> 1; if (t[mid].s < off) lo = mid + 1; else hi = mid; }
    return lo;
  }

  /** <summary>Offset nằm trong chú thích hoặc chuỗi (không tính dấu mở/đóng).</summary> */
  function inCommentOrString(an, off){
    for (var i = 0; i < an.comments.length; i++) { var c = an.comments[i]; if (c.s < off && off <= c.e && (c.long ? off < c.e : true)) return 'comment'; if (c.s >= off) break; }
    var k = tokenIndex(an, off), t = an.tokens[k - 1];
    if (t && t.t === 'str' && t.s < off && (off < t.e || t.open)) return 'string';
    return null;
  }
  //#endregion

  S.luaParse = { KEYWORDS: KW, lex: lex, parse: parse, scopeAt: scopeAt, visible: visible, tokenIndex: tokenIndex, inCommentOrString: inCommentOrString, docAbove: docAbove };
})(window.Studio = window.Studio || {});
