/**
 * <summary>
 * [Code tools] Biến đổi đoạn code đang bôi đen (không bôi đen = cả tệp), mở từ menu chuột phải của editor:
 * - Beautify: "Chỉ thụt lề lại" (giữ nguyên từng dòng, chỉ tính lại thụt lề theo khối) hoặc "Định dạng đầy đủ" (thêm dấu cách chuẩn giữa các token).
 * - Minify: "Nhẹ" (bỏ chú thích + khoảng trắng thừa, giữ xuống dòng), "Một dòng", "Một dòng + rút gọn tên local" (đổi tên biến cục bộ an toàn theo phạm vi).
 * - Reformat: đổi kiểu dấu nháy chuỗi, bỏ dấu ";" thừa, bỏ chú thích, căn thẳng cột cho bảng nhiều dòng cùng dạng (số căn phải).
 * Mọi biến đổi làm trên token của S.luaParse.lex (chuỗi, số, chú thích dài giữ nguyên từng ký tự), xem trước trong hộp, Ctrl+Z hoàn tác.
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';
  var esc = S.ui ? S.ui.esc : null, t = S.i18n ? S.i18n.t : function(s){ return s; };
  var PREF = 'codeTools';
  var OPEN = { 'function': 1, 'do': 1, 'then': 1, 'repeat': 1, '{': 1, '(': 1, '[': 1 };
  var CLOSE = { 'end': 1, 'until': 1, '}': 1, ')': 1, ']': 1 };
  var BINOP = { '=': 1, '==': 1, '~=': 1, '<': 1, '>': 1, '<=': 1, '>=': 1, '+': 1, '-': 1, '*': 1, '/': 1, '%': 1, '^': 1, '..': 1, 'and': 1, 'or': 1 };
  var VALUE_KW = { 'nil': 1, 'true': 1, 'false': 1, 'end': 1 };

  //#region [Tokens] Token + chú thích theo thứ tự, kèm số dòng
  /**
   * <summary>Tách đoạn code thành dãy mục (token hoặc chú thích) theo thứ tự. Lỗi tách token (chuỗi chưa đóng...) thì ném lỗi.</summary>
   * <returns>[{ s, e, text, t: 'name'|'kw'|'num'|'str'|'op'|'comment', v, nl: số lần xuống dòng ngay trước mục }]</returns>
   */
  function items(src){
    var L = S.luaParse.lex(src);
    if (L.errors.length) { var er = new Error('The code has an unfinished string or comment, so it can not be transformed safely.'); er.user = true; throw er; }
    var list = L.tokens.filter(function(k){ return k.t !== 'eof'; }).map(function(k){ return { s: k.s, e: k.e, t: k.t, v: k.v, long: k.long }; })
      .concat(L.comments.map(function(c){ return { s: c.s, e: c.e, t: 'comment', v: c.text, long: c.long }; }))
      .sort(function(a, b){ return a.s - b.s; });
    var at = 0;
    list.forEach(function(it){
      var gap = src.slice(at, it.s);
      it.nl = (gap.match(/\n/g) || []).length; it.gap = gap.length;
      it.text = src.slice(it.s, it.e);
      at = it.e;
    });
    return list;
  }
  function isWord(ch){ return /\w/.test(ch || ''); }

  /** <summary>Hai mục liền nhau có cần dấu cách để không dính thành token khác không (a + b giữ nguyên nghĩa).</summary> */
  function needSpace(a, b){
    var x = a.slice(-1), y = b.charAt(0);
    if (isWord(x) && isWord(y)) return true;
    if (x === '-' && y === '-') return true;               // - -1 không thành chú thích
    if (x === '.' && (y === '.' || /\d/.test(y))) return true; // 1 .. x, .. .5
    if (/\d/.test(a.charAt(0)) && y === '.') return true;   // 1 ..x không thành số 1.
    if (x === '[' && (y === '[' || y === '=')) return true; // t[ [[s]] ] không thành chuỗi dài
    if (/[=<>~]/.test(x) && y === '=') return true;
    return false;
  }
  //#endregion

  //#region [Minify]
  /** <summary>Tên ngắn thứ n: a..z, A..Z, _, rồi hai ký tự...</summary> */
  function shortName(n){
    var first = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_', rest = first + '0123456789', s = first[n % first.length];
    n = Math.floor(n / first.length);
    while (n > 0) { n--; s += rest[n % rest.length]; n = Math.floor(n / rest.length); }
    return s;
  }

  /**
   * <summary>Bảng đổi tên biến cục bộ: offset → tên mới. Mỗi biến một tên riêng (không dùng lại) nên không thể đè lên biến khác.
   * Bỏ qua: self, biến có chỗ dùng không khớp tên, biến ở cấp ngoài cùng của đoạn chọn mà tên còn xuất hiện ngoài đoạn chọn.</summary>
   * <param name="outside">Tập tên (Object) xuất hiện ngoài đoạn chọn trong tệp, hoặc null khi đoạn chọn là cả tệp.</param>
   * <returns>{ map: {offset: tên mới}, count, skipped: lý do không đổi tên (lỗi cú pháp) hoặc '' }</returns>
   */
  function renamePlan(src, outside){
    var an = S.luaParse.parse(src);
    if (an.errors.length) return { map: {}, count: 0, skipped: 'syntax' };
    var used = Object.create(null);
    S.luaParse.lex(src).tokens.forEach(function(k){ if (k.t === 'name') used[k.v] = 1; });
    if (outside) for (var o in outside) used[o] = 1;
    var occ = new Map();
    Object.keys(an.refAt).forEach(function(off){
      var sym = an.refAt[off]; if (!occ.has(sym)) occ.set(sym, []);
      occ.get(sym).push(+off);
    });
    var syms = [];
    occ.forEach(function(offs, sym){
      if (sym.name === 'self' || sym.name.length < 2) return;
      if (offs.indexOf(sym.at) < 0) offs.push(sym.at);
      if (offs.some(function(o){ return src.substr(o, sym.name.length) !== sym.name || isWord(src.charAt(o + sym.name.length)); })) return;
      if (outside && sym.scope === an.root && outside[sym.name]) return;
      syms.push({ sym: sym, offs: offs });
    });
    // Biến dùng nhiều nhận tên ngắn nhất
    syms.sort(function(a, b){ return b.offs.length - a.offs.length; });
    var map = {}, n = 0, count = 0;
    syms.forEach(function(x){
      var nm; do { nm = shortName(n++); } while (used[nm] || S.luaParse.KEYWORDS[nm]);
      if (nm.length >= x.sym.name.length) return; // không ngắn hơn: giữ tên cũ
      used[nm] = 1; count++;
      x.offs.forEach(function(o){ map[o] = nm; });
    });
    return { map: map, count: count, skipped: '' };
  }

  /**
   * <summary>Thu nhỏ code. mode: 'light' (giữ xuống dòng), 'line' (một dòng), 'rename' (một dòng + rút gọn tên local).</summary>
   * <returns>{ code, note }</returns>
   */
  function minify(src, o){
    var list = items(src).filter(function(it){ return it.t !== 'comment'; });
    var plan = o.mode === 'rename' ? renamePlan(src, o.outside) : null;
    var out = '', prev = null;
    list.forEach(function(it){
      var text = plan && plan.map[it.s] !== undefined && it.t === 'name' ? plan.map[it.s] : it.text;
      if (prev !== null) {
        // Dòng mới bắt đầu bằng "(": giữ xuống dòng để không nối thành lời gọi hàm
        if (it.nl && (o.mode === 'light' || it.v === '(')) out += '\n';
        else if (needSpace(prev, text)) out += ' ';
      }
      out += text; prev = text;
    });
    var note = plan ? (plan.skipped ? t('Local names were not shortened: the code has syntax errors.') : S.i18n.tn(plan.count, 'Shortened {0} local name.', 'Shortened {0} local names.')) : '';
    return { code: out, note: note };
  }
  //#endregion

  //#region [Beautify]
  /** <summary>Chia mục theo dòng của src (dòng tính từ 0). Mục kéo qua nhiều dòng (chuỗi/chú thích dài) đánh dấu các dòng sau là "giữ nguyên".</summary> */
  function byLine(src, list){
    var lines = src.split('\n'), rows = lines.map(function(){ return []; }), keep = lines.map(function(){ return false; });
    var starts = [0]; for (var i = 0; i < src.length; i++) if (src[i] === '\n') starts.push(i + 1);
    var li = 0;
    list.forEach(function(it){
      while (li + 1 < starts.length && starts[li + 1] <= it.s) li++;
      rows[li].push(it);
      var span = (it.text.match(/\n/g) || []).length;
      for (var k = 1; k <= span; k++) keep[li + k] = true;
    });
    return { lines: lines, rows: rows, keep: keep };
  }

  /** <summary>Mục là toán tử một ngôi (-x, #t) khi đứng sau toán tử khác, dấu mở, dấu phẩy, từ khóa hoặc đầu dòng.</summary> */
  function unary(prev, it){
    if (it.t !== 'op' || (it.v !== '-' && it.v !== '#')) return false;
    if (!prev) return true;
    if (prev.t === 'op') return !/^[)\]}]$/.test(prev.v) && prev.v !== '...';
    return prev.t === 'kw' && !VALUE_KW[prev.v];
  }

  /**
   * <summary>Dấu cách giữa hai mục trên cùng một dòng khi "Định dạng đầy đủ".</summary>
   * <returns>' ' hoặc ''.</returns>
   */
  function gapOf(a, b, aUnary, o){
    if (b.t === 'comment') return ' ';
    var av = a.t === 'op' ? a.v : null, bv = b.t === 'op' ? b.v : null;
    if (aUnary) return '';
    if (av === '.' || av === ':' || bv === '.' || bv === ':' ) return needSpace(a.text, b.text) ? ' ' : '';
    if (bv === ',' || bv === ';') return '';
    if (av === ',' || av === ';') return ' ';
    if (av === '{') return o.braces && bv !== '}' ? ' ' : '';
    if (bv === '}') return o.braces && av !== '{' ? ' ' : '';
    if (av === '(' || av === '[' || bv === ')' || bv === ']') return '';
    if (bv === '(' ) return (a.t === 'kw' && a.v !== 'function' && !VALUE_KW[a.v]) ? ' ' : '';
    if (bv === '[') return (a.t === 'name' || a.t === 'str' || av === ')' || av === ']') ? '' : ' ';
    if (av === '..' || bv === '..') return o.concat ? ' ' : (needSpace(a.text, b.text) ? ' ' : '');
    if ((av && BINOP[av]) || (bv && BINOP[bv] && !unary(a, b))) return o.ops ? ' ' : (needSpace(a.text, b.text) ? ' ' : '');
    if (a.t === 'name' && (b.t === 'str' || bv === '{') && !b.gap) return ''; // f"x", f{...}
    if (a.t === 'kw' || b.t === 'kw') return ' ';
    return needSpace(a.text, b.text) ? ' ' : (b.gap ? ' ' : '');
  }

  /**
   * <summary>Làm đẹp code: tính lại thụt lề theo khối (function/do/then/repeat/{ ( [ … end/until/} ) ]) và,
   * với mode 'full', viết lại dấu cách giữa các token trên mỗi dòng. Không gộp hay tách dòng.</summary>
   * <param name="o">{ mode: 'indent'|'full', unit: chuỗi một mức thụt, base: thụt lề gốc, blank: số dòng trống tối đa (0 = giữ), ops, concat, braces }</param>
   */
  function beautify(src, o){
    var B = byLine(src, items(src)), stack = [], out = [], blanks = 0;
    B.lines.forEach(function(line, i){
      if (B.keep[i]) { out.push(line.replace(/\s+$/, '')); blanks = 0; return; } // giữa chuỗi / chú thích dài: giữ nguyên
      var row = B.rows[i];
      if (!row.length) {
        blanks++;
        if (!o.blank || blanks <= o.blank) out.push('');
        return;
      }
      blanks = 0;
      // Số dấu đóng ở đầu dòng quyết định mức thụt của chính dòng này
      var k = 0, mid = false;
      while (k < row.length && row[k].t !== 'comment' && (CLOSE[row[k].v] && row[k].t !== 'str' && row[k].t !== 'name')) k++;
      if (!k && row[0].t === 'kw' && (row[0].v === 'else' || row[0].v === 'elseif')) mid = true;
      var lvl;
      if (k) lvl = stack.length - k >= 0 ? stack[stack.length - k] - 1 : 0;
      else if (mid) lvl = stack.length ? stack[stack.length - 1] - 1 : 0;
      else lvl = stack.length ? stack[stack.length - 1] : 0;
      lvl = Math.max(0, lvl);
      // Cập nhật ngăn xếp theo mọi token của dòng
      row.forEach(function(it){
        if (it.t === 'comment' || it.t === 'str' || it.t === 'num' || it.t === 'name') return;
        if (it.v === 'else' || it.v === 'elseif') { stack.pop(); if (it.v === 'else') stack.push(lvl + 1); return; }
        if (CLOSE[it.v]) { stack.pop(); return; }
        if (OPEN[it.v]) stack.push(lvl + 1);
      });
      var body;
      if (o.mode === 'full') {
        body = '';
        row.forEach(function(it, j){
          if (j) body += gapOf(row[j - 1], it, unary(row[j - 2] || null, row[j - 1]), o);
          body += it.text;
        });
        // Mục cuối kéo sang dòng sau (chuỗi dài): phần đầu đã nằm trọn trong it.text
      } else body = line.replace(/^[ \t]+/, '').replace(/[ \t]+$/, '');
      var lastIt = row[row.length - 1];
      if (o.mode === 'full' && /\n/.test(lastIt.text)) {
        // Dòng có mục kéo dài: chỉ lấy phần trên dòng này, phần còn lại do các dòng "giữ nguyên" in ra
        body = body.slice(0, body.length - lastIt.text.length) + lastIt.text.split('\n')[0];
      }
      out.push(o.base + o.unit.repeat(lvl) + body.replace(/[ \t]+$/, ''));
    });
    return { code: out.join('\n'), note: '' };
  }
  //#endregion

  //#region [Reformat]
  /** <summary>Đổi dấu nháy của một chuỗi ngắn sang q (" hoặc '), thoát/bỏ thoát dấu nháy cho đúng.</summary> */
  function requote(text, q){
    var old = text[0]; if (old === q || (old !== '"' && old !== "'")) return text;
    var body = text.slice(1, -1), out = '';
    for (var i = 0; i < body.length; i++) {
      var c = body[i];
      if (c === '\\') { var nx = body[i + 1]; if (nx === old) out += old; else out += c + (nx === undefined ? '' : nx); i++; continue; }
      if (c === q) { out += '\\' + q; continue; }
      out += c;
    }
    return q + out + q;
  }

  /**
   * <summary>Căn thẳng cột: nhóm các dòng liền nhau có ít nhất 3 dấu phẩy và cùng dạng token ở phần đầu;
   * trong phần chung, mỗi vị trí token rộng bằng nhau (số căn phải, chữ căn trái).</summary>
   */
  function alignRows(lines, o){
    var info = lines.map(function(line){
      var list; try { list = items(line); } catch (e) { return null; }
      if (!list.length || list.some(function(it){ return it.t === 'comment'; })) return null;
      if (list.filter(function(it){ return it.t === 'op' && it.v === ','; }).length < 3) return null;
      return { ind: /^[ \t]*/.exec(line)[0], list: list, sig: list.map(function(it){ return it.t === 'op' || it.t === 'kw' ? it.v : '·'; }) };
    });
    var i = 0;
    while (i < lines.length) {
      if (!info[i]) { i++; continue; }
      var j = i + 1;
      while (j < lines.length && info[j] && info[j].ind === info[i].ind && info[j].sig[0] === info[i].sig[0]) j++;
      if (j - i >= 2) {
        var grp = info.slice(i, j), common = Math.min.apply(null, grp.map(function(g){ return g.sig.length; }));
        for (var c = 0; c < common; c++) if (grp.some(function(g){ return g.sig[c] !== grp[0].sig[c]; })) { common = c; break; }
        var w = [];
        for (c = 0; c < common; c++) w[c] = Math.max.apply(null, grp.map(function(g){ return g.list[c].text.length; }));
        grp.forEach(function(g, gi){
          var s = '';
          g.list.forEach(function(it, k){
            if (k) s += gapOf(g.list[k - 1], it, unary(g.list[k - 2] || null, g.list[k - 1]), o);
            var txt = it.text;
            if (k < common && txt.length < w[k]) txt = it.t === 'num' ? ' '.repeat(w[k] - txt.length) + txt : txt + ' '.repeat(w[k] - txt.length);
            s += txt;
          });
          lines[i + gi] = g.ind + s.replace(/[ \t]+$/, '');
        });
      }
      i = j;
    }
    return lines;
  }

  /**
   * <summary>Các phép đổi định dạng độc lập: quotes ('keep'|'double'|'single'), semi (bỏ ";" giữa câu lệnh),
   * comments (bỏ chú thích; docs = giữ chú thích "---"), align (căn cột bảng).</summary>
   */
  function reformat(src, o){
    var list = items(src), out = '', at = 0, depth = 0, DROP = '\u0000';
    list.forEach(function(it){
      var text = it.text;
      if (it.t === 'op' && it.v === '{') depth++;
      if (it.t === 'op' && it.v === '}') depth--;
      if (it.t === 'str' && !it.long && o.quotes !== 'keep') text = requote(text, o.quotes === 'single' ? "'" : '"');
      else if (it.t === 'op' && it.v === ';' && o.semi && depth <= 0) text = '';
      else if (it.t === 'comment' && o.comments && !(o.docs && /^---(?!-)/.test(it.text) && !it.long)) {
        var ls = src.lastIndexOf('\n', it.s - 1) + 1;
        text = src.slice(ls, it.s).trim() ? '' : DROP; // chú thích đứng riêng dòng: đánh dấu để bỏ cả dòng
      }
      var gap = src.slice(at, it.s);
      out += gap;
      if (!text && it.t === 'op') { var nxt = src.charAt(it.e); if (isWord(out.slice(-1)) && isWord(nxt)) text = ' '; }
      out += text; at = it.e;
    });
    out += src.slice(at);
    // Dòng chỉ còn dấu bỏ (chú thích đứng riêng dòng đã xóa): bỏ cả dòng
    var lines = out.split('\n').filter(function(l){ return l.indexOf(DROP) < 0 || l.replace(/\u0000/g, '').trim(); }).map(function(l){ return l.replace(/\u0000/g, ''); });
    lines = lines.map(function(l){ return l.replace(/[ \t]+$/, ''); });
    if (o.align) lines = alignRows(lines, o);
    return { code: lines.join('\n'), note: '' };
  }
  //#endregion

  /** <summary>Chạy một công cụ trên src. kind: 'beautify'|'minify'|'reformat'.</summary> */
  function run(kind, src, o){
    if (kind === 'minify') return minify(src, o);
    if (kind === 'beautify') return beautify(src, o);
    return reformat(src, o);
  }

  //#region [Dialog] Hộp chọn công cụ + thuật toán, xem trước, áp dụng (Ctrl+Z hoàn tác)
  var TOOLS = [
    { id: 'beautify', name: 'Beautify', icon: 'fa-solid fa-wand-magic-sparkles', desc: 'Makes code easier to read: fixes indentation by block depth, optionally sets standard spacing.' },
    { id: 'minify', name: 'Minify', icon: 'fa-solid fa-compress', desc: 'Makes code smaller: removes comments and extra spaces, optionally shortens local names.' },
    { id: 'reformat', name: 'Reformat', icon: 'fa-solid fa-sliders', desc: 'Small format changes you pick one by one: quotes, semicolons, comments, aligned table columns.' }
  ];
  var ALGOS = {
    beautify: [
      { id: 'indent', name: 'Re-indent only', hint: 'Keeps every line as you wrote it and only fixes the indentation.' },
      { id: 'full', name: 'Full format', hint: 'Also sets standard spacing: around operators, after commas, inside { }.' }
    ],
    minify: [
      { id: 'light', name: 'Light (keep lines)', hint: 'Removes comments, indentation and extra spaces, keeps line breaks.' },
      { id: 'line', name: 'One line', hint: 'Everything on as few lines as possible. Names stay the same.' },
      { id: 'rename', name: 'One line + short local names', hint: 'Also renames local variables and functions to short names (a, b, c…). Globals, fields and API names never change.' }
    ]
  };
  var DEF = { tool: 'beautify', beautify: 'full', minify: 'light', indent: 'editor', blank: 1, ops: true, concat: true, braces: true,
    quotes: 'keep', semi: true, comments: false, docs: true, align: true };

  function opts(){ var o = {}, saved = S.prefs.get(PREF, {}) || {}; for (var k in DEF) o[k] = saved[k] === undefined ? DEF[k] : saved[k]; return o; }

  /** <summary>Phần tùy chọn của một công cụ (HTML).</summary> */
  function optsHtml(tool, o){
    function radio(a){ return '<label class="ct-algo"><input type="radio" name="ctAlgo" value="' + a.id + '"' + (o[tool] === a.id ? ' checked' : '') + '><span><b>' + esc(t(a.name)) + '</b><small>' + esc(t(a.hint)) + '</small></span></label>'; }
    function check(k, label, dis){ return '<label class="ct-chk' + (dis ? ' off' : '') + '"><input type="checkbox" data-o="' + k + '"' + (o[k] ? ' checked' : '') + (dis ? ' disabled' : '') + '> ' + esc(t(label)) + '</label>'; }
    function sel(k, label, list){ return '<label class="ct-sel"><span>' + esc(t(label)) + '</span><span class="field"><select data-o="' + k + '">' + list.map(function(x){ return '<option value="' + x[0] + '"' + (String(o[k]) === String(x[0]) ? ' selected' : '') + '>' + esc(t(x[1])) + '</option>'; }).join('') + '</select></span></label>'; }
    var h = '<p class="ct-desc">' + esc(t(TOOLS.filter(function(x){ return x.id === tool; })[0].desc)) + '</p>';
    if (ALGOS[tool]) h += '<div class="field-lab">' + esc(t('Algorithm')) + '</div><div class="ct-algos">' + ALGOS[tool].map(radio).join('') + '</div>';
    if (tool === 'beautify') {
      var full = o.beautify === 'full';
      h += '<div class="field-lab">' + esc(t('Options')) + '</div>' +
        sel('indent', 'Indent with', [['editor', 'Same as the editor'], ['2', '2 spaces'], ['4', '4 spaces'], ['tab', 'Tabs']]) +
        sel('blank', 'Blank lines in a row', [[0, 'Keep as is'], [1, 'At most 1'], [2, 'At most 2']]) +
        check('ops', 'Spaces around operators (a = b + 1)', !full) + check('concat', 'Spaces around .. (a .. b)', !full) + check('braces', 'Spaces inside { } ({ 1, 2 })', !full);
    }
    if (tool === 'reformat') {
      h += '<div class="field-lab">' + esc(t('Changes')) + '</div>' +
        sel('quotes', 'String quotes', [['keep', 'Keep as is'], ['double', 'Double "text"'], ['single', "Single 'text'"]]) +
        check('semi', 'Remove ; between statements') + check('comments', 'Remove comments') + check('docs', 'Keep --- doc comments', !o.comments) +
        check('align', 'Align table columns (numbers to the right)');
    }
    return h;
  }

  /** <summary>Mở hộp công cụ code cho editor đang dùng. tool = công cụ mở sẵn.</summary> */
  function form(tool){
    var ed = S.editors.editor && S.editors.editor();
    if (!ed || !ed.getModel()) { S.ui.toast(t('Open a script first.'), 'err'); return; }
    var model = ed.getModel(), sel = ed.getSelection(), whole = !sel || sel.isEmpty();
    var range;
    if (whole) range = model.getFullModelRange();
    else if (sel.startLineNumber !== sel.endLineNumber) {
      // Nhiều dòng: lấy trọn các dòng (bỏ dòng cuối nếu vùng chọn dừng ở cột 1 của nó)
      var endL = sel.endColumn === 1 ? sel.endLineNumber - 1 : sel.endLineNumber;
      range = new monaco.Range(sel.startLineNumber, 1, endL, model.getLineMaxColumn(endL));
    } else range = sel;
    var src = model.getValueInRange(range).replace(/\r\n/g, '\n');
    var lineText = model.getLineContent(range.startLineNumber), base = !whole && range.startColumn === 1 ? /^[ \t]*/.exec(lineText)[0] : '';
    // Tên xuất hiện ngoài đoạn chọn: biến local cấp ngoài cùng của đoạn chọn mà còn được dùng bên ngoài thì không đổi tên
    var outside = null;
    if (!whole) {
      outside = Object.create(null);
      var full = model.getValue(), so = model.getOffsetAt(range.getStartPosition()), eo = model.getOffsetAt(range.getEndPosition());
      [full.slice(0, so), full.slice(eo)].forEach(function(part){ S.luaParse.lex(part).tokens.forEach(function(k){ if (k.t === 'name') outside[k.v] = 1; }); });
    }
    var mo = model.getOptions(), o = opts();
    if (tool) o.tool = tool;
    var lines = range.endLineNumber - range.startLineNumber + 1;
    var scope = whole ? t('Whole file (nothing is selected)') : S.i18n.tn(lines, 'Selection · {0} line', 'Selection · {0} lines');

    var html =
      '<div class="idp-root">' +
      '<div class="sd-head"><h3>' + esc(t('Code tools')) + '</h3><span class="ct-scope"><i class="fa-solid fa-i-cursor"></i> ' + esc(scope) + '</span>' +
        '<button class="sd-x" data-x="cancel" title="' + esc(t('Close (Esc)')) + '" aria-label="' + esc(t('Close')) + '"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div class="side-dlg idp ct">' +
        '<div class="th-tabs side-tabs" role="tablist" aria-orientation="vertical">' + TOOLS.map(function(x){
          return '<button role="tab" data-ct="' + x.id + '"><i class="' + x.icon + '"></i> <span>' + esc(t(x.name)) + '</span></button>';
        }).join('') + '</div>' +
        '<div class="idp-card"><div class="ct-opts" id="ctOpts"></div></div>' +
        '<div class="idp-card ct-prev"><div class="idp-top"><b class="idp-kind"><i class="fa-regular fa-eye"></i> ' + esc(t('Preview')) + '</b><span class="idp-count" id="ctStat"></span></div>' +
          '<pre class="evf-preview ct-pre" id="ctPre"></pre><p class="ct-note" id="ctNote" hidden></p></div>' +
      '</div>' +
      '<div class="dlg-acts idp-acts"><span class="ct-undo">' + esc(t('Ctrl+Z undoes the change.')) + '</span>' +
        '<button class="btn" data-x="cancel">' + esc(t('Cancel')) + '</button><button class="btn btn-primary" data-x="ok">' + esc(t('Apply')) + '</button></div>' +
      '</div>';

    var result = null;
    function unitOf(){
      if (o.indent === '2') return '  '; if (o.indent === '4') return '    '; if (o.indent === 'tab') return '\t';
      return mo.insertSpaces ? ' '.repeat(mo.tabSize) : '\t';
    }
    function compute(){
      var x = { mode: o[o.tool], unit: unitOf(), base: base, blank: +o.blank, ops: o.ops, concat: o.concat, braces: o.braces,
        quotes: o.quotes, semi: o.semi, comments: o.comments, docs: o.docs, align: o.align, outside: outside };
      return run(o.tool, src, x);
    }
    S.ui.dialog({
      title: 'Code tools', html: html, ok: 'Apply', wide: true, bare: true,
      onOpen: function(d){
        d.classList.add('idp-dlg', 'ct-dlg');
        var box = d.querySelector('#ctOpts'), pre = d.querySelector('#ctPre'), stat = d.querySelector('#ctStat'), note = d.querySelector('#ctNote'), okBtn = d.querySelector('[data-x=ok]');
        function save(){ var keep = {}; for (var k in DEF) keep[k] = o[k]; S.prefs.set(PREF, keep); }
        function preview(){
          try {
            result = compute();
            pre.innerHTML = S.syntax ? S.syntax.html(result.code) : esc(result.code);
            var a = src.length, b = result.code.length, la = src.split('\n').length, lb = result.code.split('\n').length;
            var pct = a ? Math.round((b - a) / a * 100) : 0;
            stat.textContent = t('{0} → {1} chars ({2}) · {3} → {4} lines', a.toLocaleString(), b.toLocaleString(), (pct > 0 ? '+' : '') + pct + '%', la, lb);
            note.hidden = !result.note; note.textContent = result.note || '';
            if (result.code === src) { note.hidden = false; note.textContent = t('Nothing to change with these options.'); }
            okBtn.disabled = result.code === src;
          } catch (e) {
            result = null; pre.textContent = ''; stat.textContent = '';
            note.hidden = false; note.textContent = e.user ? t(e.message) : t('Could not transform this code: {0}', e.message);
            okBtn.disabled = true;
          }
        }
        function tab(k){
          o.tool = k;
          d.querySelectorAll('[data-ct]').forEach(function(b){ var on = b.dataset.ct === k; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
          box.innerHTML = optsHtml(k, o);
          preview(); save();
        }
        d.querySelector('.side-tabs').addEventListener('click', function(e){ var b = e.target.closest('[data-ct]'); if (b) tab(b.dataset.ct); });
        box.addEventListener('change', function(e){
          var el = e.target;
          if (el.name === 'ctAlgo') o[o.tool] = el.value;
          else if (el.dataset.o) o[el.dataset.o] = el.type === 'checkbox' ? el.checked : el.value;
          box.innerHTML = optsHtml(o.tool, o); // bật/tắt tùy chọn phụ thuộc
          preview(); save();
        });
        tab(o.tool);
      },
      onOk: function(){ return result && result.code !== src ? result : false; }
    }).then(function(r){
      if (!r) return;
      ed.focus();
      ed.pushUndoStop();
      ed.executeEdits('everlyn.codeTools', [{ range: range, text: r.code }]);
      ed.pushUndoStop();
      var endPos = model.getPositionAt(model.getOffsetAt(range.getStartPosition()) + r.code.length);
      if (!whole) ed.setSelection(monaco.Range.fromPositions(range.getStartPosition(), endPos));
      S.ui.toast(t('{0} applied. Ctrl+Z to undo.', t(TOOLS.filter(function(x){ return x.id === o.tool; })[0].name)), 'ok');
    });
  }

  /** <summary>Thêm các mục Beautify / Minify / Reformat vào menu chuột phải của một editor (gọi một lần khi tạo editor).</summary> */
  function attach(ed){
    TOOLS.forEach(function(x, i){
      ed.addAction({
        id: 'everlyn.codeTools.' + x.id, label: t(x.name) + '…',
        contextMenuGroupId: '2_transform', contextMenuOrder: i + 1,
        precondition: '!editorReadonly',
        run: function(){ form(x.id); }
      });
    });
  }
  //#endregion

  S.codeTools = { form: form, attach: attach, run: run, minify: minify, beautify: beautify, reformat: reformat, needSpace: needSpace, renamePlan: renamePlan };
})(window.Studio = window.Studio || {});
