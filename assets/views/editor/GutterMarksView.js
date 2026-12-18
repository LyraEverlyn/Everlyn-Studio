/**
 * <summary>
 * [Gutter marks] Biểu tượng lỗi / cảnh báo ở lề trái, sát ngay bên trái con số dòng (vẽ bằng ::before của ô số dòng):
 * - Dòng có lỗi: dấu X đỏ; dòng chỉ có cảnh báo: tam giác vàng. Một dòng có cả hai thì chỉ hiện lỗi.
 * - Bấm vào số dòng có biểu tượng: mở khung xem vấn đề ngay tại dòng (rê chuột lên chỗ gạch chân để đọc nhanh).
 * - Lấy từ marker của mọi nguồn (DiagnosticService.js...), cập nhật khi marker đổi.
 * Bật/tắt: Editor settings › Features › View › Problem icons beside lines (tắt thì cột số dòng hẹp lại như cũ).
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';

  var eds = [];
  // Bề rộng (em = cỡ chữ code), khớp với GutterMarksView.css: ô biểu tượng = khe .4 + icon .85 + khe .15 (mũi tên đã có lề trong ô của nó); ô mũi tên = khe .3 + mũi tên 1.15 + khe .45
  var W_ICON = 1.4, W_FOLD = 1.9, W_NOFOLD = .6;

  function on(){ return S.settings.get('gutterIcons') !== false; }

  /** <summary>Decoration cho từng dòng có lỗi / cảnh báo của model (mức nặng nhất của dòng thắng).</summary> */
  function decorationsOf(m){
    var Sev = monaco.MarkerSeverity, by = Object.create(null);
    monaco.editor.getModelMarkers({ resource: m.uri }).forEach(function(mk){
      if (mk.severity !== Sev.Error && mk.severity !== Sev.Warning) return;
      var ln = mk.startLineNumber, r = by[ln] || (by[ln] = { sev: 0 });
      if (mk.severity > r.sev) r.sev = mk.severity;
    });
    return Object.keys(by).map(function(ln){
      var r = by[ln], err = r.sev === Sev.Error;
      return {
        range: new monaco.Range(+ln, 1, +ln, 1),
        options: {
          lineNumberClassName: 'gm-mark ' + (err ? 'gm-err' : 'gm-warn'),
          stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges
        }
      };
    });
  }

  /** <summary>Mở khung xem vấn đề (như Alt+F8) cho vấn đề nặng nhất của dòng ln.</summary> */
  function openAt(ed, ln){
    var m = ed.getModel();
    if (!m) return;
    var mk = monaco.editor.getModelMarkers({ resource: m.uri }).filter(function(x){ return x.startLineNumber === ln && x.severity >= monaco.MarkerSeverity.Warning; })
      .sort(function(a, b){ return b.severity - a.severity || a.startColumn - b.startColumn; })[0];
    if (!mk) return;
    ed.setPosition({ lineNumber: ln, column: mk.startColumn });
    ed.focus();
    var mc = ed.getContribution && ed.getContribution('editor.contrib.markerController');
    // showAtMarker của Monaco xếp lỗi trước cảnh báo nên có thể nhảy sang lỗi dòng khác: chọn lại đúng vấn đề của dòng này
    // (dùng phần nội bộ markerController: _model, _widget; bản Monaco khác thiếu thì dùng lệnh "vấn đề kế tiếp")
    if (mc && mc.showAtMarker) {
      try {
        mc.showAtMarker(mk);
        var hit = mc._model && mc._model.find(m.uri, { lineNumber: mk.startLineNumber, column: mk.startColumn });
        if (hit && mc._widget && hit.marker.startLineNumber === ln) mc._widget.showAtMarker(hit.marker, hit.index, hit.total);
        return;
      } catch (err) { /* bản Monaco khác */ }
    }
    ed.setPosition({ lineNumber: ln, column: 1 });
    ed.trigger('gutter', 'editor.action.marker.next', null);
  }

  /** <summary>Gắn biểu tượng lề cho một editor (gọi một lần khi tạo editor).</summary> */
  function attach(ed){
    var col = ed.createDecorationsCollection(), raf = 0, pending = 0;
    var me = { ed: ed, update: schedule, size: size, wide: null, key: '' };
    eds.push(me);
    function schedule(){ if (!raf) raf = requestAnimationFrame(update); }
    function update(){
      raf = 0;
      var m = ed.getModel(), list = m && on() ? decorationsOf(m) : [], wide = list.length > 0;
      col.set(list);
      me.wide = wide;
      size();
    }
    // Bề rộng lề sau con số, tính theo cỡ chữ (em) để mọi mức zoom giữ cùng tỉ lệ (cùng số đo với GutterMarksView.css):
    // không lỗi: khe + mũi tên + khe; có lỗi / cảnh báo: thêm ô biểu tượng. Monaco tự cộng 16px khi bật thu gọn nên trừ ra.
    function size(){
      var O = monaco.editor.EditorOption, fs = ed.getOption(O.fontInfo).fontSize;
      var fold = ed.getOption(O.folding) && ed.getOption(O.showFoldingControls) !== 'never';
      var em = (me.wide ? W_ICON : 0) + (fold ? W_FOLD : W_NOFOLD);
      var px = Math.max(0, Math.round(fs * em) - (fold ? 16 : 0));
      // Cỡ chữ + chiều cao dòng cho CSS (bóng đèn sửa nhanh to theo chữ, căn giữa dòng)
      var dom0 = ed.getDomNode();
      if (dom0) { dom0.style.setProperty('--gm-fs', fs + 'px'); dom0.style.setProperty('--gm-lh', ed.getOption(O.lineHeight) + 'px'); }
      var key = px + '|' + me.wide;
      if (key === me.key && ed.getOption(O.lineDecorationsWidth) === px) return;
      me.key = key;
      ed.updateOptions({ lineDecorationsWidth: px });
      var dom = ed.getDomNode(); if (dom) dom.classList.toggle('gm-wide', !!me.wide);
    }
    var sub = monaco.editor.onDidChangeMarkers(function(uris){
      var m = ed.getModel();
      if (m && uris.some(function(u){ return String(u) === String(m.uri); })) schedule();
    });
    ed.onDidChangeModel(schedule);
    ed.onDidChangeConfiguration(function(e){
      var O = monaco.editor.EditorOption;
      if (e.hasChanged(O.fontInfo) || e.hasChanged(O.lineHeight) || e.hasChanged(O.folding) || e.hasChanged(O.showFoldingControls) || e.hasChanged(O.lineDecorationsWidth)) size();
    });
    // Bấm biểu tượng: mở khung xem vấn đề (như Alt+F8) ở đúng dòng đó
    ed.onMouseDown(function(e){
      var tg = e.target;
      if (!tg || tg.type !== monaco.editor.MouseTargetType.GUTTER_LINE_NUMBERS || !tg.position) return;
      var el = tg.element;
      if (!el || !el.closest || !el.closest('.gm-mark')) return;
      pending = tg.position.lineNumber;
    });
    // Monaco chọn cả dòng khi bấm số dòng (xong lúc nhả chuột): đợi nhả chuột rồi mới đặt con trỏ và mở khung
    ed.onMouseUp(function(){
      if (!pending) return;
      var ln = pending; pending = 0;
      setTimeout(function(){ openAt(ed, ln); }, 0);
    });
    ed.onDidDispose(function(){ sub.dispose(); var i = eds.indexOf(me); if (i >= 0) eds.splice(i, 1); });
    schedule();
  }

  // Cài đặt đổi: editors đặt lại mọi tùy chọn Monaco (không có lineDecorationsWidth), vẽ lại để giữ đúng bề rộng lề
  S.settings.on(function(){ eds.forEach(function(x){ x.key = ''; x.update(); }); });

  S.gutterMarks = { attach: attach };
})(window.Studio = window.Studio || {});
