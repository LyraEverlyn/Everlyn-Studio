/**
 * <summary>
 * [Editorbar] Thanh dưới của từng nhóm editor (bố cục giống thanh dưới editor của Visual Studio, giao diện theo Studio):
 * - Zoom theo %, bấm để chọn mức (dùng chung các nấc cỡ chữ của S.settings).
 * - Số lỗi/cảnh báo của tệp (marker của Monaco), bấm để nhảy tới lỗi, mũi tên lên/xuống = lỗi trước/sau.
 * - Nút "# ID": chèn / chọn lại ID khối, vật phẩm, sinh vật (InsertIdView.js).
 * - Dọn code: định dạng (nếu có formatter cho Lua), chuẩn hóa thụt lề, bỏ khoảng trắng cuối dòng, một dòng trống cuối tệp.
 * - Ln/Ch của con trỏ, thụt lề (SPC/TAB, cỡ), kiểu xuống dòng (CRLF/LF), mã hóa (UTF-8 / UTF-8 with BOM, lưu đúng BOM).
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';
  var E = S.editors, W = S.Workspace, t = S.i18n.t, tn = S.i18n.tn;

  //#region [Render]
  /** <summary>Dựng khung thanh dưới (một lần cho mỗi nhóm).</summary> */
  function build(g){
    g.foot.innerHTML =
      '<button class="ef-btn ef-zoom" data-f="zoom"><span></span><i class="fa-solid fa-chevron-down"></i></button>' +
      '<button class="ef-btn ef-issues" data-f="issues"></button>' +
      '<span class="ef-nav"><button class="ef-btn" data-f="prev"><i class="fa-solid fa-chevron-up"></i></button>' +
        '<button class="ef-btn" data-f="next"><i class="fa-solid fa-chevron-down"></i></button></span>' +
      '<span class="ef-sep"></span>' +
      '<button class="ef-btn ef-event" data-f="event"><i class="fa-solid fa-bolt"></i> <span></span></button>' +
      '<button class="ef-btn ef-id" data-f="id"><i class="fa-solid fa-hashtag"></i> ID</button>' +
      '<button class="ef-btn ef-clean" data-f="clean"><i class="fa-solid fa-broom"></i></button>' +
      '<span class="ef-gap"></span>' +
      '<span class="ef-pos"></span>' +
      '<button class="ef-btn" data-f="indent"></button>' +
      '<button class="ef-btn" data-f="eol"></button>' +
      '<button class="ef-btn" data-f="enc"></button>';
    g.foot.addEventListener('click', function(e){
      var b = e.target.closest('[data-f]');
      if (b && ACT[b.dataset.f]) ACT[b.dataset.f](g, b);
    });
  }

  /** <summary>Cập nhật thanh dưới của một nhóm theo tệp đang mở.</summary> */
  function update(g){
    if (!g.foot) return;
    if (!g.foot.firstChild) build(g);
    var ed = g.editor, model = ed && ed.getModel(), path = model && E.pathOf(model);
    g.foot.hidden = !model;
    if (!model) return;
    hookMarkers();
    var q = function(s){ return g.foot.querySelector(s); };
    // Chữ cố định: đặt mỗi lần cập nhật để theo ngôn ngữ giao diện
    q('.ef-zoom').title = t('Zoom (Ctrl+wheel, Ctrl+= / Ctrl+-)');
    q('[data-f=prev]').title = t('Previous issue (Shift+F8)');
    q('[data-f=next]').title = t('Next issue (F8)');
    q('.ef-event span').textContent = t('Event');
    q('.ef-clean').title = t('Code cleanup: format, fix indentation, remove trailing spaces');

    var base = S.settings.get('fontSize'), pct = Math.round(S.settings.fontSize() / base * 100);
    q('.ef-zoom span').textContent = pct + ' %';

    var mk = issues(model), err = mk.filter(function(m){ return m.severity >= 8; }).length, warn = mk.length - err;
    var is = q('.ef-issues');
    is.className = 'ef-btn ef-issues' + (err ? ' err' : warn ? ' warn' : ' ok');
    is.innerHTML = mk.length
      ? (err ? '<i class="fa-solid fa-circle-xmark"></i> ' + err + ' ' : '') + (warn ? '<i class="fa-solid fa-triangle-exclamation"></i> ' + warn : '')
      : '<i class="fa-solid fa-circle-check"></i> ' + S.ui.esc(t('No issues found'));
    is.title = t(mk.length ? 'Go to the next issue (F8)' : 'No errors or warnings in this file');
    q('.ef-nav').hidden = !mk.length;

    var evb = q('.ef-event');
    evb.hidden = !/\.lua$/i.test(path || '') || !S.mwEvents || S.settings.get('eventButton') === false;
    q('.ef-clean').hidden = S.settings.get('cleanButton') === false;
    evb.title = t('Register a Mini World event ({0})', S.settings.get('eventKey'));
    var idb = q('.ef-id');
    idb.hidden = !/\.lua$/i.test(path || '') || !S.mwIds || S.settings.get('idButton') === false;
    idb.title = t('Insert a Mini World ID (block, item, creature, enchantment, skin). On a number: pick another ID ({0})', S.settings.get('idKey'));

    var pos = ed.getPosition() || { lineNumber: 1, column: 1 };
    q('.ef-pos').textContent = t('Ln: {0}, Ch: {1}', pos.lineNumber, pos.column);

    var o = model.getOptions(), ib = q('[data-f=indent]');
    ib.textContent = o.insertSpaces ? 'SPC' : 'TAB';
    ib.title = t(o.insertSpaces ? 'Indentation: spaces, size {0}. Click to change.' : 'Indentation: tabs, size {0}. Click to change.', o.tabSize);
    var eb = q('[data-f=eol]');
    eb.textContent = model.getEOL() === '\r\n' ? 'CRLF' : 'LF';
    eb.title = t('Line endings: {0}. Click to change.', model.getEOL() === '\r\n' ? 'CRLF (Windows)' : 'LF (Unix)');
    var ws = E.workspace(), bom = !!(ws && path && ws.bom[path]), nb = q('[data-f=enc]');
    nb.textContent = bom ? t('UTF-8 with BOM') : 'UTF-8';
    nb.title = t('Encoding: {0}. Click to change.', nb.textContent);
  }

  function updateAll(){ E.groups().forEach(update); }

  /** <summary>Lỗi/cảnh báo của model (bỏ gợi ý mức hint).</summary> */
  function issues(model){ return monaco.editor.getModelMarkers({ resource: model.uri }).filter(function(m){ return m.severity >= 4; }); }

  var markersHooked = false;
  function hookMarkers(){
    if (markersHooked || !window.monaco) return;
    markersHooked = true;
    monaco.editor.onDidChangeMarkers(updateAll);
  }
  //#endregion

  //#region [Menu] Menu bật lên phía trên nút
  function popup(btn, items){
    var r = btn.getBoundingClientRect();
    S.ui.menu(r.left, r.top, items);
    var m = document.getElementById('menu');
    m.style.top = Math.max(4, r.top - m.offsetHeight - 4) + 'px';
  }
  function check(on){ return on ? 'fa-solid fa-check' : ''; }
  //#endregion

  //#region [Actions]
  /** <summary>Chạy một lệnh Monaco trên editor của nhóm.</summary> */
  function run(g, id){ g.editor.focus(); g.editor.trigger('editorbar', id, null); }

  /** <summary>Dọn code: formatter (nếu có) rồi chuẩn hóa thụt lề, bỏ khoảng trắng cuối dòng, đúng một dòng trống cuối tệp. Hoàn tác được bằng Ctrl+Z.</summary> */
  async function cleanup(g){
    var ed = g.editor, model = ed.getModel();
    var fmt = ed.getAction('editor.action.formatDocument');
    if (fmt && fmt.isSupported()) { try { await fmt.run(); } catch(e) {} }
    var o = model.getOptions(), unit = o.insertSpaces ? ' '.repeat(o.tabSize) : '\t', edits = [], n = model.getLineCount(), changed = 0;
    for (var i = 1; i <= n; i++) {
      var line = model.getLineContent(i), lead = /^[ \t]*/.exec(line)[0], body = line.slice(lead.length).replace(/[ \t]+$/, '');
      // Độ rộng thụt lề (tab = tabSize cột) → viết lại theo kiểu đang chọn
      var w = 0; for (var c of lead) w = c === '\t' ? w + o.tabSize - (w % o.tabSize) : w + 1;
      var nl = body ? unit.repeat(Math.floor(w / o.tabSize)) + ' '.repeat(w % o.tabSize) : '';
      var next = nl + body;
      if (next !== line) { edits.push({ range: new monaco.Range(i, 1, i, line.length + 1), text: next }); changed++; }
    }
    // Dòng trống thừa ở cuối tệp: giữ đúng một dòng trống (tệp kết thúc bằng xuống dòng)
    var last = n; while (last > 1 && !model.getLineContent(last).trim() && !model.getLineContent(last - 1).trim()) last--;
    if (last < n) edits.push({ range: new monaco.Range(last, model.getLineMaxColumn(last), n, model.getLineMaxColumn(n)), text: '' });
    else if (model.getLineContent(n).trim()) edits.push({ range: new monaco.Range(n, model.getLineMaxColumn(n), n, model.getLineMaxColumn(n)), text: model.getEOL() });
    if (!edits.length) { S.ui.toast('Nothing to clean up.'); return; }
    ed.pushUndoStop(); ed.executeEdits('cleanup', edits); ed.pushUndoStop();
    S.ui.toast(changed ? tn(changed, 'Cleaned up {0} line. Ctrl+Z to undo.', 'Cleaned up {0} lines. Ctrl+Z to undo.') : t('Cleaned up the end of the file. Ctrl+Z to undo.'), 'ok');
  }

  var ACT = {
    /** <summary>Mở hộp "Register event" cho editor của nhóm này.</summary> */
    event: function(g){ if (g.editor) g.editor.focus(); S.mwEvents.form(); },
    /** <summary>Mở hộp "Insert ID" cho editor của nhóm này.</summary> */
    id: function(g){ if (g.editor) g.editor.focus(); S.mwIds.form(); },
    zoom: function(g, btn){
      var base = S.settings.get('fontSize'), cur = S.settings.fontSize(), sizes = S.settings.SIZES, b = 0;
      sizes.forEach(function(s, i){ if (Math.abs(s - base) < Math.abs(sizes[b] - base)) b = i; });
      var items = sizes.map(function(s, i){
        return { label: Math.round(s / base * 100) + ' %' + (i === b ? ' ' + t('(default)') : ''), icon: check(s === cur), run: function(){ S.settings.set('zoom', i - b); } };
      }).reverse();
      popup(btn, items);
    },
    issues: function(g){ if (issues(g.editor.getModel()).length) run(g, 'editor.action.marker.next'); },
    next: function(g){ run(g, 'editor.action.marker.next'); },
    prev: function(g){ run(g, 'editor.action.marker.prev'); },
    clean: function(g){ cleanup(g); },
    indent: function(g, btn){
      var model = g.editor.getModel(), o = model.getOptions();
      function set(x){ model.updateOptions(x); update(g); }
      popup(btn, [
        { label: 'Indent using spaces', icon: check(o.insertSpaces), run: function(){ set({ insertSpaces: true }); } },
        { label: 'Indent using tabs', icon: check(!o.insertSpaces), run: function(){ set({ insertSpaces: false }); } },
        '-',
        { label: 'Size 2', icon: check(o.tabSize === 2), run: function(){ set({ tabSize: 2, indentSize: 2 }); } },
        { label: 'Size 4', icon: check(o.tabSize === 4), run: function(){ set({ tabSize: 4, indentSize: 4 }); } },
        { label: 'Size 8', icon: check(o.tabSize === 8), run: function(){ set({ tabSize: 8, indentSize: 8 }); } },
        '-',
        { label: 'Convert indentation to spaces', icon: 'fa-solid fa-arrow-right-long', run: function(){ run(g, 'editor.action.indentationToSpaces'); } },
        { label: 'Convert indentation to tabs', icon: 'fa-solid fa-arrow-right-long', run: function(){ run(g, 'editor.action.indentationToTabs'); } },
        { label: 'Detect from content', icon: 'fa-solid fa-wand-magic-sparkles', run: function(){ run(g, 'editor.action.detectIndentation'); update(g); } }
      ]);
    },
    eol: function(g, btn){
      var model = g.editor.getModel(), crlf = model.getEOL() === '\r\n', SEQ = monaco.editor.EndOfLineSequence;
      function set(v){ model.pushEOL(v); update(g); } // đổi nội dung nên tệp thành "chưa lưu"
      popup(btn, [
        { label: 'CRLF (Windows)', icon: check(crlf), run: function(){ if (!crlf) set(SEQ.CRLF); } },
        { label: 'LF (Unix, macOS)', icon: check(!crlf), run: function(){ if (crlf) set(SEQ.LF); } }
      ]);
    },
    enc: function(g, btn){
      var ws = E.workspace(), path = E.pathOf(g.editor.getModel());
      if (!ws || !path) return;
      var bom = !!ws.bom[path];
      /** <summary>Đổi mã hóa rồi lưu ngay (giống "Save with encoding").</summary> */
      function set(on){
        if (on === bom) return;
        if (on) ws.bom[path] = 1; else delete ws.bom[path];
        E.save(path).then(function(ok){
          if (ok) S.ui.toast(t('Saved {0} as {1}.', W.baseOf(path), on ? t('UTF-8 with BOM') : 'UTF-8'), 'ok');
          updateAll();
        });
      }
      popup(btn, [
        { label: 'UTF-8', icon: check(!bom), run: function(){ set(false); } },
        { label: 'UTF-8 with BOM', icon: check(bom), run: function(){ set(true); } }
      ]);
    }
  };
  //#endregion

  E.hooks.foot = update;
  S.i18n.on(updateAll);
  E.hooks.zoom = updateAll; // cỡ chữ/zoom đổi ở bất kỳ đâu
})(window.Studio = window.Studio || {});
