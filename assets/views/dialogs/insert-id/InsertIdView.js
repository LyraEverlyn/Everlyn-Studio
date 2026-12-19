/**
 * <summary>
 * [MW IDs] ID khối, vật phẩm, sinh vật, phù phép, skin của Mini World trong Everlyn Studio:
 * - Dữ liệu: assets/data/ids/<loại>.json { format: 'everlyn-studio-ids', v, lang, rows: [[id, tên, mô tả?], ...] }, chỉ tải khi cần.
 *   Mô tả có thể bỏ trống (skin); mô tả nhiều dòng (phù phép: từng cấp) giữ xuống dòng.
 *   Thêm loại mới: thêm một mục vào CATS (và tệp .json cùng dạng), không phải sửa chỗ nào khác.
 * - Hộp "Insert ID" (phím tắt mặc định Ctrl+Alt+I, đổi trong Editor settings, hoặc nút # ID trên thanh dưới editor):
 *   đầu hộp giống hộp cài đặt (tiêu đề trái, ô tìm viên thuốc ở giữa, X phải), ba khung cùng mép:
 *   loại | danh sách gọn (ảnh nhỏ, ID, tên; số kết quả ở đầu, chia trang ở đáy) | khung xem (ảnh lớn, mô tả, "Sẽ chèn").
 *   Ảnh khối / vật phẩm lấy theo ID từ kho ảnh MWItemjpg, ảnh skin từ kho Mini-World-Assets (xem IMG). Tìm theo tên (không cần dấu), số ID hoặc mô tả,
 *   chèn số ID (kèm tên trong chú thích nếu muốn).
 *   Con trỏ đang ở trên một số: hộp mở sẵn ID đó và nút chính thành "Replace" (chọn lại ID).
 * - Đoán loại theo ngữ cảnh: tên tham số của hàm đang gọi (blockid, itemid, actorid...) hoặc tên biến được gán (local blockid = 12).
 * - Hover trên số ở các chỗ đó: tên và mô tả. Gợi ý code ở các chỗ đó: gõ tên khối/vật phẩm, chọn thì chèn số ID.
 * Mọi phần bật/tắt được trong Editor settings › Features.
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';

  //#region [Config]
  var BASE = 'assets/data/ids/';
  var t = S.i18n.t; // chữ giao diện của hộp Insert ID (tên khối/vật phẩm/sinh vật chưa có bản dịch riêng)
  /**
   * <summary>Các loại ID. param = tên tham số / tên biến thuộc loại này. Loại sau (trong danh sách) không ghi đè loại trước.</summary>
   */
  var CATS = [
    { id: 'block', name: 'Blocks', one: 'Block', icon: 'fa-solid fa-cube', file: 'blocks.json', img: 'MWItem', param: /block(?!range)/i },
    { id: 'item', name: 'Items', one: 'Item', icon: 'fa-solid fa-gem', file: 'items.json', img: 'MWItem', param: /item(?!num|ix|cnt|count)|equipid/i },
    { id: 'creature', name: 'Creatures', one: 'Creature', icon: 'fa-solid fa-paw', file: 'creatures.json', param: /^(target)?actorid$|creature(?!s?group)|monster|mobid/i },
    // Actor:addEnchant(objid, slot, enchantId, enchantLevel) / removeEnchant: enchantId (không phải enchantLevel)
    { id: 'enchant', name: 'Enchantments', one: 'Enchantment', icon: 'fa-solid fa-wand-magic-sparkles', file: 'enchant.json', param: /enchant(?!s?(level|lv|lvl|list|num|count))/i },
    // Player:openDevGoodsSkinBuyDialog(playerid, skin, desc) / openDevGoodsSkinDetail
    { id: 'skin', name: 'Skins', one: 'Skin', icon: 'fa-solid fa-shirt', file: 'skin.json', img: 'skin', param: /^skin(id)?$|skinid/i }
  ];
  /**
   * <summary>Nguồn ảnh theo ID. Loại có img: '<tên nguồn>' mới hiện ảnh.
   * MWItem: khối / vật phẩm (JPG 103×103, khối và vật phẩm dùng chung số ID).
   * skin: kho Mini-World-Assets (Skin/skin_<id>.png, PNG 128×128 nền trong).
   * Không phải ID nào cũng có ảnh (404): hiện ô icon thay thế và nhớ lại (theo URL) để không tải lại trong phiên.</summary>
   */
  var IMG = {
    MWItem: function(id){ return 'https://raw.githubusercontent.com/Minisquid2718/MWItemjpg/refs/heads/main/' + id + '.jpg'; },
    skin: function(id){ return 'https://raw.githubusercontent.com/LyraEverlyn/Mini-World-Assets/main/Skin/skin_' + id + '.png'; }
  };
  var noImg = new Set();
  /** <summary>Số dòng mỗi trang của hộp chọn (nút mũi tên để sang trang).</summary> */
  var PAGE = 200;
  //#endregion

  //#region [Data]
  var data = {}, loading = {};
  function cat(id){ return CATS.filter(function(c){ return c.id === id; })[0] || null; }

  /** <summary>Bỏ dấu tiếng Việt + chữ thường, để tìm "cat lun" ra "Cát Lún".</summary> */
  function fold(s){ return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'd').toLowerCase(); }
  /** <summary>Bỏ mã màu / định dạng của Mini World (#cRRGGBB, #R, #n...) khỏi mô tả để hiển thị. Giữ xuống dòng (mô tả từng cấp phù phép).</summary> */
  function plain(s){
    return String(s || '').replace(/#c[0-9a-fA-F]{0,6}/g, '').replace(/#[WKRGBYLnbr]/g, ' ').replace(/\r/g, '')
      .split('\n').map(function(l){ return l.replace(/\s+/g, ' ').trim(); }).filter(Boolean).join('\n');
  }

  /**
   * <summary>Tải một loại (một lần). Trả Promise { rows, byId: Map, keys: chuỗi tìm đã bỏ dấu }.</summary>
   */
  function load(id){
    if (data[id]) return Promise.resolve(data[id]);
    if (loading[id]) return loading[id];
    var c = cat(id);
    if (!c) return Promise.reject(new Error('unknown kind ' + id));
    loading[id] = fetch(BASE + c.file, { cache: 'no-cache', credentials: 'omit' })
      .then(function(r){ if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function(j){
        var rows = (j && j.rows) || [], byId = new Map(), keys = new Array(rows.length);
        rows.forEach(function(r, i){ r[0] = +r[0]; r[1] = String(r[1] || ''); r[2] = plain(r[2]); byId.set(r[0], r); keys[i] = fold(r[1]); });
        delete loading[id];
        return (data[id] = { rows: rows, byId: byId, keys: keys });
      }, function(e){ delete loading[id]; throw e; });
    return loading[id];
  }
  function loadAll(){ return Promise.all(CATS.map(function(c){ return load(c.id).catch(function(){ return null; }); })); }

  /** <summary>Dòng [id, tên, mô tả] của một ID (null nếu chưa tải hoặc không có).</summary> */
  function find(kind, id){ var d = data[kind]; return d ? d.byId.get(+id) || null : null; }
  //#endregion

  //#region [Context] Số ID nằm ở đâu: tham số nào của hàm nào, hoặc gán cho biến tên gì
  /** <summary>Loại ID theo tên tham số / tên biến (null nếu không đoán được).</summary> */
  function kindOfName(n){
    if (!n) return null;
    for (var i = 0; i < CATS.length; i++) if (CATS[i].param.test(n)) return CATS[i].id;
    return null;
  }

  /**
   * <summary>Loại ID cho vị trí pos (trong code, không phải chuỗi/chú thích): theo tham số hàm đang gọi, hoặc biến được gán.</summary>
   * <returns>{ kind, why: 'blockid' (tên tham số/biến) } hoặc null</returns>
   */
  function kindAt(model, pos){
    var path = S.scopes.pathOfModel(model);
    if (!path) return null;
    var an = S.intellisense.analysis(path), off = model.getOffsetAt(pos);
    if (S.luaParse.inCommentOrString(an, off)) return null;
    var ci = null;
    try { ci = S.intellisense.callInfo(model, pos); } catch (e) { ci = null; }
    if (ci) {
      var p = ci.params[ci.index];
      var k = p && kindOfName(p.name);
      return k ? { kind: k, why: p.name, fn: ci.label } : null;
    }
    // local blockid = 12 / item.itemid = 12 / { itemid = 12 } / if blockid == 12
    var line = model.getLineContent(pos.lineNumber), w = model.getWordAtPosition(pos);
    var before = line.slice(0, (w ? w.startColumn : pos.column) - 1);
    var m = /([A-Za-z_]\w*)\s*(?:==|~=|=)\s*$/.exec(before);
    var k2 = m && kindOfName(m[1]);
    return k2 ? { kind: k2, why: m[1] } : null;
  }

  /** <summary>Số nguyên dưới con trỏ: { value, range } hoặc null.</summary> */
  function numberAt(model, pos){
    var line = model.getLineContent(pos.lineNumber), re = /\d+/g, m;
    while ((m = re.exec(line))) {
      var s = m.index + 1, e = s + m[0].length;
      if (pos.column < s || pos.column > e) continue;
      // Không phải một phần của tên (abc12) hay số thực (1.5, 0x1F)
      var pre = line[m.index - 1], post = line[m.index + m[0].length];
      if (pre && /[\w.]/.test(pre)) return null;
      if (post && /[\w.]/.test(post)) return null;
      return { value: +m[0], range: new monaco.Range(pos.lineNumber, s, pos.lineNumber, e) };
    }
    return null;
  }
  //#endregion

  //#region [Hover]
  function L(en, vi){ return S.settings.get('docsLang') === 'vi' ? vi : en; }

  function rowDoc(c, r){
    return '**' + c.one + ' ' + r[0] + '** · ' + r[1] + (r[2] ? '\n\n' + r[2].replace(/\n/g, '  \n') : '') +
      '\n\n*' + L('Pick another ID: ', 'Chọn ID khác: ') + S.settings.get('idKey') + '*';
  }

  function hover(model, pos){
    if (S.settings.get('idHover') === false) return null;
    var n = numberAt(model, pos);
    if (!n) return null;
    var k = kindAt(model, pos);
    if (!k) return null;
    var c = cat(k.kind);
    if (!data[k.kind]) {
      // Chưa tải: tải rồi Monaco hỏi lại lần sau (lần đầu không có popup)
      return load(k.kind).then(function(){ return hover(model, pos); }, function(){ return null; });
    }
    var r = find(k.kind, n.value);
    var md = r ? rowDoc(c, r) : '**' + c.one + ' ' + n.value + '** · *' + L('not in the ID list', 'không có trong danh sách ID') + '*';
    return { range: n.range, contents: [{ value: md }] };
  }
  //#endregion

  //#region [Suggest] Ở chỗ cần ID: gõ tên → chèn số
  function suggest(ctx){
    if (ctx.where !== 'code' || S.settings.get('idSuggest') === false) return [];
    var model = ctx.model, pos = ctx.position;
    var k = kindAt(model, pos);
    if (!k) return [];
    var d = data[k.kind];
    if (!d) { load(k.kind).catch(function(){}); return []; }
    var c = cat(k.kind), K = monaco.languages.CompletionItemKind;
    // Thay cả phần số / chữ vừa gõ
    var line = model.getLineContent(pos.lineNumber), b = /[\w]*$/.exec(line.slice(0, pos.column - 1))[0];
    var range = new monaco.Range(pos.lineNumber, pos.column - b.length, pos.lineNumber, pos.column);
    return d.rows.map(function(r, i){
      return {
        label: { label: r[1], description: c.one + ' ' + r[0] }, kind: K.Value,
        insertText: String(r[0]), filterText: d.keys[i] + ' ' + d.keys[i].replace(/ /g, '') + ' ' + r[1] + ' ' + r[0], range: range,
        documentation: { value: rowDoc(c, r) }, sortText: 'zz' + String(i).padStart(6, '0'), _afterNum: true
      };
    });
  }
  //#endregion

  //#region [Picker] Hộp "Insert ID"
  var last = { kind: 'block', q: {}, sel: {} };
  function esc(s){ return S.ui.esc(s); }

  /** <summary>Kết quả tìm: số = khớp ID trước (đúng rồi đến bắt đầu bằng), rồi tên bắt đầu bằng, tên chứa, mô tả chứa.</summary> */
  function search(d, q){
    q = fold(q).trim();
    if (!q) return { list: d.rows, total: d.rows.length };
    var num = /^\d+$/.test(q), a = [], b = [], cc = [], dd = [], words = q.split(/\s+/);
    d.rows.forEach(function(r, i){
      var id = String(r[0]), key = d.keys[i];
      if (num && id === q) a.push(r);
      else if (num && id.indexOf(q) === 0) b.push(r);
      else if (key.indexOf(q) === 0) b.push(r);
      else if (words.every(function(w){ return key.indexOf(w) >= 0; })) cc.push(r);
      else if (!num && q.length > 2 && fold(r[2]).indexOf(q) >= 0) dd.push(r);
    });
    var list = a.concat(b, cc, dd);
    return { list: list, total: list.length };
  }

  /** <summary>Chèn / thay ID trong editor. Thay cả chú thích tên cũ --[[...]] ngay sau số (nếu có).</summary> */
  /** <summary>Chữ sẽ chèn cho một ID: số, kèm tên trong chú thích nếu chọn.</summary> */
  function textOf(r, withName){ return String(r[0]) + (withName ? ' --[[' + r[1].replace(/\]\]/g, '] ]') + ']]' : ''); }

  function put(editor, range, r, withName){
    var model = editor.getModel(), text = textOf(r, withName);
    var rg = range || editor.getSelection();
    if (range) {
      var rest = model.getLineContent(range.startLineNumber).slice(range.endColumn - 1), m = /^\s*--\[\[[^\]]*\]\]/.exec(rest);
      if (m) rg = new monaco.Range(range.startLineNumber, range.startColumn, range.startLineNumber, range.endColumn + m[0].length);
    }
    editor.focus();
    editor.pushUndoStop();
    editor.executeEdits('mw-ids', [{ range: rg, text: text, forceMoveMarkers: true }]);
    editor.pushUndoStop();
  }

  /** <summary>Ô ảnh của một ID. Mọi loại đều có ô; loại chưa có nguồn ảnh (img không bật) hoặc ID thiếu ảnh: ô icon của loại. cls: idp-thumb (danh sách) hoặc idp-hero-im (khung xem).</summary> */
  function imgHtml(c, id, cls){
    var src = c.img && IMG[c.img] ? IMG[c.img](id) : null;
    if (!src || noImg.has(src)) return '<span class="idp-im ' + cls + ' none"><i class="' + c.icon + '"></i></span>';
    return '<span class="idp-im ' + cls + ' im-' + c.img + '"><img src="' + src + '" alt="" loading="lazy" decoding="async" data-img="' + id + '"></span>';
  }

  /** <summary>Định dạng số theo ngôn ngữ giao diện (2,040 / 2.040).</summary> */
  function nf(){ return S.i18n.lang() === 'vi' ? 'vi-VN' : 'en-US'; }

  /** <summary>Mở hộp chọn ID. Cần một editor đang mở.</summary> */
  function form(){
    var editor = S.editors.editor && S.editors.editor();
    if (!editor || !editor.getModel()) { S.ui.toast(t('Open a script first, then press {0} to insert an ID.', S.settings.get('idKey')), 'err'); return; }
    var model = editor.getModel(), pos = editor.getPosition(), sel = editor.getSelection();
    var at = sel && sel.isEmpty() ? numberAt(model, pos) : null, ctx = null;
    try { ctx = kindAt(model, pos); } catch (e) { ctx = null; }
    var kind = ctx ? ctx.kind : last.kind, pick = at ? at.value : null;

    var title = at ? 'Pick another ID' : 'Insert ID', ok0 = at ? 'Replace' : 'Insert';
    var html =
      '<div class="idp-root">' +
      // Đầu hộp giống hộp cài đặt: tiêu đề trái, ô tìm (viên thuốc) ở giữa, X phải
      '<div class="sd-head"><h3>' + esc(t(title)) + '</h3>' +
        '<div class="field sd-find"><i class="fa-solid fa-magnifying-glass"></i><input id="idpQ" type="search" spellcheck="false" autocomplete="off" placeholder="' + esc(t('Search by name, ID or description')) + '" aria-label="' + esc(t('Search by name, ID or description')) + '"></div>' +
        '<button class="sd-x" data-x="cancel" title="' + esc(t('Close (Esc)')) + '" aria-label="' + esc(t('Close')) + '"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div class="side-dlg idp idp3">' +
        '<div class="th-tabs side-tabs" role="tablist" aria-orientation="vertical">' + CATS.map(function(c){
          return '<button role="tab" data-idk="' + c.id + '"><i class="' + c.icon + '"></i> <span>' + esc(t(c.name)) + '</span><small data-cnt="' + c.id + '"></small></button>';
        }).join('') + '</div>' +
        // Một khung: ngữ cảnh + số kết quả ở đầu, danh sách cuộn ở giữa, chia trang ở đáy
        '<div class="idp-card">' +
          '<div class="idp-top">' +
            (ctx ? '<p class="idp-ctx"><i class="fa-solid fa-location-crosshairs"></i> ' + esc(t(ctx.fn ? 'Here the code expects {0} ({1} of {2})' : 'Here the code expects {0} ({1})', t(cat(ctx.kind).name).toLowerCase(), ctx.why, ctx.fn)) + '</p>' : '<b class="idp-kind" id="idpKind"></b>') +
            '<span class="idp-count" id="idpCount"></span>' +
          '</div>' +
          '<div class="evf-list idp-list" id="idpList" role="listbox" tabindex="-1"></div>' +
          '<div class="idp-pager" id="idpPager">' +
            '<button class="btn idp-pg" data-pg="-1" title="' + esc(t('Previous page (Alt+←)')) + '"><i class="fa-solid fa-chevron-left"></i></button>' +
            '<span id="idpMore"></span>' +
            '<button class="btn idp-pg" data-pg="1" title="' + esc(t('Next page (Alt+→)')) + '"><i class="fa-solid fa-chevron-right"></i></button>' +
          '</div>' +
        '</div>' +
        // Khung xem: ảnh lớn, tên, ID, mô tả đầy đủ; "Sẽ chèn" ghim ở đáy
        '<div class="idp-card idp-det" id="idpDet"></div>' +
      '</div>' +
      // Chân hộp: tùy chọn chú thích tên bên trái, nút bên phải
      '<div class="dlg-acts idp-acts">' +
        '<label class="idp-opt"><input type="checkbox" id="idpName"' + (S.prefs.get('idComment', false) ? ' checked' : '') + '> ' + t('Add the name as a comment, like {0}', '<code>12 --[[' + esc(t('Name')) + ']]</code>') + '</label>' +
        '<button class="btn" data-x="cancel">' + esc(t('Cancel')) + '</button><button class="btn btn-primary" data-x="ok">' + esc(t(ok0)) + '</button>' +
      '</div>' +
      '</div>';

    var cur = null, shownList = [], page = 0;
    S.ui.dialog({
      title: title, html: html, ok: ok0, wide: true, bare: true,
      onOpen: function(d){
        d.classList.add('idp-dlg');
        var q = d.querySelector('#idpQ'), list = d.querySelector('#idpList'), more = d.querySelector('#idpMore'), pager = d.querySelector('#idpPager');
        var count = d.querySelector('#idpCount'), kindEl = d.querySelector('#idpKind'), det = d.querySelector('#idpDet');
        // Ảnh không có (404): đổi thành ô icon, nhớ lại để lần sau không tải nữa
        d.addEventListener('error', function(e){
          var im = e.target;
          if (!im || im.tagName !== 'IMG' || !im.dataset.img) return;
          noImg.add(im.getAttribute('src'));
          var box = im.parentNode; box.classList.add('none'); box.innerHTML = '<i class="' + cat(kind).icon + '"></i>';
        }, true);
        function tab(k){
          kind = k; last.kind = k;
          d.querySelectorAll('[data-idk]').forEach(function(b){ var on = b.dataset.idk === k; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
          q.value = last.q[k] || '';
          if (kindEl) kindEl.innerHTML = '<i class="' + cat(k).icon + '"></i> ' + esc(t(cat(k).name));
          count.textContent = '';
          /** <summary>ID mở sẵn: số dưới con trỏ (nếu có trong loại này), không thì ID chọn lần trước. Chạy lại khi dữ liệu vừa tải xong.</summary> */
          function startAt(){ cur = pick != null && find(k, pick) ? pick : last.sel[k] || null; pick = null; }
          if (!data[k]) {
            cur = null;
            list.innerHTML = '<p class="evf-empty"><i class="fa-solid fa-spinner fa-spin"></i> ' + esc(t('Loading…')) + '</p>'; pager.hidden = true; detail();
            load(k).then(function(){ if (kind === k) { startAt(); counts(); render(); } }, function(){ if (kind === k) list.innerHTML = '<p class="evf-empty">' + esc(t('Could not load the list. Check your connection and try again.')) + '</p>'; });
            return;
          }
          startAt();
          render();
        }
        function counts(){ CATS.forEach(function(c){ var s = d.querySelector('[data-cnt="' + c.id + '"]'); if (s && data[c.id]) s.textContent = data[c.id].rows.length.toLocaleString(nf()); }); }
        /**
         * <summary>Vẽ một trang kết quả. to: số trang muốn đến (bỏ trống = trang có dòng đang chọn).</summary>
         */
        function render(to){
          var dd = data[kind];
          if (!dd) return;
          var c = cat(kind), res = search(dd, q.value), pages = Math.max(1, Math.ceil(res.total / PAGE));
          var r0 = cur != null ? dd.byId.get(cur) : null, at = r0 ? res.list.indexOf(r0) : -1;
          if (to != null) { page = Math.max(0, Math.min(pages - 1, to)); r0 = null; }
          else page = at >= 0 ? Math.floor(at / PAGE) : 0;
          shownList = res.list.slice(page * PAGE, page * PAGE + PAGE);
          if (!r0 || shownList.indexOf(r0) < 0) cur = shownList.length ? shownList[0][0] : null;
          list.innerHTML = shownList.length ? shownList.map(function(r){
            return '<div class="evf-item idp-item idp-row' + (r[0] === cur ? ' on' : '') + '" role="option" data-id="' + r[0] + '" title="' + esc(r[1]) + '">' +
              imgHtml(c, r[0], 'idp-thumb') + '<em>' + r[0] + '</em><b>' + esc(r[1]) + '</b></div>';
          }).join('') : '<p class="evf-empty">' + esc(t('No {0} match.', t(cat(kind).name).toLowerCase())) + '</p>';
          // "201–400 of 2,040" + mũi tên trang trước / sau
          pager.hidden = !res.total;
          // Số kết quả ở đầu khung: "2,040 IDs" hoặc "12 / 2,040" khi đang tìm
          count.textContent = q.value.trim() ? t('{0} of {1}', res.total.toLocaleString(nf()), dd.rows.length.toLocaleString(nf())) : t('{0} IDs', dd.rows.length.toLocaleString(nf()));
          more.textContent = res.total ? t('{0}–{1} of {2}', (page * PAGE + 1).toLocaleString(nf()), (page * PAGE + shownList.length).toLocaleString(nf()), res.total.toLocaleString(nf())) : '';
          pager.querySelector('[data-pg="-1"]').disabled = page === 0;
          pager.querySelector('[data-pg="1"]').disabled = page >= pages - 1;
          if (to != null) list.scrollTop = 0;
          var on = list.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest' });
          detail();
        }
        /** <summary>Vẽ khung xem cho ID đang chọn: ảnh lớn, loại, tên, ID, mô tả đầy đủ, "Sẽ chèn" ở đáy.</summary> */
        function detail(){
          var c = cat(kind), r = cur != null && data[kind] ? find(kind, cur) : null;
          if (!r) { det.innerHTML = '<p class="evf-empty">' + esc(t(data[kind] ? 'Pick an ID on the left to see it here.' : 'Loading…')) + '</p>'; return; }
          det.innerHTML =
            '<div class="idp-det-body">' +
              '<div class="idp-hero">' + imgHtml(c, r[0], 'idp-hero-im') +
                '<div><span class="apr-badge apr-' + c.id + '">' + esc(t(c.one)) + '</span><h4>' + esc(r[1]) + '</h4><div class="idp-num">ID <b>' + r[0] + '</b></div></div></div>' +
              (r[2] ? '<p class="idp-desc">' + esc(r[2]) + '</p>' : '<p class="idp-desc none">' + esc(t('No description.')) + '</p>') +
            '</div>' +
            '<div class="idp-det-foot"><small><i class="fa-solid fa-code"></i> ' + esc(t('Inserts')) + '</small><code>' + esc(textOf(r, d.querySelector('#idpName').checked)) + '</code></div>';
        }
        function choose(id){ cur = id; last.sel[kind] = id; list.querySelectorAll('.idp-item').forEach(function(x){ x.classList.toggle('on', +x.dataset.id === id); }); detail(); }
        function move(dl){
          if (!shownList.length) return;
          var i = -1; shownList.forEach(function(r, j){ if (r[0] === cur) i = j; });
          choose(shownList[Math.max(0, Math.min(shownList.length - 1, i + dl))][0]);
          var on = list.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest' });
        }
        d.querySelector('.side-tabs').addEventListener('click', function(e){ var b = e.target.closest('[data-idk]'); if (b && b.dataset.idk !== kind) { tab(b.dataset.idk); q.focus(); } });
        q.addEventListener('input', function(){ last.q[kind] = q.value; cur = null; render(); });
        pager.addEventListener('click', function(e){ var b = e.target.closest('[data-pg]'); if (b && !b.disabled) { render(page + +b.dataset.pg); q.focus(); } });
        q.addEventListener('keydown', function(e){
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); move(e.key === 'ArrowDown' ? 1 : -1); }
          else if (e.key === 'PageDown' || e.key === 'PageUp') { e.preventDefault(); move(e.key === 'PageDown' ? 8 : -8); }
          else if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); render(page + (e.key === 'ArrowRight' ? 1 : -1)); }
        });
        list.addEventListener('click', function(e){ var it = e.target.closest('.idp-item'); if (it) choose(+it.dataset.id); });
        list.addEventListener('dblclick', function(e){ if (e.target.closest('.idp-item')) d.querySelector('[data-x=ok]').click(); });
        d.querySelector('#idpName').addEventListener('change', function(e){ S.prefs.set('idComment', e.target.checked); detail(); });
        counts();
        tab(kind);
        loadAll().then(counts);
        // Hộp "bare" không tự đặt con trỏ: vào ô tìm luôn
        setTimeout(function(){ q.focus({ preventScroll: true }); }, 0);
      },
      onOk: function(d){
        var r = cur != null && find(kind, cur);
        if (!r) return false;
        last.sel[kind] = r[0];
        return { r: r, name: d.querySelector('#idpName').checked };
      }
    }).then(function(res){ if (res) put(editor, at && at.range, res.r, res.name); });
  }
  //#endregion

  //#region [Install]
  var installed = false;
  function install(){
    if (installed) return;
    installed = true;
    monaco.languages.registerHoverProvider('lua', { provideHover: function(m, p){ try { return hover(m, p); } catch (e) { console.warn('[mw-ids]', e); return null; } } });
    S.intellisense.addProvider({ id: 'mw-ids', suggest: function(ctx){ try { return suggest(ctx); } catch (e) { console.warn('[mw-ids]', e); return []; } } });
  }
  //#endregion

  S.mwIds = {
    CATS: CATS, install: install, load: load, form: form, find: find,
    /** <summary>Dữ liệu đã tải của một loại { rows, byId, keys } (null = chưa tải).</summary> */
    _data: function(k){ return data[k] || null; },
    _kindOfName: kindOfName, _search: search, _fold: fold, _plain: plain
  };
})(window.Studio = window.Studio || {});
