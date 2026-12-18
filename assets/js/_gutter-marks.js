/**
 * <summary>
 * [Gutter marks] Biểu tượng lỗi / cảnh báo ở lề trái, ngay trước số dòng (cột glyph của Monaco):
 * - Dòng có lỗi: dấu X đỏ; dòng chỉ có cảnh báo: tam giác vàng. Một dòng có cả hai thì chỉ hiện lỗi.
 * - Rê chuột lên biểu tượng: hiện mọi lỗi / cảnh báo của dòng đó. Bấm: mở khung xem vấn đề ngay tại dòng.
 * - Lấy từ marker của mọi nguồn (_diagnostics.js...), cập nhật khi marker đổi.
 * Bật/tắt: Editor settings › Features › View › Problem icons beside lines (tắt thì ẩn luôn cột glyph).
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';

  var eds = [];

  function on(){ return S.settings.get('gutterIcons') !== false; }

  /** <summary>Decoration cho từng dòng có lỗi / cảnh báo của model (mức nặng nhất của dòng thắng).</summary> */
  function decorationsOf(m){
    var Sev = monaco.MarkerSeverity, by = Object.create(null);
    monaco.editor.getModelMarkers({ resource: m.uri }).forEach(function(mk){
      if (mk.severity !== Sev.Error && mk.severity !== Sev.Warning) return;
      var ln = mk.startLineNumber, r = by[ln] || (by[ln] = { sev: 0, msgs: [] });
      if (mk.severity > r.sev) r.sev = mk.severity;
      r.msgs.push((mk.severity === Sev.Error ? '$(error) ' : '$(warning) ') + String(mk.message).split('\n')[0].replace(/[\\`*_[\]<>]/g, '\\$&'));
    });
    return Object.keys(by).map(function(ln){
      var r = by[ln], err = r.sev === Sev.Error;
      return {
        range: new monaco.Range(+ln, 1, +ln, 1),
        options: {
          glyphMarginClassName: 'gm-mark ' + (err ? 'gm-err' : 'gm-warn'),
          glyphMarginHoverMessage: { value: r.msgs.slice(0, 8).join('\n\n'), supportThemeIcons: true },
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
    var me = { ed: ed, update: schedule };
    eds.push(me);
    function schedule(){ if (!raf) raf = requestAnimationFrame(update); }
    function update(){
      raf = 0;
      var m = ed.getModel();
      col.set(m && on() ? decorationsOf(m) : []);
    }
    var sub = monaco.editor.onDidChangeMarkers(function(uris){
      var m = ed.getModel();
      if (m && uris.some(function(u){ return String(u) === String(m.uri); })) schedule();
    });
    ed.onDidChangeModel(schedule);
    // Bấm biểu tượng: mở khung xem vấn đề (như Alt+F8) ở đúng dòng đó
    ed.onMouseDown(function(e){
      var tg = e.target;
      if (!tg || tg.type !== monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN || !tg.position) return;
      var el = tg.element;
      if (!el || !el.classList || !el.classList.contains('gm-mark')) return;
      pending = tg.position.lineNumber;
    });
    // Monaco chọn cả dòng khi bấm lề (xong lúc nhả chuột): đợi nhả chuột rồi mới đặt con trỏ và mở khung
    ed.onMouseUp(function(){
      if (!pending) return;
      var ln = pending; pending = 0;
      setTimeout(function(){ openAt(ed, ln); }, 0);
    });
    ed.onDidDispose(function(){ sub.dispose(); var i = eds.indexOf(me); if (i >= 0) eds.splice(i, 1); });
    schedule();
  }

  S.settings.on(function(k){ if (k === 'gutterIcons') eds.forEach(function(x){ x.update(); }); });

  S.gutterMarks = { attach: attach };
})(window.Studio = window.Studio || {});
