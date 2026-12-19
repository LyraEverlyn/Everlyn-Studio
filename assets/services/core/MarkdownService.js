/**
 * <summary>
 * [Markdown] Vẽ Markdown thành HTML an toàn (README của công cụ ở Tool manager).
 * - Mọi chữ đều được escape trước; chỉ sinh ra các thẻ cố định (h1–h6, p, ul/ol/li, pre/code, blockquote, hr, table,
 *   strong, em, del, a, img). Không bao giờ chèn HTML thô của README.
 * - Liên kết: chỉ http(s) và mailto, mở tab mới (rel noopener). Ảnh: đường dẫn tương đối lấy từ opts.img
 *   (data URL do Worker gói kèm) hoặc https; còn lại bỏ.
 * - Hỗ trợ: tiêu đề #, đoạn, danh sách (lồng theo thụt lề), danh sách việc [ ] / [x], ``` code ```, > trích dẫn,
 *   --- kẻ ngang, bảng | a | b |, `code`, **đậm**, *nghiêng*, ~~gạch~~, [chữ](url), ![ảnh](src), &lt;https://…&gt;.
 * S.markdown.html(text, { img: { 'img/a.png': 'data:…' } }) → chuỗi HTML.
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';

  function esc(s){ return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  //#region [Inline]
  /** <summary>URL được phép cho liên kết / ảnh. → URL đã chuẩn hoá hoặc ''.</summary> */
  function safeUrl(u, opts, isImg){
    u = String(u || '').trim().replace(/^<|>$/g, '');
    if (isImg) {
      var p = u.replace(/^\.\//, ''), img = (opts && opts.img) || {};
      try { p = decodeURIComponent(p); } catch (e) {}
      if (img[p]) return img[p];
      return /^https:\/\//i.test(u) ? u : '';
    }
    if (/^(https?:\/\/|mailto:)/i.test(u)) return u;
    return '';
  }

  /** <summary>Chữ trong một dòng/đoạn → HTML. Code `…` được giữ chỗ trước để không bị xử lý tiếp.</summary> */
  function inline(src, opts){
    var keep = [];
    var hold = function(h){ keep.push(h); return '\u0000' + (keep.length - 1) + '\u0000'; };
    var s = String(src).replace(/(`+)([\s\S]*?[^`])\1(?!`)/g, function(_, q, c){ return hold('<code>' + esc(c.trim()) + '</code>'); });
    // Ảnh trước liên kết; [![ảnh](a)](b) vẫn chạy vì ảnh thành chỗ giữ
    s = s.replace(/!\[([^\]]*)\]\(\s*(<[^>]*>|[^)\s]+)(?:\s+"[^"]*")?\s*\)/g, function(m, alt, u){
      var url = safeUrl(u, opts, true);
      return url ? hold('<img src="' + esc(url) + '" alt="' + esc(alt) + '" loading="lazy">') : hold(esc(alt));
    });
    s = s.replace(/\[([^\]]+)\]\(\s*(<[^>]*>|[^)\s]+)(?:\s+"[^"]*")?\s*\)/g, function(m, txt, u){
      var url = safeUrl(u, opts, false);
      return hold(url ? '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + inline(txt, opts) + '</a>' : inline(txt, opts));
    });
    s = s.replace(/<(https?:\/\/[^\s>]+)>/g, function(m, u){ return hold('<a href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' + esc(u) + '</a>'); });
    s = esc(s)
      .replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<strong>$1</strong>')
      .replace(/__(?=\S)([\s\S]*?\S)__/g, '<strong>$1</strong>')
      .replace(/(^|[^*\w])\*(?=\S)([\s\S]*?\S)\*(?!\*)/g, '$1<em>$2</em>')
      .replace(/(^|[^_\w])_(?=\S)([\s\S]*?\S)_(?![_\w])/g, '$1<em>$2</em>')
      .replace(/~~(?=\S)([\s\S]*?\S)~~/g, '<del>$1</del>')
      .replace(/ {2,}\n|\\\n/g, '<br>');
    return s.replace(/\u0000(\d+)\u0000/g, function(_, i){ return keep[+i]; });
  }
  //#endregion

  //#region [Blocks]
  function cells(row){ return row.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(function(c){ return c.trim().replace(/\\\|/g, '|'); }); }

  function render(text, opts){
    var lines = String(text || '').replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n'), out = [], i = 0;
    var isBreak = function(l){ return /^\s{0,3}(#{1,6}\s|```|~~~|>|([-*_])(\s*\2){2,}\s*$)/.test(l) || LIST.test(l); };
    var LIST = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
    while (i < lines.length) {
      var l = lines[i], m;
      if (!l.trim()) { i++; continue; }
      // ``` khối code
      if ((m = /^\s{0,3}(```|~~~)\s*([\w+-]*)/.exec(l))) {
        var fence = m[1], code = [];
        i++;
        while (i < lines.length && lines[i].trim().indexOf(fence) !== 0) code.push(lines[i++]);
        i++;
        out.push('<pre><code' + (m[2] ? ' data-lang="' + esc(m[2]) + '"' : '') + '>' + esc(code.join('\n')) + '</code></pre>');
        continue;
      }
      if ((m = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(l))) { var n = m[1].length; out.push('<h' + n + '>' + inline(m[2], opts) + '</h' + n + '>'); i++; continue; }
      if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(l)) { out.push('<hr>'); i++; continue; }
      if (/^\s{0,3}>/.test(l)) {
        var q = [];
        while (i < lines.length && lines[i].trim() && /^\s{0,3}>/.test(lines[i])) q.push(lines[i++].replace(/^\s{0,3}>\s?/, ''));
        out.push('<blockquote>' + render(q.join('\n'), opts) + '</blockquote>');
        continue;
      }
      // Bảng: dòng tiêu đề + dòng |---|---|
      if (l.indexOf('|') >= 0 && i + 1 < lines.length && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(lines[i + 1])) {
        var head = cells(l), al = cells(lines[i + 1]).map(function(c){ return /^:-+:$/.test(c) ? 'center' : /-:$/.test(c) ? 'right' : ''; });
        var td = function(tag, c, k){ return '<' + tag + (al[k] ? ' style="text-align:' + al[k] + '"' : '') + '>' + inline(c, opts) + '</' + tag + '>'; };
        var rows = [];
        i += 2;
        while (i < lines.length && lines[i].trim() && lines[i].indexOf('|') >= 0) rows.push(cells(lines[i++]));
        out.push('<div class="md-table"><table><thead><tr>' + head.map(function(c, k){ return td('th', c, k); }).join('') + '</tr></thead><tbody>' +
          rows.map(function(r){ return '<tr>' + head.map(function(_, k){ return td('td', r[k] || '', k); }).join('') + '</tr>'; }).join('') + '</tbody></table></div>');
        continue;
      }
      if (LIST.test(l)) {
        // Gom cả khối danh sách (kể cả dòng tiếp nối thụt lề), rồi dựng cây theo thụt lề
        var block = [];
        while (i < lines.length) {
          var x = lines[i];
          if (!x.trim()) { if (i + 1 < lines.length && (LIST.test(lines[i + 1]) || /^\s{2,}\S/.test(lines[i + 1]))) { i++; continue; } break; }
          if (!LIST.test(x) && !/^\s+\S/.test(x) && block.length && isBreak(x)) break;
          if (!LIST.test(x) && !/^\s/.test(x) && !block.length) break;
          block.push(x); i++;
        }
        out.push(list(block, opts));
        continue;
      }
      var para = [];
      while (i < lines.length && lines[i].trim() && !(para.length && isBreak(lines[i])) && !(para.length && lines[i].indexOf('|') >= 0 && i + 1 < lines.length && /^\s*\|?\s*:?-+:?/.test(lines[i + 1]))) para.push(lines[i++]);
      out.push('<p>' + inline(para.join('\n').trim(), opts) + '</p>');
    }
    return out.join('\n');
  }

  /** <summary>Khối danh sách → &lt;ul&gt;/&lt;ol&gt; lồng nhau theo độ thụt lề.</summary> */
  function list(block, opts){
    var LIST = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/, items = [];
    block.forEach(function(l){
      var m = LIST.exec(l);
      if (m) items.push({ ind: m[1].length, ord: /\d/.test(m[2]), start: parseInt(m[2], 10), txt: [m[3]] });
      else if (items.length) items[items.length - 1].txt.push(l.trim());
    });
    var pos = 0;
    function build(ind){
      var first = items[pos], ord = first.ord, h = '';
      while (pos < items.length && items[pos].ind >= ind && !(items[pos].ind === ind && items[pos].ord !== ord)) {
        var it = items[pos++], body = it.txt.join('\n'), cb = /^\[( |x|X)\]\s+/.exec(body);
        if (cb) body = body.slice(cb[0].length);
        var sub = pos < items.length && items[pos].ind > it.ind ? build(items[pos].ind) : '';
        h += '<li' + (cb ? ' class="md-task"' : '') + '>' + (cb ? '<i class="' + (cb[1] !== ' ' ? 'fa-solid fa-square-check on' : 'fa-regular fa-square') + '" aria-hidden="true"></i>' : '') + inline(body, opts) + sub + '</li>';
      }
      return ord ? '<ol' + (first.start > 1 ? ' start="' + first.start + '"' : '') + '>' + h + '</ol>' : '<ul>' + h + '</ul>';
    }
    var html = '';
    while (pos < items.length) html += build(items[pos].ind);
    return html;
  }
  //#endregion

  S.markdown = {
    /** <summary>Markdown → HTML an toàn. opts.img: { 'đường/dẫn.png': 'data:image/…' } cho ảnh tương đối.</summary> */
    html: function(text, opts){ return render(text, opts || {}); },
    inline: function(text, opts){ return inline(text, opts || {}); }
  };
})(window.Studio = window.Studio || {});
