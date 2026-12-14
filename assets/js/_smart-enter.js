/**
 * <summary>
 * [Smart Enter] Phím Enter hiểu Lua, mỗi phần bật/tắt riêng trong Editor settings › Features › Typing:
 * - autoEnd: Enter ở cuối một câu lệnh mở khối đã gõ xong (if ... then, for ... do, while ... do, do,
 *   function f(...), function(...), repeat) mà khối đó chưa có "end" (hoặc "until") thì tự thêm dòng đóng khối
 *   ngay bên dưới và đưa con trỏ vào giữa, thụt vào một nấc. Phần còn lại của dòng (ví dụ ")" của pcall(function() ... ))
 *   được đưa xuống sau "end". Khối đã có "end" (hoặc sau else / elseif ... then) thì chỉ thụt vào một nấc.
 * - tableComma: Enter ngay sau một phần tử của bảng { ... } chưa có dấu phẩy thì tự thêm "," trước khi xuống dòng,
 *   chỉ khi bảng đó đóng đúng (có "}" khớp phía sau) và phần tử đã viết xong (không kết thúc bằng toán tử, "=", ",").
 * Cách nhận biết khối chưa đóng: đếm khối của cả tệp (bỏ qua chuỗi và chú thích) còn khối mở ở cuối tệp,
 * và dòng có code tiếp theo không thụt sâu hơn dòng hiện tại (chưa có thân khối) cũng không phải end/else của chính khối này.
 * Các trường hợp khác (khung gợi ý đang mở, nhiều con trỏ, có vùng chọn, trong chuỗi) giữ nguyên Enter của Monaco.
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';

  //#region [Helpers]
  var lexed = new WeakMap(); // model → { v: versionId, L: kết quả lex }

  /** <summary>Token của model (nhớ theo phiên bản).</summary> */
  function lexOf(m){
    var c = lexed.get(m), v = m.getVersionId();
    if (c && c.v === v) return c.L;
    var L = S.luaParse.lex(m.getValue());
    lexed.set(m, { v: v, L: L });
    return L;
  }
  function isLua(m){ return !!m && m.getLanguageId() === 'lua'; }
  function kw(t, v){ return t && t.t === 'kw' && t.v === v; }
  function op(t, v){ return t && t.t === 'op' && t.v === v; }
  var OPEN = { '(': ')', '[': ']', '{': '}' };
  var CLOSE = { ')': '(', ']': '[', '}': '{' };

  /**
   * <summary>Chạy qua các token [a, b) và giữ ngăn xếp khối + ngoặc đang mở.
   * Phần tử: { k: 'function'|'if'|'for'|'while'|'do'|'repeat'|'('|'['|'{', i: chỉ số token mở, wantDo: for/while chưa gặp do }.</summary>
   */
  function walk(toks, a, b, stack){
    stack = stack || [];
    for (var i = a; i < b; i++) {
      var t = toks[i], top = stack[stack.length - 1];
      if (t.t === 'kw') {
        if (t.v === 'function' || t.v === 'if' || t.v === 'repeat') stack.push({ k: t.v, i: i });
        else if (t.v === 'for' || t.v === 'while') stack.push({ k: t.v, i: i, wantDo: true });
        else if (t.v === 'do') { if (top && top.wantDo) top.wantDo = false; else stack.push({ k: 'do', i: i }); }
        else if (t.v === 'end') { popTo(stack, function(x){ return x.k !== 'repeat' && !OPEN[x.k]; }); }
        else if (t.v === 'until') { popTo(stack, function(x){ return x.k === 'repeat'; }); }
      } else if (t.t === 'op') {
        if (OPEN[t.v]) stack.push({ k: t.v, i: i });
        else if (CLOSE[t.v]) closeBracket(stack, t.v);
      }
    }
    return stack;
  }
  /** <summary>Ngoặc đóng: chỉ đóng ngoặc mở khớp nằm trên mọi khối đang mở; gặp khối trước (function(... chưa end) thì bỏ qua.</summary> */
  function closeBracket(stack, v){
    for (var j = stack.length - 1; j >= 0; j--) {
      if (stack[j].k === CLOSE[v]) { stack.length = j; return; }
      if (!OPEN[stack[j].k]) return;
    }
  }
  /** <summary>end/until: đóng khối gần nhất khớp; ngoặc mở dở bên trong khối đó bỏ luôn (code đang gõ dở).</summary> */
  function popTo(stack, ok){
    for (var j = stack.length - 1; j >= 0; j--) if (ok(stack[j])) { stack.length = j; return true; }
    return false;
  }

  /** <summary>Bề rộng thụt đầu dòng tính theo cột (tab nhảy tới bội số tabSize).</summary> */
  function indentOf(text, tab){
    var w = 0;
    for (var i = 0; i < text.length; i++) { var c = text[i]; if (c === ' ') w++; else if (c === '\t') w += tab - (w % tab); else return w; }
    return -1; // dòng trống
  }
  //#endregion

  //#region [Logic]
  /**
   * <summary>Quyết định việc cần làm khi Enter tại con trỏ.</summary>
   * <returns>null (Enter thường) | { comma: offset } | { indent: true, close: 'end'|'until'|null }</returns>
   */
  function plan(m, pos){
    var L = lexOf(m), toks = L.tokens, off = m.getOffsetAt(pos);
    var where = S.luaParse.inCommentOrString(L, off);
    if (where === 'string') return null;
    var line = m.getLineContent(pos.lineNumber), lineStart = off - (pos.column - 1);
    var k = S.luaParse.tokenIndex(L, off); // token đầu tiên bắt đầu từ con trỏ trở đi
    var last = toks[k - 1];
    if (!last || last.e > off || last.s < lineStart) return null; // token cuối trước con trỏ phải nằm trên dòng này
    // Phần sau con trỏ trên cùng dòng (bỏ chú thích): chỉ cho phép ngoặc đóng / dấu phân cách
    var rest = line.slice(pos.column - 1);
    if (where !== 'comment' && !/^[\s)\]},;]*(--.*)?$/.test(rest) && !/^\s*(end|until)\b/.test(rest)) return null;
    // Token của dòng này trước con trỏ
    var first = k - 1;
    while (first > 0 && toks[first - 1].s >= lineStart) first--;
    var auto = S.settings.get('autoEnd') !== false;

    // 1) Đầu khối
    if (auto) {
      var local = walk(toks, first, k), top = local[local.length - 1];
      var head = null;
      if (kw(last, 'then')) {
        if (top && top.k === 'if') head = 'end';
        else if (kw(toks[first], 'elseif')) head = 'mid';
      } else if (kw(last, 'do')) {
        if (top && (top.k === 'do' || top.k === 'for' || top.k === 'while')) head = 'end';
      } else if (kw(last, 'repeat')) {
        if (top && top.k === 'repeat') head = 'until';
      } else if (kw(last, 'else')) {
        if (kw(toks[first], 'else') && first === k - 1) head = 'mid';
      } else if (op(last, ')') && top && top.k === 'function' && fnHeaderEnds(toks, top.i, k - 1)) head = 'end';
      if (head) {
        if (head === 'mid' || /^\s*(end|until)\b/.test(rest)) return { indent: true, close: null };
        return { indent: true, close: needsClose(m, L, toks, pos, line, head) ? head : null };
      }
    }

    // 2) Phần tử bảng thiếu dấu phẩy
    if (S.settings.get('tableComma') !== false && where !== 'comment' && /^\s*(}.*)?$/.test(rest)) {
      if (!valueEnd(last)) return null;
      var st = walk(toks, 0, k), box = st[st.length - 1];
      if (!box || box.k !== '{' || box.i === k - 1) return null;
      if (!closes(toks, k)) return null; // bảng chưa đóng đúng: không đoán
      if (op(toks[k], ',') || op(toks[k], ';')) return null;
      return { comma: last.e };
    }
    return null;
  }

  /** <summary>Token kết thúc một giá trị (phần tử bảng đã viết xong).</summary> */
  function valueEnd(t){
    if (!t) return false;
    if (t.t === 'name' || t.t === 'num' || t.t === 'str') return true;
    if (t.t === 'kw') return t.v === 'true' || t.v === 'false' || t.v === 'nil' || t.v === 'end';
    return t.t === 'op' && (t.v === ')' || t.v === ']' || t.v === '}' || t.v === '...');
  }

  /** <summary>Từ token "function" (fi) tới ")" (ci) đúng là phần đầu hàm: function [tên[.tên][:tên]] ( tham số ).</summary> */
  function fnHeaderEnds(toks, fi, ci){
    var i = fi + 1;
    if (toks[i] && toks[i].t === 'name') {
      i++;
      while (op(toks[i], '.') || op(toks[i], ':')) { if (!toks[i + 1] || toks[i + 1].t !== 'name') return false; i += 2; }
    }
    if (!op(toks[i], '(')) return false;
    for (i++; i < ci; i++) { var t = toks[i]; if (!(t.t === 'name' || op(t, ',') || op(t, '...'))) return false; }
    return i === ci;
  }

  /** <summary>Từ token from trở đi có "}" đóng cái ngoặc nhọn đang chứa con trỏ (bảng đã đóng đúng).</summary> */
  function closes(toks, from){
    var d = 0; // độ sâu khối/ngoặc mở thêm sau con trỏ
    for (var j = from; j < toks.length; j++) {
      var t = toks[j];
      if (t.t === 'op' && OPEN[t.v]) d++;
      else if (t.t === 'kw' && (t.v === 'function' || t.v === 'if' || t.v === 'repeat' || t.v === 'while' || (t.v === 'do' && !afterLoop(toks, j)) || t.v === 'for')) d++;
      else if (t.t === 'kw' && (t.v === 'end' || t.v === 'until')) { d--; if (d < 0) return false; }
      else if (t.t === 'op' && CLOSE[t.v]) { d--; if (d < 0) return t.v === '}'; }
    }
    return false;
  }
  /** <summary>"do" thuộc một for/while đứng trước nó (không mở khối mới).</summary> */
  function afterLoop(toks, j){
    var d = 0;
    for (var i = j - 1; i >= 0; i--) {
      var t = toks[i];
      if (t.t === 'op' && CLOSE[t.v]) d++;
      else if (t.t === 'op' && OPEN[t.v]) { if (!d) return false; d--; }
      else if (!d && t.t === 'kw') {
        if (t.v === 'for' || t.v === 'while') return true;
        if (t.v !== 'in' && t.v !== 'and' && t.v !== 'or' && t.v !== 'not' && t.v !== 'nil' && t.v !== 'true' && t.v !== 'false' && t.v !== 'function' && t.v !== 'end') return false;
      }
    }
    return false;
  }

  /**
   * <summary>Khối vừa mở trên dòng này chưa có dòng đóng: cả tệp còn khối chưa đóng và dòng có code tiếp theo
   * không thụt sâu hơn (chưa có thân), cũng không phải end/until/else/elseif cùng mức thụt.</summary>
   */
  function needsClose(m, L, toks, pos, line, head){
    var open = walk(toks, 0, toks.length - 1).filter(function(x){ return !OPEN[x.k]; });
    if (!open.length) return false;
    var tab = m.getOptions().tabSize, me = indentOf(line, tab), n = m.getLineCount();
    for (var ln = pos.lineNumber + 1; ln <= n; ln++) {
      var txt = m.getLineContent(ln), w = indentOf(txt, tab);
      if (w < 0) continue;
      if (w > me) return false;
      if (w === me && (head === 'until' ? /^\s*until\b/ : /^\s*(end|else|elseif)\b/).test(txt)) return false;
      return true;
    }
    return true;
  }
  //#endregion

  //#region [Editor]
  /** <summary>Một nấc thụt theo tùy chọn của tệp (dấu cách / tab).</summary> */
  function unitOf(m){ var o = m.getOptions(); return o.insertSpaces ? ' '.repeat(o.indentSize || o.tabSize) : '\t'; }

  /** <summary>Enter thường của Monaco (giữ thụt dòng, ngoặc...).</summary> */
  function plain(ed){ ed.trigger('keyboard', 'type', { text: '\n' }); }

  /** <summary>Xử lý Enter cho một editor.</summary> */
  function enter(ed){
    var m = ed.getModel(), sels = ed.getSelections();
    if (!isLua(m) || !sels || sels.length !== 1 || !sels[0].isEmpty()) return plain(ed);
    var pos = ed.getPosition(), p = null;
    try { p = plan(m, pos); } catch (e) { p = null; }
    if (!p) return plain(ed);
    if (p.comma != null) {
      var q = m.getPositionAt(p.comma);
      ed.pushUndoStop();
      ed.executeEdits('everlyn.tableComma', [{ range: new monaco.Range(q.lineNumber, q.column, q.lineNumber, q.column), text: ',' }]);
      return plain(ed);
    }
    var line = m.getLineContent(pos.lineNumber), ind = /^[ \t]*/.exec(line)[0], unit = unitOf(m);
    var rest = line.slice(pos.column - 1).replace(/^[ \t]+/, '');
    var head = line.slice(0, pos.column - 1).replace(/[ \t]+$/, ''); // bỏ dấu cách thừa cuối dòng đầu khối
    var body = ind + unit, text;
    if (p.close) text = '\n' + body + '\n' + ind + p.close + (p.close === 'until' ? ' ' : '') + rest;
    else if (/^(end|until)\b/.test(rest)) text = '\n' + body + '\n' + ind + rest;
    else text = '\n' + body + rest;
    ed.pushUndoStop();
    ed.executeEdits('everlyn.smartEnter', [{ range: new monaco.Range(pos.lineNumber, head.length + 1, pos.lineNumber, line.length + 1), text: text }],
      [new monaco.Selection(pos.lineNumber + 1, body.length + 1, pos.lineNumber + 1, body.length + 1)]);
    ed.pushUndoStop();
    ed.revealPosition(ed.getPosition());
  }

  /** <summary>Gắn Enter thông minh cho một editor (gọi một lần khi tạo editor).</summary> */
  function attach(ed){
    ed.addAction({
      id: 'everlyn.smartEnter', label: 'Smart Enter', keybindings: [monaco.KeyCode.Enter],
      precondition: 'editorTextFocus && !editorReadonly && !suggestWidgetVisible && !renameInputVisible && !findInputFocussed && !referenceSearchVisible',
      run: function(e){ enter(e); }
    });
  }
  //#endregion

  S.smartEnter = { attach: attach, plan: plan };
})(window.Studio = window.Studio || {});
