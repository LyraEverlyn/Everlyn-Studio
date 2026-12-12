/**
 * <summary>
 * [MW events] API sự kiện Mini World cho Everlyn Studio:
 * - Dữ liệu (danh sách sự kiện, tham số, tài liệu en/vi) KHÔNG nằm dạng chữ trong repo: assets/data/protected/mw-events.bin
 *   đã mã hóa, khóa chỉ có trong Cloudflare Worker (secret). Trình duyệt xin token (POST /token), đổi token lấy bản mã hóa
 *   lại bằng khóa dùng 1 lần (POST /data), giải mã và giữ trong bộ nhớ (không lưu localStorage/IndexedDB).
 * - Provider "mw-events" (S.intellisense.addProvider): toàn cục ScriptSupportEvent, CurEventParam; gợi ý tên sự kiện trong
 *   chuỗi của registerEvent(...); gợi ý trường của tham số hàm xử lý (e.eventobjid...).
 * - Hover tên sự kiện và trường của tham số hàm xử lý.
 * - Ctrl+O: hộp "Register event" chọn sự kiện, chèn khung ScriptSupportEvent:registerEvent(...) đúng tham số.
 * © Lyra Everlyn. Code theo giấy phép MIT; dữ liệu API bảo lưu mọi quyền.
 * </summary>
 */
