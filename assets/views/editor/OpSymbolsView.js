/**
 * <summary>
 * [Op symbols] Hai tiện ích khi gõ toán tử Lua, mỗi cái bật/tắt riêng trong Editor settings › Editor:
 * - Vẽ toán tử nhiều ký tự thành ký hiệu dễ nhìn (ý tưởng từ Fira Code): == ~= <= >= ::
 *   .. và ... (chấm giữa dòng) chỉ vẽ khi bật thêm opDots (mặc định tắt: người dùng muốn dấu chấm bình thường).
 *   Chỉ là phần hiển thị: tệp vẫn giữ nguyên chữ gốc (sao chép, lưu, tìm kiếm đều thấy ~=, <=...), mọi font đều dùng được.
 *   Cách làm: decoration của Monaco làm chữ gốc trong suốt (vẫn giữ đúng bề rộng cột) rồi vẽ ký hiệu đè lên bằng ::after (CSS).
 *   Con trỏ hoặc vùng chọn chạm vào toán tử thì hiện lại chữ gốc để dễ sửa.
 * - Tự sửa toán tử gõ ngược: => thành >=, =< thành <= (chỉ khi gõ, không đụng chuỗi và chú thích; Ctrl+Z trả lại như vừa gõ).
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';

  //#region [Data]
  /** <summary>Toán tử → hậu tố class CSS (ký hiệu vẽ ở OpSymbolsView.css).</summary> */
  var CLS = { '==': 'eq', '~=': 'ne', '<=': 'le', '>=': 'ge', '..': 'cat', '...': 'va', '::': 'dc' };
  /** <summary>Toán tử gõ ngược → toán tử đúng.</summary> */
  /** <summary>Toán tử chỉ vẽ khi bật opDots.</summary> */
  var DOTS = { '..': 1, '...': 1 };
  var FIX = { '>': '>=', '<': '<=' };
  var MARGIN = 80; // số dòng vẽ thêm phía trên / dưới vùng đang thấy (cuộn nhanh không thấy chữ gốc)
  var lexed = new WeakMap(); // model → { v: versionId, L: kết quả lex }
  var eds = [];
  //#endregion

  //#region [Helpers]
  /** <summary>Token của model (nhớ theo phiên bản để nhiều editor cùng một tệp không lex lại).</summary> */
  function lexOf(m){
    var c = lexed.get(m), v = m.getVersionId();
    if (c && c.v === v) return c.L;
    var L = S.luaParse.lex(m.getValue());
    lexed.set(m, { v: v, L: L });
    return L;
  }
  function isLua(m){ return !!m && m.getLanguageId() === 'lua'; }
  //#endregion

  //#region [Symbols] Vẽ toán tử thành ký hiệu
  /** <summary>Gắn phần vẽ ký hiệu + tự sửa toán tử cho một editor (gọi một lần khi tạo editor).</summary> */
  function attach(ed){
    var col = ed.createDecorationsCollection(), raf = 0;
    var me = { ed: ed, update: schedule };
    eds.push(me);

    function schedule(){ if (!raf) raf = requestAnimationFrame(update); }

    /** <summary>Tính lại decoration cho phần đang thấy của tệp.</summary> */
    function update(){
      raf = 0;
      var m = ed.getModel();
      if (!isLua(m) || !S.settings.get('opSymbols')) { col.clear(); return; }
      var L = lexOf(m), toks = L.tokens, vr = ed.getVisibleRanges(), list = [];
      if (!vr.length) { col.clear(); return; }
      var l0 = Math.max(1, vr[0].startLineNumber - MARGIN), l1 = Math.min(m.getLineCount(), vr[vr.length - 1].endLineNumber + MARGIN);
      var a = m.getOffsetAt({ lineNumber: l0, column: 1 }), b = m.getOffsetAt({ lineNumber: l1, column: m.getLineMaxColumn(l1) });
      // Con trỏ / vùng chọn chạm toán tử nào thì để chữ gốc
      var sels = (ed.getSelections() || []).map(function(s){ return [m.getOffsetAt(s.getStartPosition()), m.getOffsetAt(s.getEndPosition())]; });
      var dots = !!S.settings.get('opDots');
      var k = S.luaParse.tokenIndex({ tokens: toks }, a);
      for (; k < toks.length && toks[k].s <= b; k++) {
        var t = toks[k];
        if (t.t !== 'op' || !CLS[t.v] || (DOTS[t.v] && !dots)) continue;
        if (sels.some(function(x){ return x[0] <= t.e && x[1] >= t.s; })) continue;
        var p = m.getPositionAt(t.s), q = m.getPositionAt(t.e);
        list.push({ range: new monaco.Range(p.lineNumber, p.column, q.lineNumber, q.column), options: { inlineClassName: 'ops-sym ops-' + CLS[t.v] } });
      }
      col.set(list);
    }

    ed.onDidChangeModel(schedule);
    ed.onDidChangeModelLanguage(schedule);
    ed.onDidChangeModelContent(function(e){ schedule(); fixTyped(ed, e); });
    ed.onDidChangeCursorSelection(schedule);
    ed.onDidScrollChange(function(e){ if (e.scrollTopChanged) schedule(); });
    ed.onDidDispose(function(){ var i = eds.indexOf(me); if (i >= 0) eds.splice(i, 1); });
    schedule();
  }
  //#endregion

  //#region [Fix] Tự sửa => và =<
  /**
   * <summary>Vừa gõ '>' hoặc '<' ngay sau '=' (không phải ==, ~=, <=, >=) ngoài chuỗi/chú thích → đổi thành >= / <=.
   * Chỉ editor đang được gõ (có focus) mới sửa, để hai nhóm cùng mở một tệp không sửa hai lần.</summary>
   */
  function fixTyped(ed, e){
    if (!S.settings.get('fixOps') || e.isUndoing || e.isRedoing || e.isFlush || !ed.hasTextFocus()) return;
    var m = ed.getModel();
    if (!isLua(m) || !e.changes.length) return;
    var hits = [];
    e.changes.forEach(function(c){
      if (c.rangeLength !== 0 || !FIX[c.text]) return;
      var at = c.rangeOffset, val = m.getValue();
      if (val.charAt(at - 1) !== '=' || /[=~<>]/.test(val.charAt(at - 2))) return;
      hits.push(at - 1);
    });
    if (!hits.length) return;
    // Sửa ngay sau khi Monaco xử lý xong lần gõ này (không được sửa model trong lúc nó đang báo thay đổi)
    setTimeout(function(){
      if (ed.getModel() !== m) return;
      var val = m.getValue(), L = lexOf(m), edits = [];
      hits.forEach(function(at){
        var ch = val.charAt(at + 1);
        if (val.charAt(at) !== '=' || !FIX[ch] || S.luaParse.inCommentOrString(L, at + 1)) return;
        var p = m.getPositionAt(at), q = m.getPositionAt(at + 2);
        edits.push({ range: new monaco.Range(p.lineNumber, p.column, q.lineNumber, q.column), text: FIX[ch] });
      });
      if (!edits.length) return;
      var sels = ed.getSelections();
      ed.pushUndoStop(); // Ctrl+Z bỏ phần tự sửa, giữ đúng chữ vừa gõ
      ed.executeEdits('everlyn.fixOps', edits, sels);
      ed.pushUndoStop();
    }, 0);
  }
  //#endregion

  // Bật/tắt trong cài đặt: vẽ lại mọi editor
  S.settings.on(function(k){ if (k === 'opSymbols' || k === 'opDots') eds.forEach(function(x){ x.update(); }); });

  S.opSymbols = { attach: attach, CLS: CLS };
})(window.Studio = window.Studio || {});
