/**
 * <summary>
 * [Indent guides] Vạch dọc cho từng mức thụt đầu dòng, đúng với code thật dù mỗi mức thụt bao nhiêu dấu cách
 * (1, 2, 3, 4... trộn lẫn trong cùng tệp vẫn được). Vạch của Monaco chỉ vẽ ở bội số của tabSize nên code thụt 2 dấu cách
 * trong tệp tabSize 4 bị mất vạch; ở đây mức thụt lấy từ chính các dòng cha.
 * - Dòng có code thụt w: có vạch ở cột thụt của mọi dòng cha (dòng phía trên gần nhất thụt ít hơn, lặp lại).
 * - Dòng trống: nối vạch giữa dòng trên và dòng dưới (như VS Code).
 * - Khối chứa con trỏ: vạch màu vàng đậm (--ed-guide-on); các vạch khác vàng nhạt (--ed-guide).
 * Vẽ bằng một lớp div riêng nằm dưới chữ trong .lines-content của Monaco (cuộn cùng code), chỉ vẽ phần đang thấy.
 * Bật/tắt: Editor settings › Features › View › Indent guides (khi bật thì tắt vạch gốc của Monaco).
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';

  var cache = new WeakMap(); // model → { v, tab, G: vạch của từng dòng (mảng cột), W: mức thụt (-1 = trống) }
  var eds = [];

  //#region [Compute]
  // Dòng mở khối (kết thúc bằng then / do / else / repeat / function(...) / { / ( ) và dòng đóng khối (end / until / else / elseif / } / ))
  var OPEN = /(\b(then|do|else|repeat)|\bfunction\b[^()]*\([^()]*\)|[{(])\s*$/, CLOSE = /^\s*(end|until|else|elseif)\b|^\s*[})]/;

  /** <summary>Bề rộng thụt đầu dòng theo cột; -1 nếu dòng trống.</summary> */
  function indentOf(text, tab){
    var w = 0;
    for (var i = 0; i < text.length; i++) { var c = text[i]; if (c === ' ') w++; else if (c === '\t') w += tab - (w % tab); else return w; }
    return -1;
  }

  /** <summary>Vạch của mọi dòng trong model (nhớ theo phiên bản + tabSize).</summary> */
  function guidesOf(m){
    var tab = m.getOptions().tabSize, v = m.getVersionId(), c = cache.get(m);
    if (c && c.v === v && c.tab === tab) return c;
    var lines = m.getLinesContent(), n = lines.length, W = new Array(n), G = new Array(n), stack = [], i;
    for (i = 0; i < n; i++) {
      var w = W[i] = indentOf(lines[i], tab);
      if (w < 0) continue;
      while (stack.length && stack[stack.length - 1] >= w) stack.pop();
      G[i] = stack.slice();
      stack.push(w);
    }
    // Dòng trống: lấy vạch của dòng sâu hơn (trên/dưới) nhưng chỉ tới mức thụt của dòng nông hơn
    var prev = -1;
    for (i = 0; i < n; i++) {
      if (W[i] >= 0) { prev = i; continue; }
      var next = i + 1;
      while (next < n && W[next] < 0) next++;
      var lo, hi;
      if (prev < 0 && next >= n) { G[i] = []; continue; }
      if (prev < 0) { G[i] = []; continue; }
      if (next >= n) { G[i] = []; continue; }
      if (W[prev] >= W[next]) { hi = prev; lo = next; } else { hi = next; lo = prev; }
      var cap = W[lo];
      if (W[prev] === W[next]) {
        // Thân khối chỉ có dòng trống (function ... end trống, if ... then <trống> end): vẫn vẽ vạch của khối như VS Code
        G[i] = OPEN.test(lines[prev].replace(/--.*$/, '')) && CLOSE.test(lines[next]) ? G[prev].concat([W[prev]]) : G[prev];
      } else G[i] = G[hi].filter(function(x){ return x <= cap; });
    }
    c = { v: v, tab: tab, G: G, W: W };
    cache.set(m, c);
    return c;
  }

  /** <summary>Vạch đang sáng: { col, a, b } (dòng 0-based) của khối chứa con trỏ, hoặc null.</summary> */
  function active(c, line){
    var G = c.G, W = c.W, n = G.length, col = -1, a = line;
    if (line < 0 || line >= n) return null;
    // Con trỏ ở dòng đầu khối (dòng sau thụt sâu hơn) → sáng vạch thân khối ngay dưới nó
    if (W[line] >= 0) {
      var nx = line + 1;
      while (nx < n && W[nx] < 0) nx++;
      if (nx < n && W[nx] > W[line]) { col = W[line]; a = line + 1; }
    }
    if (col < 0) { var g = G[line] || []; if (!g.length) return null; col = g[g.length - 1]; }
    var has = function(i){ return G[i] && G[i].indexOf(col) >= 0; };
    if (!has(a)) return null;
    var b = a;
    while (a > 0 && has(a - 1)) a--;
    while (b < n - 1 && has(b + 1)) b++;
    return { col: col, a: a, b: b };
  }
  //#endregion

  //#region [Render]
  function on(){ return S.settings.get('indentGuides') !== false; }

  /** <summary>Gắn lớp vạch cho một editor (gọi một lần khi tạo editor).</summary> */
  function attach(ed){
    var layer = document.createElement('div'), raf = 0, last = '';
    layer.className = 'ig-layer';
    layer.setAttribute('aria-hidden', 'true');
    var me = { ed: ed, update: schedule };
    eds.push(me);

    /** <summary>Đặt lớp vào ngay dưới phần chữ (Monaco có thể dựng lại DOM khi đổi model).</summary> */
    function mount(){
      var dom = ed.getDomNode(), lc = dom && dom.querySelector('.lines-content'), vl = lc && lc.querySelector(':scope > .view-lines');
      if (!lc) return false;
      if (layer.parentNode !== lc) lc.insertBefore(layer, vl || lc.firstChild);
      return true;
    }
    function schedule(){ if (!raf) raf = requestAnimationFrame(update); }

    function update(){
      raf = 0;
      var m = ed.getModel();
      if (!m || !on() || !mount()) { if (last) { layer.innerHTML = ''; last = ''; } return; }
      var c = guidesOf(m), vr = ed.getVisibleRanges(), pos = ed.getPosition();
      var fi = ed.getOption(monaco.editor.EditorOption.fontInfo), cw = fi.spaceWidth || fi.typicalHalfwidthCharacterWidth;
      var act = pos ? active(c, pos.lineNumber - 1) : null;
      // Danh sách dòng đang thấy (bỏ dòng bị gập)
      var lines = [];
      vr.forEach(function(r){ for (var ln = r.startLineNumber; ln <= r.endLineNumber; ln++) lines.push(ln); });
      var runs = [], open = {}; // cột → dòng bắt đầu đoạn (dòng bị gập ở giữa vẫn nối liền)
      function close(col, endLn){ runs.push([col, open[col], endLn]); delete open[col]; }
      for (var k = 0; k < lines.length; k++) {
        var ln = lines[k], g = c.G[ln - 1] || [], seen = {};
        g.forEach(function(col){ seen[col] = 1; if (open[col] == null) open[col] = ln; });
        for (var col in open) if (!seen[col]) close(+col, lines[k - 1]);
      }
      for (var col2 in open) close(+col2, lines[lines.length - 1]);
      var html = runs.map(function(r){
        var top = ed.getTopForLineNumber(r[1]), bot = ed.getBottomForLineNumber(r[2]);
        var hot = act && r[0] === act.col && r[1] <= act.b + 1 && r[2] >= act.a + 1;
        return '<i class="ig' + (hot ? ' ig-on' : '') + '" style="top:' + top + 'px;height:' + (bot - top) + 'px;left:' + Math.round(r[0] * cw) + 'px"></i>';
      }).join('');
      if (html !== last) { layer.innerHTML = html; last = html; }
    }

    ed.onDidChangeModel(function(){ last = ''; layer.innerHTML = ''; schedule(); });
    ed.onDidChangeModelContent(schedule);
    ed.onDidChangeModelOptions(schedule);
    ed.onDidChangeCursorPosition(schedule);
    ed.onDidScrollChange(schedule);
    ed.onDidLayoutChange(schedule);
    ed.onDidChangeConfiguration(schedule);
    if (ed.onDidChangeHiddenAreas) ed.onDidChangeHiddenAreas(schedule);
    ed.onDidContentSizeChange(schedule);
    ed.onDidDispose(function(){ var i = eds.indexOf(me); if (i >= 0) eds.splice(i, 1); });
    schedule();
  }
  //#endregion

  S.settings.on(function(k){ if (k === 'indentGuides' || k === 'font' || k === 'fontSize' || k === 'zoom') eds.forEach(function(x){ x.update(); }); });

  S.indentGuides = { attach: attach, guidesOf: guidesOf, active: active };
})(window.Studio = window.Studio || {});
