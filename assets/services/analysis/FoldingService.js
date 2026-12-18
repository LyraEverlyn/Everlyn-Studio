/**
 * <summary>
 * [Folding] Thu gọn code Lua trong Monaco:
 * - Vùng đặt tên: --#region Tên … --#endregion (chấp nhận cả --region / --endregion), lồng nhau được.
 * - Khối chú thích mô tả: nhiều dòng --- liền nhau (summary, ---@param, ---@return) và chú thích dài --[[ … ]].
 * - Thân function, if / elseif / else (từng nhánh), for, while, do, repeat … until, bảng { } nhiều dòng.
 * Dòng đóng (end, until, }) luôn hiện khi thu gọn. Gập/mở tất cả: menu View hoặc Ctrl+K Ctrl+0 / Ctrl+K Ctrl+J.
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';
  var P = S.luaParse;
  var RE_OPEN = /^--\s*#?region\b/, RE_CLOSE = /^--\s*#?endregion\b/;

  /**
   * <summary>Các vùng thu gọn của một văn bản Lua (dòng đếm từ 1).</summary>
   * <returns>[{ start, end, kind: 'region'|'comment'|undefined }]</returns>
   */
  function ranges(src){
    var L = P.lex(src), toks = L.tokens, out = [], lineStarts = [0];
    for (var i = src.indexOf('\n'); i >= 0; i = src.indexOf('\n', i + 1)) lineStarts.push(i + 1);
    function line(at){ var lo = 0, hi = lineStarts.length - 1; while (lo < hi) { var m = (lo + hi + 1) >> 1; if (lineStarts[m] <= at) lo = m; else hi = m - 1; } return lo + 1; }
    function add(a, b, kind){ if (b > a) out.push({ start: a, end: b, kind: kind }); }

    //#region Chú thích: region, khối ---, chú thích dài
    var regions = [], doc = null;
    L.comments.forEach(function(c){
      var ln = line(c.s), own = !/\S/.test(src.slice(lineStarts[ln - 1], c.s)); // chú thích đứng riêng một dòng
      if (own && RE_OPEN.test(c.text)) regions.push(ln);
      else if (own && RE_CLOSE.test(c.text)) { if (regions.length) add(regions.pop(), ln, 'region'); }
      if (c.long) add(ln, line(c.e - 1), 'comment');
      if (own && !c.long && /^---(?!-)/.test(c.text)) {
        if (doc && doc.last === ln - 1) doc.last = ln; else { if (doc) add(doc.first, doc.last, 'comment'); doc = { first: ln, last: ln }; }
      }
    });
    if (doc) add(doc.first, doc.last, 'comment');
    //#endregion

    //#region Khối lệnh: chồng các từ mở, gặp end/until/} thì đóng
    var stack = [], headerDo = 0;
    function kw(t, v){ return (t.t === 'kw' || t.t === 'op') && t.v === v; }
    function close(t){ var o = stack.pop(); if (o) add(o.line, line(t.s) - 1); }
    toks.forEach(function(t){
      if (t.t !== 'kw' && t.t !== 'op') return;
      switch (t.v) {
        case 'function': case 'if': case 'repeat': case '{': stack.push({ line: line(t.s), v: t.v }); break;
        case 'while': case 'for': stack.push({ line: line(t.s), v: t.v }); headerDo++; break;
        case 'do': if (headerDo) headerDo--; else stack.push({ line: line(t.s), v: 'do' }); break;
        case 'elseif': case 'else': {
          // Mỗi nhánh thu gọn riêng: đóng nhánh trước, mở nhánh mới ở dòng này
          var top = stack[stack.length - 1];
          if (top && top.v === 'if') { add(top.line, line(t.s) - 1); top.line = line(t.s); }
          break;
        }
        case 'end': case 'until': case '}': close(t); break;
      }
    });
    //#endregion
    return out;
  }

  var installed = false;
  /** <summary>Đăng ký provider với Monaco (một lần; gọi từ S.scopes.install).</summary> */
  function install(){
    if (installed) return;
    installed = true;
    var K = monaco.languages.FoldingRangeKind;
    monaco.languages.registerFoldingRangeProvider('lua', {
      provideFoldingRanges: function(model){
        try {
          return ranges(model.getValue()).map(function(r){
            return { start: r.start, end: r.end, kind: r.kind === 'region' ? K.Region : r.kind === 'comment' ? K.Comment : undefined };
          });
        } catch (e) { console.warn('[folding]', e); return []; }
      }
    });
  }

  S.folding = { ranges: ranges, install: install };
})(window.Studio = window.Studio || {});