(function(S){
  'use strict';
  //#region [Config]
  /** <summary>Worker cấp token và dữ liệu (dùng chung với logo).</summary> */
  var API = 'https://image.lyraeverlyn.workers.dev';
  var PAGE = '/Everlyn-Studio/';
  var NAME = 'mw-events';
  /** <summary>Hàm nhận tên sự kiện ở tham số đầu.</summary> */
  var NAME_FNS = 'registerEvent|unregEvent|triggerEvent|dispatchEvent';
  //#endregion

  //#region [Load]
  var data = null, state = 'idle', loading = null, waiters = [];

  function post(path, body, binary){
    return fetch(API + path, {
      method: 'POST', cache: 'no-store', credentials: 'omit', referrerPolicy: 'strict-origin',
      headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(body)
    }).then(function(r){
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return binary ? r.arrayBuffer() : r.json();
    });
  }

  /** <summary>Giải gói lượt xem [32 khóa][12 IV][AES-GCM] → "LYD1" + gzip(JSON) → đối tượng.</summary> */
  function unpack(buf){
    var all = new Uint8Array(buf);
    if (all.length < 60) return Promise.reject(new Error('short'));
    var raw = all.slice(0, 32), iv = all.slice(32, 44), ct = all.slice(44);
    all.fill(0);
    return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt'])
      .then(function(key){ raw.fill(0); return crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv }, key, ct); })
      .then(function(plain){
        var p = new Uint8Array(plain);
        if (new TextDecoder().decode(p.subarray(0, 4)) !== 'LYD1') throw new Error('format');
        var gz = p.slice(4); p.fill(0);
        return new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
      })
      .then(function(text){ return JSON.parse(text); });
  }

  /**
   * <summary>Nạp dữ liệu (một lần; lỗi thì lần gọi sau thử lại).</summary>
   * <returns>Promise dữ liệu.</returns>
   */
  function load(){
    if (data) return Promise.resolve(data);
    if (loading) return loading;
    state = 'loading';
    loading = post('/token', { p: PAGE })
      .then(function(r){ return post('/data', { t: r.t, p: PAGE, d: NAME }, true); })
      .then(unpack)
      .then(function(d){
        data = d; state = 'ready'; loading = null;
        S.intellisense.addProvider(provider); // dựng lại môi trường kiểu với ScriptSupportEvent, CurEventParam
        if (S.diagnostics) S.diagnostics.schedule(0);
        waiters.splice(0).forEach(function(fn){ fn(d); });
        return d;
      }, function(e){
        state = 'failed'; loading = null;
        console.warn('[mw-events] could not load event data:', e && e.message);
        throw e;
      });
    return loading;
  }
  //#endregion

  //#region [Helpers]
  var T = S.luaTypes;
  function vi(){ return S.settings.get('docsLang') === 'vi'; }
  function txt(pair){ return T.text(pair); }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]; }); }
  function L(en, v){ return vi() ? v : en; }

  /** <summary>Tài liệu markdown của một sự kiện: mô tả + bảng tham số.</summary> */
  function eventDoc(name){
    var ev = data.e[name];
    if (!ev) return '';
    var lines = ['**' + name + '**  ·  ' + txt(data.g[ev.g]), '', txt(ev.d)];
    if (ev.p.length) {
      lines.push('', '**' + L('Parameters', 'Tham số') + '**');
      ev.p.forEach(function(n){ lines.push('- `' + n + '`' + paramTail(n)); });
    } else if (!ev.u) lines.push('', '*' + L('No parameters.', 'Không có tham số.') + '*');
    return lines.join('\n');
  }
  function paramTail(n){
    var p = data.p[n] || {};
    return (p.t && p.t !== 'any' ? ': ' + p.t : '') + (p.d ? ' — ' + txt(p.d) : '') + (p.e ? ' (`' + p.e + '`)' : '');
  }
  //#endregion

  //#region [Types] ScriptSupportEvent và CurEventParam thành kiểu cho IntelliSense
  function field(name, type, doc){ return { name: name, type: type, doc: doc, kind: type.k === 'function' ? 'function' : 'value' }; }

  /** <summary>Tham số hàm có desc đổi theo ngôn ngữ tài liệu (signature help đọc p.desc).</summary> */
  function param(p){
    var o = { name: p.n, type: T.parseType(p.t), label: p.t, opt: !!p.o };
    Object.defineProperty(o, 'desc', { get: function(){ return txt(p.d); }, enumerable: true });
    return o;
  }

  function globals(){
    if (!data) return [];
    var sse = T.table('ScriptSupportEvent');
    sse.doc = data.s.doc; sse.lib = true;
    Object.keys(data.s.f).forEach(function(k){
      var f = data.s.f[k];
      var fn = T.func({ name: 'ScriptSupportEvent:' + k, doc: f.d, method: true, params: f.p.map(param), rets: [] });
      sse.fields[k] = field(k, fn, f.d);
    });
    var cur = T.table('CurEventParam');
    cur.doc = data.c.doc;
    Object.keys(data.c.f).forEach(function(k){
      var d = data.c.f[k], t = /^table\b/.test(d[0]) ? T.table() : T.ANY;
      cur.fields[k] = field(k, t, d);
    });
    return [
      { name: 'ScriptSupportEvent', type: sse, doc: sse.doc, kind: 'lib', source: 'Mini World' },
      { name: 'CurEventParam', type: cur, doc: cur.doc, kind: 'lib', source: 'Mini World' }
    ];
  }
  //#endregion

  //#region [Context] Tên sự kiện trong chuỗi, tham số của hàm xử lý
  /** <summary>Con trỏ nằm trong chuỗi tên sự kiện: registerEvent("Pla| → { typed, start }.</summary> */
  function nameString(model, pos){
    var before = model.getLineContent(pos.lineNumber).slice(0, pos.column - 1);
    var m = new RegExp('(?:' + NAME_FNS + ')\\s*\\(\\s*(["\'])([\\w.]*)$').exec(before);
    return m ? { typed: m[2], start: pos.column - m[2].length } : null;
  }

  /**
   * <summary>Sự kiện mà một tham số hàm xử lý thuộc về. Hỗ trợ:
   * registerEvent("X", function(e) ... và local function onX(e) ... registerEvent("X", onX).</summary>
   * <param name="text">Nội dung tệp.</param>
   * <param name="at">Vị trí khai báo tham số.</param>
   */
  function eventOfParam(text, at){
    var before = text.slice(Math.max(0, at - 300), at);
    var m = /registerEvent\s*\(\s*(["'])([\w.]+)\1\s*,\s*function\s*\(\s*$/.exec(before);
    if (m) return m[2];
    m = /function\s+([A-Za-z_][\w.:]*)\s*\(\s*$/.exec(before);
    if (!m) return null;
    var fn = m[1].replace(/[.:]/g, '\\$&');
    var r = new RegExp('registerEvent\\s*\\(\\s*(["\'])([\\w.]+)\\1\\s*,\\s*' + fn + '\\s*\\)').exec(text);
    return r ? r[2] : null;
  }

  /** <summary>Biến trước dấu "." tại vị trí là tham số hàm xử lý sự kiện nào (null nếu không).</summary> */
  function handlerEvent(path, an, objName, off){
    var syms = S.luaParse.visible(an, off), s = null;
    for (var i = 0; i < syms.length; i++) if (syms[i].name === objName) s = syms[i];
    if (!s || s.kind !== 'param') return null;
    var ev = eventOfParam(S.scopes.textOf(path), s.at);
    return ev && data.e[ev] ? ev : null;
  }
  //#endregion

  //#region [Provider]
  function suggest(ctx){
    if (!data) return [];
    var K = monaco.languages.CompletionItemKind, pos = ctx.position;
    if (ctx.where === 'string') {
      var ns = nameString(ctx.model, pos);
      if (!ns) return [];
      var line = ctx.model.getLineContent(pos.lineNumber), end = pos.column;
      while (end <= line.length && /[\w.]/.test(line[end - 1])) end++;
      var range = new monaco.Range(pos.lineNumber, ns.start, pos.lineNumber, end);
      return Object.keys(data.e).map(function(n){
        var ev = data.e[n];
        return {
          label: n, kind: K.Event, insertText: n, filterText: n, range: range,
          detail: txt(data.g[ev.g]) + ' · ' + txt(ev.d), documentation: { value: eventDoc(n) },
          sortText: (ev.u ? '1' : '0') + n, tags: ev.u ? [monaco.languages.CompletionItemTag.Deprecated] : undefined
        };
      });
    }
    if (ctx.where !== 'comment') {
      // Sau "tên." (provider được gọi trước khi IntelliSense xác định ngữ cảnh member, nên tự đọc dòng)
      var before = ctx.model.getLineContent(pos.lineNumber).slice(0, pos.column - 1);
      var m = /(?:^|[^\w.:])([A-Za-z_]\w*)\s*\.\s*\w*$/.exec(before);
      if (!m) return [];
      var ev = handlerEvent(ctx.path, ctx.an, m[1], ctx.offset);
      if (!ev) return [];
      return data.e[ev].p.map(function(n, i){
        var p = data.p[n] || {};
        return {
          label: n, kind: K.Field, insertText: n, range: ctx.range,
          detail: (p.t || 'any') + ' · ' + ev, documentation: { value: '```lua\n(field) ' + m[1] + '.' + n + ': ' + (p.t || 'any') + '\n```\n\n' + (p.d ? txt(p.d) : '') + (p.e ? '\n\n`' + p.e + '`' : '') },
          sortText: '0' + String(i).padStart(2, '0')
        };
      });
    }
    return [];
  }

  var provider = { id: 'mw-events', globals: globals, suggest: suggest };
  //#endregion

  //#region [Hover]
  function hover(model, pos){
    if (!data) return null;
    var line = model.getLineContent(pos.lineNumber), re = /(["'])([\w.]+)\1/g, m;
    while ((m = re.exec(line))) {
      var s = m.index + 2, e = s + m[2].length;
      if (pos.column >= s && pos.column <= e && data.e[m[2]] && new RegExp('(?:' + NAME_FNS + ')\\s*\\(\\s*$').test(line.slice(0, m.index)))
        return { range: new monaco.Range(pos.lineNumber, s, pos.lineNumber, e), contents: [{ value: eventDoc(m[2]) }] };
    }
    var w = model.getWordAtPosition(pos);
    if (!w) return null;
    var pre = /([A-Za-z_]\w*)\s*\.\s*$/.exec(line.slice(0, w.startColumn - 1));
    if (!pre) return null;
    var path = S.scopes.pathOfModel(model);
    if (!path) return null;
    var an = S.intellisense.analysis(path), off = model.getOffsetAt({ lineNumber: pos.lineNumber, column: w.startColumn });
    var ev = handlerEvent(path, an, pre[1], off);
    if (!ev || data.e[ev].p.indexOf(w.word) < 0) return null;
    var p = data.p[w.word] || {};
    return {
      range: new monaco.Range(pos.lineNumber, w.startColumn, pos.lineNumber, w.endColumn),
      contents: [{ value: '```lua\n(field) ' + pre[1] + '.' + w.word + ': ' + (p.t || 'any') + '\n```' }, { value: (p.d ? txt(p.d) : '') + (p.e ? ' (`' + p.e + '`)' : '') + '\n\n*' + ev + '*' }]
    };
  }
  //#endregion

  //#region [Form] Ctrl+O: hộp chọn sự kiện và chèn khung đăng ký
  /** <summary>Tên hàm gợi ý: Player.AreaIn → onPlayerAreaIn.</summary> */
  function handlerName(ev){ return 'on' + ev.split(/[._]/).map(function(x){ return x.charAt(0).toUpperCase() + x.slice(1); }).join(''); }

  /** <summary>Code chèn vào (cú pháp snippet Monaco, $0 = chỗ con trỏ sau khi chèn).</summary> */
  function build(ev, o){
    var arg = o.arg || 'e', ps = o.locals, body = ps.map(function(n){ return '\tlocal ' + n + ' = ' + arg + '.' + n; }).join('\n');
    body = (body ? body + '\n' : '') + '\t$0';
    var q = '"' + ev + '"';
    if (o.named) {
      var fn = o.fn || handlerName(ev);
      return 'local function ' + fn + '(' + arg + ')\n' + body + '\nend\nScriptSupportEvent:registerEvent(' + q + ', ' + fn + ')\n';
    }
    return 'ScriptSupportEvent:registerEvent(' + q + ', function(' + arg + ')\n' + body + '\nend)\n';
  }

  function insert(editor, snippet){
    var sel = editor.getSelection(), model = editor.getModel(), ln = sel.positionLineNumber;
    // Dòng hiện tại có chữ: chèn ở dòng mới bên dưới
    if (model.getLineContent(ln).trim()) {
      var endCol = model.getLineMaxColumn(ln);
      editor.executeEdits('mw-events', [{ range: new monaco.Range(ln, endCol, ln, endCol), text: '\n' }]);
      editor.setPosition({ lineNumber: ln + 1, column: model.getLineMaxColumn(ln + 1) });
    }
    editor.focus();
    editor.getContribution('snippetController2').insert(snippet);
  }

  var last = { group: '', ev: null, named: false, arg: 'e' };

  /** <summary>Mở hộp "Register event". Cần một editor đang mở.</summary> */
  function form(){
    var editor = S.editors.editor && S.editors.editor();
    if (!editor || !editor.getModel()) { S.ui.toast('Open a script first, then press Ctrl+O to add an event.', 'err'); return; }
    if (!data) {
      S.ui.toast(state === 'failed' ? 'Retrying to load Mini World events…' : 'Loading Mini World events…');
      load().then(form, function(){ S.ui.toast('Could not load the Mini World event list. Check your connection and try again.', 'err'); });
      return;
    }
    var names = Object.keys(data.e), sel = last.ev && data.e[last.ev] ? last.ev : null, picks = {};
    var groups = Object.keys(data.g).filter(function(g){ return g !== 'MiNiVip_3'; });

    var html =
      '<div class="evf">' +
        '<div class="evf-top">' +
          '<div class="field search"><input id="evfQ" type="search" placeholder="' + esc(L('Search events (name or description)', 'Tìm sự kiện (tên hoặc mô tả)')) + '" spellcheck="false" autocomplete="off"><i class="fa-solid fa-magnifying-glass"></i></div>' +
          '<div class="field evf-grp"><select id="evfG"><option value="">' + esc(L('All groups', 'Mọi nhóm')) + '</option>' +
            groups.map(function(g){ return '<option value="' + esc(g) + '">' + esc(g + ' · ' + txt(data.g[g])) + '</option>'; }).join('') + '</select></div>' +
        '</div>' +
        '<div class="evf-main">' +
          '<div class="evf-list" id="evfList" role="listbox" tabindex="-1"></div>' +
          '<div class="evf-detail" id="evfDetail"></div>' +
        '</div>' +
      '</div>';

    S.ui.dialog({
      title: 'Register event', html: html, ok: 'Insert', wide: true,
      onOpen: function(d){
        d.classList.add('evf-dlg');
        var q = d.querySelector('#evfQ'), g = d.querySelector('#evfG'), list = d.querySelector('#evfList'), det = d.querySelector('#evfDetail');
        g.value = last.group;
        function shown(){
          var s = q.value.trim().toLowerCase(), gv = g.value;
          return names.filter(function(n){
            var ev = data.e[n];
            if (gv && ev.g !== gv && !(gv === 'MiNiVip_1' && ev.g === 'MiNiVip_3')) return false;
            return !s || n.toLowerCase().indexOf(s) >= 0 || txt(ev.d).toLowerCase().indexOf(s) >= 0;
          });
        }
        function renderList(){
          var arr = shown();
          if (sel && arr.indexOf(sel) < 0) sel = null;
          if (!sel && arr.length) sel = arr[0];
          list.innerHTML = arr.length ? arr.map(function(n){
            var ev = data.e[n];
            return '<div class="evf-item' + (n === sel ? ' on' : '') + (ev.u ? ' unknown' : '') + '" role="option" data-ev="' + esc(n) + '">' +
              '<b>' + esc(n) + '</b><span>' + esc(txt(ev.d)) + '</span></div>';
          }).join('') : '<p class="evf-empty">' + esc(L('No event matches.', 'Không có sự kiện nào khớp.')) + '</p>';
          renderDetail();
          var on = list.querySelector('.on');
          if (on) on.scrollIntoView({ block: 'nearest' });
        }
        function renderDetail(){
          if (!sel) { det.innerHTML = ''; return; }
          var ev = data.e[sel];
          if (!picks[sel]) picks[sel] = ev.p.slice();
          det.innerHTML =
            '<h4>' + esc(sel) + '</h4><p class="evf-desc">' + esc(txt(ev.d)) + '</p>' +
            (ev.u ? '<p class="field-hint">' + esc(L('Parameters for this event are not known yet.', 'Chưa biết tham số của sự kiện này.')) + '</p>' : '') +
            (ev.p.length ? '<div class="field-lab">' + esc(L('Parameters (checked = copy into a local variable)', 'Tham số (đánh dấu = gán ra biến local)')) + '</div>' +
              '<div class="evf-params">' + ev.p.map(function(n){
                var p = data.p[n] || {};
                return '<label class="evf-p"><input type="checkbox" data-p="' + esc(n) + '"' + (picks[sel].indexOf(n) >= 0 ? ' checked' : '') + '>' +
                  '<code>' + esc(n) + '</code><em>' + esc(p.t || 'any') + '</em><span>' + esc(p.d ? txt(p.d) : '') + '</span></label>';
              }).join('') + '</div>' : (ev.u ? '' : '<p class="field-hint">' + esc(L('This event has no parameters.', 'Sự kiện này không có tham số.')) + '</p>')) +
            '<div class="field-lab">' + esc(L('Handler', 'Hàm xử lý')) + '</div>' +
            '<div class="evf-opts">' +
              '<label><input type="radio" name="evfH" value="inline"' + (last.named ? '' : ' checked') + '> ' + esc(L('Inline function', 'Hàm viết liền')) + '</label>' +
              '<label><input type="radio" name="evfH" value="named"' + (last.named ? ' checked' : '') + '> ' + esc(L('Named local function', 'Hàm local có tên')) + '</label>' +
            '</div>' +
            '<div class="evf-names">' +
              '<div class="field"><input id="evfFn" spellcheck="false" placeholder="' + esc(handlerName(sel)) + '"' + (last.named ? '' : ' disabled') + ' aria-label="Function name"></div>' +
              '<div class="field evf-arg"><input id="evfArg" spellcheck="false" value="' + esc(last.arg) + '" aria-label="Parameter name" title="' + esc(L('Name of the handler parameter', 'Tên tham số của hàm xử lý')) + '"></div>' +
            '</div>' +
            '<pre class="evf-preview" id="evfPrev"></pre>';
          preview();
        }
        function opts(){
          var named = (det.querySelector('input[name=evfH]:checked') || {}).value === 'named';
          var fn = (det.querySelector('#evfFn') || {}).value || '', arg = ((det.querySelector('#evfArg') || {}).value || '').trim() || 'e';
          return { named: named, fn: fn.trim(), arg: arg, locals: sel ? data.e[sel].p.filter(function(n){ return picks[sel].indexOf(n) >= 0; }) : [] };
        }
        function preview(){
          var pv = det.querySelector('#evfPrev');
          if (pv && sel) pv.textContent = build(sel, opts()).replace(/\$0/, '').replace(/\t/g, '    ').replace(/\n\s*\n/g, '\n').trimEnd();
        }
        function pick(n){ sel = n; list.querySelectorAll('.evf-item').forEach(function(x){ x.classList.toggle('on', x.dataset.ev === n); }); renderDetail(); }
        function move(dlt){
          var arr = shown(), i = arr.indexOf(sel);
          if (!arr.length) return;
          pick(arr[Math.max(0, Math.min(arr.length - 1, i + dlt))]);
          var on = list.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest' });
        }
        q.addEventListener('input', renderList);
        g.addEventListener('change', function(){ last.group = g.value; renderList(); });
        q.addEventListener('keydown', function(e){
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); move(e.key === 'ArrowDown' ? 1 : -1); }
          else if (e.key === 'PageDown' || e.key === 'PageUp') { e.preventDefault(); move(e.key === 'PageDown' ? 8 : -8); }
        });
        list.addEventListener('click', function(e){ var it = e.target.closest('.evf-item'); if (it) pick(it.dataset.ev); });
        list.addEventListener('dblclick', function(e){ if (e.target.closest('.evf-item')) d.querySelector('[data-x=ok]').click(); });
        det.addEventListener('change', function(e){
          var t = e.target;
          if (t.dataset.p) { var a = picks[sel], i = a.indexOf(t.dataset.p); if (t.checked && i < 0) a.push(t.dataset.p); if (!t.checked && i >= 0) a.splice(i, 1); }
          if (t.name === 'evfH') { var fn = det.querySelector('#evfFn'); fn.disabled = t.value !== 'named'; if (!fn.disabled) fn.focus(); }
          preview();
        });
        det.addEventListener('input', preview);
        renderList();
      },
      onOk: function(d){
        if (!sel) return false;
        var o = (function(){
          var named = (d.querySelector('input[name=evfH]:checked') || {}).value === 'named';
          var fn = (d.querySelector('#evfFn').value || '').trim(), arg = (d.querySelector('#evfArg').value || '').trim() || 'e';
          return { named: named, fn: fn, arg: arg, locals: data.e[sel].p.filter(function(n){ return picks[sel].indexOf(n) >= 0; }) };
        })();
        var bad = !/^[A-Za-z_]\w*$/.test(o.arg) || (o.named && o.fn && !/^[A-Za-z_]\w*$/.test(o.fn));
        if (bad) { S.ui.toast('Names must be valid Lua identifiers (letters, digits, _).', 'err'); return false; }
        last.ev = sel; last.named = o.named; last.arg = o.arg;
        return { ev: sel, o: o };
      }
    }).then(function(r){ if (r) insert(editor, build(r.ev, r.o)); });
  }
  //#endregion

  //#region [Install]
  var installed = false;
  /** <summary>Gắn hover (sau khi Monaco đã nạp) và bắt đầu nạp dữ liệu.</summary> */
  function install(){
    if (installed) return;
    installed = true;
    monaco.languages.registerHoverProvider('lua', { provideHover: function(m, p){ try { return hover(m, p); } catch (e) { console.warn('[mw-events]', e); return null; } } });
    load().catch(function(){});
  }
  //#endregion

  S.mwEvents = {
    install: install, load: load, form: form,
    state: function(){ return state; },
    /** <summary>Số sự kiện đã nạp (0 = chưa nạp).</summary> */
    count: function(){ return data ? Object.keys(data.e).length : 0; },
    _build: build, _eventOfParam: eventOfParam
  };
})(window.Studio = window.Studio || {});
