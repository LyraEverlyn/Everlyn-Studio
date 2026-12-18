/**
 * <summary>
 * [Color codes] Mã màu chữ của Mini World nằm trong chuỗi Lua ("..", '..', [[..]]):
 * - Màu cố định: #W trắng, #K đen, #R đỏ, #G xanh lá, #B xanh dương, #Y vàng.
 * - Màu hex: #cXXXXXX, đọc tối đa 6 ký tự hex, gặp ký tự không phải hex thì dừng (#cFFO → FF).
 *   Thiếu chữ số thì đọc như số hex (FF = 0000FF), giống cách engine đọc một số.
 * - Mã thuộc tính: #L gạch chân, #n bỏ mọi thuộc tính, #b nhấp nháy.
 * Mỗi mã màu hợp lệ có một ô màu nhỏ bên trái dấu #; bấm vào ô đó mở bảng chọn màu.
 * Gõ "#c" trong chuỗi thì bảng chọn màu tự hiện phía dưới bên phải con trỏ (vẫn gõ tiếp được chữ hex bằng tay).
 * Di chuột lên mã cho biết ý nghĩa (tiếng Anh / tiếng Việt theo docsLang).
 * Chữ phía sau mã được vẽ như trong game: đổi màu, #L gạch chân, #b nhấp nháy nhẹ, #n bỏ cả ba.
 * Trạng thái chạy tiếp qua chuỗi tĩnh được nối bằng "..", kể cả qua biến/biểu thức ở giữa
 * và qua biến cục bộ đã gán bằng chuỗi có mã (local a = "#R.." ; local b = a .. "chữ đỏ").
 * Bản thân mã không tô nền: có ô màu nhỏ và gạch chấm bên dưới như #L #n #b, màu quá sáng/tối so với nền có viền mờ để vẫn đọc được.
 * Bật/tắt: Editor settings › Features (colorCodes: ô màu + hover, colorText: tô chữ theo mã,
 * colorPicker: tự mở bảng khi gõ #c).
 * Màu của mã là dữ liệu trong code người dùng, không phải màu giao diện, nên tạo class CSS động cho từng màu.
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';

  //#region [Data]
  /** <summary>Mã màu cố định → [hex, tên en, tên vi].</summary> */
  var FIXED = {
    W: ['FFFFFF', 'White', 'Trắng'], K: ['000000', 'Black', 'Đen'], R: ['FF0000', 'Red', 'Đỏ'],
    G: ['00FF00', 'Green', 'Xanh lá'], B: ['0000FF', 'Blue', 'Xanh dương'], Y: ['FFFF00', 'Yellow', 'Vàng']
  };
  /** <summary>Mã thuộc tính → [tên en, tên vi].</summary> */
  var ATTR = {
    L: ['Underline: the text after it is underlined', 'Gạch chân: chữ phía sau được gạch chân'],
    n: ['Reset: turns off color, underline and blink after it', 'Reset: bỏ màu, gạch chân và nhấp nháy từ đây'],
    b: ['Blink: the text after it blinks', 'Nhấp nháy: chữ phía sau nhấp nháy']
  };
  var HEX = /[0-9A-Fa-f]/;
  var MARGIN = 80; // số dòng tính thêm phía trên / dưới vùng đang thấy
  var lexed = new WeakMap(), flowed = new WeakMap();
  var eds = [], made = {}, sheet = null;
  //#endregion

  //#region [Parse]
  function lexOf(m){
    var c = lexed.get(m), v = m.getVersionId();
    if (c && c.v === v) return c.L;
    var L = S.luaParse.lex(m.getValue());
    lexed.set(m, { v: v, L: L });
    return L;
  }
  function isLua(m){ return !!m && m.getLanguageId() === 'lua'; }
  function lang(){ return S.settings.get('docsLang') === 'vi' ? 2 : 1; }

  /** <summary>Phần nội dung của token chuỗi (bỏ dấu mở/đóng): [đầu, cuối) theo offset trong tệp.</summary> */
  function body(src, t){
    var a = t.s, b = t.e;
    if (t.long) { var m = /^\[=*\[/.exec(src.slice(a, a + 64)); a += m ? m[0].length : 2; if (!t.open) b -= m ? m[0].length : 2; }
    else { a += 1; if (!t.open) b -= 1; }
    return [a, Math.max(a, b)];
  }

  /**
   * <summary>Đọc một mã tại offset (src[at] === '#'), không vượt quá end.
   * Trả { s, e, kind: 'color'|'attr'|'empty', ch, hex } hoặc null nếu không phải mã.
   * kind 'empty' = "#c" chưa có chữ số hex (chưa phải màu, nhưng vẫn mở được bảng chọn).</summary>
   */
  function codeAt(src, at, end){
    if (src.charAt(at) !== '#' || at + 1 >= end) return null;
    var ch = src.charAt(at + 1);
    if (FIXED[ch]) return { s: at, e: at + 2, kind: 'color', ch: ch, hex: FIXED[ch][0] };
    if (ATTR[ch]) return { s: at, e: at + 2, kind: 'attr', ch: ch };
    if (ch !== 'c') return null;
    var j = at + 2;
    while (j < end && j < at + 8 && HEX.test(src.charAt(j))) j++;
    var digits = src.slice(at + 2, j).toUpperCase();
    if (!digits) return { s: at, e: j, kind: 'empty', ch: 'c', hex: null };
    return { s: at, e: j, kind: 'color', ch: 'c', hex: ('000000' + digits).slice(-6), digits: digits };
  }

  /** <summary>Mọi mã trong các chuỗi nằm giữa offset a và b.</summary> */
  function codesIn(m, a, b){
    var src = m.getValue(), toks = lexOf(m).tokens, out = [];
    var k = S.luaParse.tokenIndex({ tokens: toks }, a);
    for (k = Math.max(0, k - 1); k < toks.length && toks[k].s <= b; k++) {
      var t = toks[k];
      if (t.t !== 'str' || t.e < a) continue;
      var r = body(src, t), i = r[0];
      while ((i = src.indexOf('#', i)) >= 0 && i < r[1]) {
        var c = codeAt(src, i, r[1]);
        if (c) { out.push(c); i = c.e; } else i++;
      }
    }
    return out;
  }

  /** <summary>Mã chứa offset (con trỏ đứng trong hoặc ngay sau mã), chỉ khi offset nằm trong chuỗi.</summary> */
  function codeNear(m, off){
    var src = m.getValue(), L = lexOf(m), toks = L.tokens;
    var k = S.luaParse.tokenIndex({ tokens: toks }, off), t = null;
    for (var d = -1; d <= 1; d++) { var x = toks[k + d]; if (x && x.t === 'str' && x.s < off && (off <= x.e || x.open)) { t = x; break; } }
    if (!t) return null;
    var r = body(src, t), i = src.lastIndexOf('#', off);
    while (i >= r[0] && i >= off - 8) {
      var c = codeAt(src, i, r[1]);
      if (c && off >= c.s && off <= c.e) return c;
      i = src.lastIndexOf('#', i - 1);
    }
    return null;
  }

  /** <summary>Class CSS cho một màu (tạo rule lần đầu gặp).</summary> */
  function cls(hex){
    if (!made[hex]) {
      if (!sheet) { var el = document.createElement('style'); el.id = 'mwc-colors'; document.head.appendChild(el); sheet = el.sheet; }
      sheet.insertRule('.mwc-sw.mwc-' + hex + '{background-color:#' + hex + '}', sheet.cssRules.length);
      made[hex] = 1;
    }
    return 'mwc-sw mwc-' + hex;
  }
  //#endregion

  //#region [Flow] Trạng thái màu / gạch chân / nhấp nháy chạy qua chuỗi và phép nối ".."
  var PLAIN = { c: null, u: 0, b: 0 };
  function same(x, y){ return x.c === y.c && x.u === y.u && x.b === y.b; }

  /** <summary>Đọc một chuỗi bắt đầu từ trạng thái st: ghi các đoạn chữ có thuộc tính vào out, trả trạng thái cuối chuỗi.</summary> */
  function scan(src, t, st, out){
    var r = body(src, t), i = r[0], from = r[0];
    function seg(to){ if (to > from && (st.c || st.u || st.b)) out.push({ s: from, e: to, st: st }); }
    while ((i = src.indexOf('#', i)) >= 0 && i < r[1]) {
      var c = codeAt(src, i, r[1]);
      if (!c || c.kind === 'empty') { i++; continue; }
      seg(c.s);
      if (c.kind === 'color') st = { c: c.hex, u: st.u, b: st.b };
      else if (c.ch === 'L') st = { c: st.c, u: 1, b: st.b };
      else if (c.ch === 'b') st = { c: st.c, u: st.u, b: 1 };
      else st = PLAIN;
      i = from = c.e;
    }
    from = Math.max(from, r[0]); seg(r[1]);
    return st;
  }

  /**
   * <summary>Mọi đoạn chữ bị mã ảnh hưởng trong cả tệp (lưu theo phiên bản model).
   * Mỗi tầng ngoặc giữ một "chuỗi nối" riêng: chuỗi đứng sau ".." nhận trạng thái cuối của chuỗi trước,
   * biến/biểu thức ở giữa coi như chữ không có mã. Gặp dấu phẩy, phép so sánh, từ khóa, "=", câu lệnh mới thì chuỗi nối kết thúc.
   * NAME = <chuỗi nối> → nhớ trạng thái cuối cho NAME, dùng lại khi NAME xuất hiện trong chuỗi nối sau đó.</summary>
   */
  function flowOf(m){
    var c = flowed.get(m), v = m.getVersionId();
    if (c && c.v === v) return c.segs;
    var src = m.getValue(), toks = lexOf(m).tokens, segs = [], vars = Object.create(null);
    var stack = [{ st: null, pend: null }];
    function brk(f){
      if (f.pend) { if (f.st && !same(f.st, PLAIN)) vars[f.pend] = f.st; else delete vars[f.pend]; f.pend = null; }
      f.st = null;
    }
    function atomEnd(p){ return p && (p.t === 'name' || p.t === 'num' || p.t === 'str' || (p.t === 'kw' && /^(nil|true|false)$/.test(p.v)) || (p.t === 'op' && /^[)\]}]$/.test(p.v))); }
    function isOp(x, v){ return x && x.t === 'op' && x.v === v; }
    for (var k = 0; k < toks.length; k++) {
      var t = toks[k], p = toks[k - 1], f = stack[stack.length - 1], cat = isOp(p, '..');
      if (t.t === 'eof') { while (stack.length) brk(stack.pop()); break; }
      if (t.t === 'str') {
        if (!cat && atomEnd(p)) brk(f);
        f.st = scan(src, t, cat && f.st ? f.st : PLAIN, segs);
      } else if (t.t === 'name' || t.t === 'num' || (t.t === 'kw' && /^(nil|true|false)$/.test(t.v))) {
        if (!cat && !isOp(p, '.') && !isOp(p, ':') && atomEnd(p)) brk(f);
        var n = toks[k + 1], plain = t.t === 'name' && !isOp(p, '.') && !isOp(p, ':') && !(n && n.t === 'op' && /^[.:(\[{]$/.test(n.v)) && !(n && n.t === 'str');
        if (plain && vars[t.v]) f.st = vars[t.v];
        else if (!cat && !isOp(p, '.') && !isOp(p, ':')) f.st = null;
      } else if (t.t === 'kw') brk(f);
      else if (t.v === '(' || t.v === '[' || t.v === '{') stack.push({ st: null, pend: null });
      else if (t.v === ')' || t.v === ']' || t.v === '}') { brk(f); if (stack.length > 1) stack.pop(); }
      else if (t.v === '=') {
        brk(f);
        var q = toks[k - 2];
        if (p && p.t === 'name' && !isOp(q, '.') && !isOp(q, ':') && !isOp(q, ',')) f.pend = p.v;
      } else if (!/^(\.\.|\.|:|[-+*\/%^#])$/.test(t.v)) brk(f);
    }
    flowed.set(m, { v: v, segs: segs });
    return segs;
  }

  /** <summary>Class CSS cho chữ mang trạng thái st (tạo rule màu lần đầu gặp).</summary> */
  function lumOf(rgb){
    var c = rgb.map(function(v){ v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  /** <summary>Độ sáng nền của editor (đọc từ màu nền thật, đổi theo theme).</summary> */
  function bgLum(ed){
    var el = ed.getDomNode(), bg = el && getComputedStyle(el.querySelector('.monaco-editor-background') || el).backgroundColor;
    var m = /(\d+)\D+(\d+)\D+(\d+)/.exec(bg || '');
    return m ? lumOf([+m[1], +m[2], +m[3]]) : 0;
  }
  function textCls(st, bl){
    var out = 'mwc-t';
    if (st.c) {
      if (!made['t' + st.c]) {
        cls(st.c);
        sheet.insertRule('.monaco-editor .view-line span.mwc-t-' + st.c + '{color:#' + st.c + '}', sheet.cssRules.length);
        made['t' + st.c] = 1;
      }
      out += ' mwc-t-' + st.c;
      // Màu rất tối hoặc rất sáng: thêm viền mờ màu chữ của theme để đọc được trên cả nền sáng lẫn tối
      var l = lumOf(hexToRgb(st.c)), ratio = (Math.max(l, bl) + 0.05) / (Math.min(l, bl) + 0.05);
      if (ratio < 2.2) out += ' mwc-lc';
    }
    if (st.u) out += ' mwc-u';
    if (st.b) out += ' mwc-bl';
    return out;
  }
  //#endregion

  //#region [Color math]
  function hexToRgb(h){ var n = parseInt(h, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function rgbToHex(r, g, b){ return [r, g, b].map(function(v){ return ('0' + Math.round(v).toString(16)).slice(-2); }).join('').toUpperCase(); }
  function rgbToHsv(r, g, b){
    r /= 255; g /= 255; b /= 255;
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, h = 0;
    if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [(h * 60 + 360) % 360, mx ? d / mx : 0, mx];
  }
  function hsvToRgb(h, s, v){
    var c = v * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = v - c, r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; } else if (h < 120) { r = x; g = c; } else if (h < 180) { g = c; b = x; }
    else if (h < 240) { g = x; b = c; } else if (h < 300) { r = x; b = c; } else { r = c; b = x; }
    return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
  }
  //#endregion

  //#region [Swatches] Ô màu bên trái mã
  /** <summary>Gắn ô màu + bảng chọn cho một editor (gọi một lần khi tạo editor).</summary> */
  function attach(ed){
    var col = ed.createDecorationsCollection(), raf = 0;
    var me = { ed: ed, update: schedule };
    eds.push(me);

    function schedule(){ if (!raf) raf = requestAnimationFrame(update); }
    function update(){
      raf = 0;
      var m = ed.getModel();
      var sw = S.settings.get('colorCodes'), tx = S.settings.get('colorText');
      if (!isLua(m) || (!sw && !tx)) { col.clear(); return; }
      var vr = ed.getVisibleRanges();
      if (!vr.length) { col.clear(); return; }
      var l0 = Math.max(1, vr[0].startLineNumber - MARGIN), l1 = Math.min(m.getLineCount(), vr[vr.length - 1].endLineNumber + MARGIN);
      var a = m.getOffsetAt({ lineNumber: l0, column: 1 }), b = m.getOffsetAt({ lineNumber: l1, column: m.getLineMaxColumn(l1) });
      var list = [];
      var bl = tx ? bgLum(ed) : 0;
      if (tx) flowOf(m).forEach(function(g){
        if (g.e < a || g.s > b) return;
        var p = m.getPositionAt(g.s), q = m.getPositionAt(g.e);
        list.push({ range: new monaco.Range(p.lineNumber, p.column, q.lineNumber, q.column), options: { inlineClassName: textCls(g.st, bl) } });
      });
      if (sw) codesIn(m, a, b).forEach(function(c){
        if (c.kind === 'empty') return;
        var p = m.getPositionAt(c.s), q = m.getPositionAt(c.e);
        var o = c.kind === 'color'
          ? { inlineClassName: 'mwc-attr', before: { content: ' ', inlineClassName: cls(c.hex), inlineClassNameAffectsLetterSpacing: true, cursorStops: 0 } }
          : { inlineClassName: 'mwc-attr' };
        list.push({ range: new monaco.Range(p.lineNumber, p.column, q.lineNumber, q.column), options: o });
      });
      col.set(list);
    }

    ed.onDidChangeModel(function(){ picker.close(ed); schedule(); });
    ed.onDidChangeModelLanguage(schedule);
    ed.onDidChangeModelContent(function(e){ schedule(); typed(ed, e); picker.sync(ed); });
    ed.onDidChangeCursorPosition(function(){ picker.follow(ed); });
    ed.onDidScrollChange(function(e){ if (e.scrollTopChanged) schedule(); picker.place(ed); });
    ed.onDidBlurEditorWidget(function(){ setTimeout(function(){ picker.blurred(ed); }, 0); });
    ed.onKeyDown(function(e){ if (e.keyCode === monaco.KeyCode.Escape && picker.isOpen(ed)) { e.preventDefault(); e.stopPropagation(); picker.close(ed); } });
    // Bấm vào ô màu → mở bảng chọn cho mã ngay sau ô đó
    ed.onMouseDown(function(e){
      var el = e.target && e.target.element;
      if (!el || !el.classList || !el.classList.contains('mwc-sw') || !e.target.position || e.event.rightButton) return;
      var m = ed.getModel(), off = m.getOffsetAt(e.target.position);
      var c = codeNear(m, off + (m.getValue().charAt(off) === '#' ? 1 : 0));
      if (!c || c.kind !== 'color') return;
      e.event.preventDefault(); e.event.stopPropagation();
      setTimeout(function(){ picker.open(ed, c.s, true); }, 0);
    });
    ed.onDidDispose(function(){ picker.close(ed); var i = eds.indexOf(me); if (i >= 0) eds.splice(i, 1); });
    schedule();
  }

  /** <summary>Vừa gõ "c" ngay sau "#" trong chuỗi → mở bảng chọn màu (không lấy focus, gõ tiếp hex vẫn được).</summary> */
  function typed(ed, e){
    if (!S.settings.get('colorPicker') || e.isUndoing || e.isRedoing || e.isFlush || !ed.hasTextFocus() || e.changes.length !== 1) return;
    var c = e.changes[0], m = ed.getModel();
    if (!isLua(m) || c.text !== 'c' || c.rangeLength !== 0) return;
    var at = c.rangeOffset - 1;
    if (m.getValue().charAt(at) !== '#') return;
    setTimeout(function(){
      if (ed.getModel() !== m) return;
      var k = codeNear(m, at + 2);
      if (k && k.s === at && k.ch === 'c') picker.open(ed, at, false);
    }, 0);
  }
  //#endregion

  //#region [Picker] Bảng chọn màu RGB
  var picker = (function(){
    var box = null, st = null; // st = { ed, deco, hsv, mine } khi đang mở
    var last = 'FFFFFF';

    /** <summary>Tạo DOM của bảng chọn (một lần).</summary> */
    function build(){
      box = document.createElement('div');
      box.className = 'mwc-picker';
      box.tabIndex = -1;
      box.innerHTML =
        '<div class="mwc-sv"><div class="mwc-sv-w"></div><div class="mwc-sv-k"></div><i class="mwc-sv-dot"></i></div>' +
        '<div class="mwc-hue"><i class="mwc-hue-dot"></i></div>' +
        '<div class="mwc-row"><span class="mwc-prev"></span><label class="mwc-hex"><b>#c</b><input maxlength="6" spellcheck="false" aria-label="' + S.ui.esc(S.i18n.t('Hex color')) + '"></label></div>' +
        '<div class="mwc-rgb">' + ['R', 'G', 'B'].map(function(n, i){ return '<label><b>' + n + '</b><input type="number" min="0" max="255" data-ch="' + i + '"></label>'; }).join('') + '</div>' +
        '<div class="mwc-fixed">' + Object.keys(FIXED).map(function(k){ return '<button type="button" data-fixed="' + k + '" title="#' + k + ' ' + FIXED[k][1] + '"><span class="' + cls(FIXED[k][0]) + '"></span>#' + k + '</button>'; }).join('') + '</div>';
      document.body.appendChild(box);
      // Tên màu trên nút: theo ngôn ngữ giao diện
      function names(){ box.querySelectorAll('[data-fixed]').forEach(function(b){ var f = FIXED[b.dataset.fixed]; b.title = '#' + b.dataset.fixed + ' ' + f[S.i18n.lang() === 'vi' ? 2 : 1]; }); }
      names(); S.i18n.on(names);
      drag(box.querySelector('.mwc-sv'), function(x, y){ st.hsv[1] = x; st.hsv[2] = 1 - y; fromHsv(); });
      drag(box.querySelector('.mwc-hue'), function(x){ st.hsv[0] = Math.min(359.9, x * 360); fromHsv(); });
      var hexIn = box.querySelector('.mwc-hex input');
      hexIn.addEventListener('input', function(){
        var v = hexIn.value.replace(/[^0-9A-Fa-f]/g, '').slice(0, 6);
        if (v !== hexIn.value) hexIn.value = v;
        if (v.length === 6 || v.length === 3) { var h = v.length === 3 ? v.replace(/./g, '$&$&') : v; st.hsv = rgbToHsv.apply(null, hexToRgb(h)); write(h.toUpperCase(), true); }
      });
      box.querySelectorAll('.mwc-rgb input').forEach(function(inp){
        inp.addEventListener('input', function(){
          var rgb = hexToRgb(cur()), v = Math.max(0, Math.min(255, parseInt(inp.value, 10) || 0));
          rgb[+inp.dataset.ch] = v;
          st.hsv = rgbToHsv.apply(null, rgb);
          write(rgbToHex.apply(null, rgb), true, inp);
        });
      });
      box.addEventListener('click', function(e){
        var f = e.target.closest('[data-fixed]');
        if (f) { replace('#' + f.dataset.fixed); close(st && st.ed, true); }
      });
      box.addEventListener('keydown', function(e){
        if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); close(st && st.ed, true); }
      });
      box.addEventListener('focusout', function(){ setTimeout(function(){ if (st && !box.contains(document.activeElement) && !st.ed.hasTextFocus()) close(st.ed); }, 0); });
      document.addEventListener('mousedown', function(e){ if (st && !box.contains(e.target) && !(e.target.closest && e.target.closest('.mwc-sw'))) close(st.ed); }, true);
    }

    /** <summary>Kéo chuột trong một vùng → cb(x, y) theo tỷ lệ 0..1.</summary> */
    function drag(el, cb){
      function at(e){ var r = el.getBoundingClientRect(); cb(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))); }
      el.addEventListener('pointerdown', function(e){
        if (!st) return;
        e.preventDefault(); el.setPointerCapture(e.pointerId); at(e);
        function mv(ev){ at(ev); }
        function up(){ el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); }
        el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
      });
    }

    /** <summary>Mã đang sửa (đọc lại từ tệp theo decoration đánh dấu dấu #).</summary> */
    function code(){
      if (!st) return null;
      var m = st.ed.getModel(), r = m && st.deco.getRange(0);
      if (!r) return null;
      var at = m.getOffsetAt(r.getStartPosition()), c = codeNear(m, at + 2);
      return c && c.s === at && c.kind !== 'attr' ? c : null;
    }
    function cur(){ return rgbToHex.apply(null, hsvToRgb.apply(null, st.hsv)); }

    /** <summary>Thay cả mã đang sửa bằng text (giữ trong một bước Ctrl+Z cho cả lần mở bảng).</summary> */
    function replace(text){
      var c = code();
      if (!c) return;
      var m = st.ed.getModel(), p = m.getPositionAt(c.s), q = m.getPositionAt(c.e);
      if (m.getValue().slice(c.s, c.e) === text) return;
      if (!st.stopped) { st.ed.pushUndoStop(); st.stopped = true; } // Ctrl+Z bỏ cả lần chọn màu, giữ chữ đã gõ tay
      st.mine = true;
      st.ed.executeEdits('everlyn.colorPicker', [{ range: new monaco.Range(p.lineNumber, p.column, q.lineNumber, q.column), text: text }]);
      st.mine = false;
      st.ed.setPosition(m.getPositionAt(c.s + text.length));
    }

    /** <summary>Màu mới → ghi #cXXXXXX vào tệp và vẽ lại bảng.</summary> */
    function write(hex, keepHex, keepInput){
      last = hex;
      replace('#c' + hex);
      paint(keepHex, keepInput);
    }
    function fromHsv(){ write(cur()); }

    /** <summary>Vẽ lại bảng theo st.hsv.</summary> */
    function paint(keepHex, keepInput){
      var h = st.hsv, hex = cur(), rgb = hexToRgb(hex);
      box.querySelector('.mwc-sv').style.backgroundColor = 'hsl(' + h[0] + ',100%,50%)';
      var dot = box.querySelector('.mwc-sv-dot');
      dot.style.left = (h[1] * 100) + '%'; dot.style.top = ((1 - h[2]) * 100) + '%';
      box.querySelector('.mwc-hue-dot').style.left = (h[0] / 360 * 100) + '%';
      box.querySelector('.mwc-prev').style.backgroundColor = '#' + hex;
      if (!keepHex) box.querySelector('.mwc-hex input').value = hex;
      box.querySelectorAll('.mwc-rgb input').forEach(function(inp){ if (inp !== keepInput) inp.value = rgb[+inp.dataset.ch]; });
    }

    /** <summary>Đặt bảng phía dưới bên phải con trỏ (lật lên / sang trái nếu sát mép màn hình).</summary> */
    function place(ed){
      if (!st || st.ed !== ed) return;
      var c = code();
      if (!c) { close(ed); return; }
      var m = ed.getModel(), pos = m.getPositionAt(c.e), sp = ed.getScrolledVisiblePosition(pos);
      var r = ed.getDomNode().getBoundingClientRect();
      if (!sp || sp.top < 0 || sp.top > r.height) { box.style.visibility = 'hidden'; return; }
      box.style.visibility = '';
      var bw = box.offsetWidth, bh = box.offsetHeight;
      var x = r.left + sp.left + 4, y = r.top + sp.top + sp.height + 4;
      if (x + bw > innerWidth - 8) x = Math.max(8, innerWidth - bw - 8);
      if (y + bh > innerHeight - 8) y = Math.max(8, r.top + sp.top - bh - 4);
      box.style.left = x + 'px'; box.style.top = y + 'px';
    }

    /**
     * <summary>Mở bảng cho mã bắt đầu ở offset at. focus = true khi mở bằng chuột (bấm ô màu),
     * false khi mở do gõ "#c" (focus ở lại editor để gõ tiếp hex).</summary>
     */
    function open(ed, at, focus){
      if (!box) build();
      if (st) close(st.ed);
      var m = ed.getModel(), p = m.getPositionAt(at);
      st = { ed: ed, deco: ed.createDecorationsCollection([{ range: new monaco.Range(p.lineNumber, p.column, p.lineNumber, p.column + 1), options: { stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges } }]), hsv: [0, 0, 1], mine: false };
      var c = code();
      if (!c) { close(ed); return; }
      st.hsv = rgbToHsv.apply(null, hexToRgb(c.hex || last));
      ed.pushUndoStop();
      box.classList.add('on');
      paint();
      place(ed);
      if (focus) box.focus();
    }

    /** <summary>Đóng bảng. back = trả focus về editor.</summary> */
    function close(ed, back){
      if (!st || (ed && st.ed !== ed)) return;
      var e = st.ed;
      st.deco.clear(); st = null;
      box.classList.remove('on');
      e.pushUndoStop();
      if (back) e.focus();
    }

    /** <summary>Tệp đổi (người dùng gõ tiếp hex hoặc sửa chỗ khác) → cập nhật bảng hoặc đóng.</summary> */
    function sync(ed){
      if (!st || st.ed !== ed || st.mine) return;
      var c = code();
      if (!c) { close(ed); return; }
      if (c.hex) { st.hsv = rgbToHsv.apply(null, hexToRgb(c.hex)); paint(); }
      place(ed);
    }
    /** <summary>Con trỏ rời khỏi mã (khi đang gõ trong editor) → đóng.</summary> */
    function follow(ed){
      if (!st || st.ed !== ed || st.mine || !ed.hasTextFocus()) return;
      var c = code(), m = ed.getModel(), off = m.getOffsetAt(ed.getPosition());
      if (!c || off < c.s + 2 || off > c.e) close(ed);
    }
    function blurred(ed){ if (st && st.ed === ed && !box.contains(document.activeElement)) close(ed); }
    function isOpen(ed){ return !!st && st.ed === ed; }

    return { open: open, close: close, sync: sync, follow: follow, place: place, blurred: blurred, isOpen: isOpen };
  })();
  //#endregion

  //#region [Hover]
  /** <summary>Di chuột lên mã màu / mã thuộc tính → giải thích ngắn.</summary> */
  function hover(m, pos){
    if (!S.settings.get('colorCodes') || !S.settings.get('hover')) return null;
    var off = m.getOffsetAt(pos), c = codeNear(m, off + 1) || codeNear(m, off);
    if (!c || c.kind === 'empty' || off < c.s || off >= c.e) return null;
    var i = lang(), vi = i === 2, txt;
    if (c.kind === 'attr') txt = '**#' + c.ch + '** · ' + ATTR[c.ch][i - 1];
    else if (c.ch !== 'c') txt = '**#' + c.ch + '** · ' + FIXED[c.ch][i] + ' (`#' + c.hex + '`)';
    else {
      txt = '**#c' + c.digits + '** · ' + (vi ? 'Màu hex ' : 'Hex color ') + '`#' + c.hex + '`';
      if (c.digits.length < 6) txt += vi ? '\n\nChỉ có ' + c.digits.length + ' chữ số hex, mã dừng ở ký tự không phải hex.' : '\n\nOnly ' + c.digits.length + ' hex digits: the code stops at the first non-hex character.';
    }
    if (c.kind === 'color') txt += vi ? '\n\nBấm ô màu để chọn màu khác.' : '\n\nClick the swatch to pick another color.';
    var p = m.getPositionAt(c.s), q = m.getPositionAt(c.e);
    return { range: new monaco.Range(p.lineNumber, p.column, q.lineNumber, q.column), contents: [{ value: txt }] };
  }
  /** <summary>Đăng ký hover khi Monaco đã nạp (S.editors gọi attach sau khi có monaco).</summary> */
  var registered = false;
  function register(){
    if (registered || !window.monaco) return;
    registered = true;
    monaco.languages.registerHoverProvider('lua', { provideHover: function(m, pos){ try { return hover(m, pos); } catch (e) { return null; } } });
  }
  //#endregion

  // Đổi theme → nền đổi → tính lại chữ nào cần viền
  document.addEventListener('studio-theme', function(){ setTimeout(function(){ eds.forEach(function(x){ x.update(); }); }, 50); });
  // Bật/tắt trong cài đặt: vẽ lại mọi editor
  S.settings.on(function(k){
    if (k === 'colorCodes' || k === 'colorText') eds.forEach(function(x){ x.update(); });
    if (k === 'colorPicker' && !S.settings.get('colorPicker')) eds.forEach(function(x){ picker.close(x.ed); });
  });

  S.colorCodes = { attach: function(ed){ register(); attach(ed); }, codeAt: codeAt, FIXED: FIXED, ATTR: ATTR };
})(window.Studio = window.Studio || {});
