/**
 * <summary>
 * [MW events] API sự kiện Mini World cho Everlyn Studio:
 * - Dữ liệu lấy qua phiên của Worker everlyn-api (ApiSessionService.js): mỗi fragment mã hoá riêng theo phiên, chỉ một ngôn ngữ tài liệu,
 *   giải mã xong chỉ giữ trong bộ nhớ (không lưu localStorage/IndexedDB).
 * - Tải theo tầng: tầng "common" (core, events, enums, internal, module hay dùng) tải khi vào; module "rare" chỉ tải khi code nhắc tới
 *   (Tên. / Tên:) hoặc khi mở trong API reference. Trong lúc chưa tải, module rare có sẵn tên hàm từ manifest (không báo lỗi nhầm).
 * - Module/enum/JSON... dựng kiểu bằng MwApiService.js.
 * - Provider "mw-events" (S.intellisense.addProvider): toàn cục ScriptSupportEvent, CurEventParam, mọi module và enum; gợi ý tên sự kiện trong
 *   chuỗi của registerEvent(...).
 * - Kiểu: tham số hàm xử lý registerEvent("X", function(e) ...) có kiểu theo sự kiện X (e.eventobjid..., e.CurEventParam);
 *   CurEventParam có kiểu từng trường (objid của ai, EventTargetPos {x, y, z}...), gợi ý xếp trường sự kiện hiện tại điền lên đầu.
 * - Hover tên sự kiện (trường thì IntelliSense hover theo kiểu).
 * - Phím tắt (mặc định Ctrl+Alt+E, đổi trong Editor settings) hoặc nút tia sét trên thanh dưới editor: hộp "Register event" chọn sự kiện, chèn khung ScriptSupportEvent:registerEvent(...) đúng tham số.
 * © Lyra Everlyn. Code theo giấy phép MIT; dữ liệu API bảo lưu mọi quyền.
 * </summary>
 */
(function(S){
  'use strict';
  //#region [Config]
  var t = S.i18n.t; // chữ giao diện của hộp Register event (mô tả sự kiện theo ngôn ngữ tài liệu)
  /** <summary>Mảnh chứa sự kiện (theo ngôn ngữ: vi/events, en/events). Các mảnh còn lại (module, enum, core) dựng kiểu qua MwApiService.js.</summary> */
  var FRAG = 'events';
  /** <summary>Hàm nhận tên sự kiện ở tham số đầu.</summary> */
  var NAME_FNS = 'registerEvent|unregEvent|triggerEvent|dispatchEvent';
  //#endregion

  //#region [Shape] Mảnh sự kiện → dạng gọn cho IntelliSense (một ngôn ngữ)
  /**
   * <summary>{ events, eventParams, modules.ScriptSupportEvent } → { g: nhóm, p: tham số, e: sự kiện, c: CurEventParam, s: ScriptSupportEvent }.</summary>
   */
  function shape(fr){
    var o = { g: {}, p: {}, e: {}, c: { doc: '', f: {} }, s: { doc: '', f: {} } };
    Object.keys(fr.events || {}).forEach(function(g){
      var grp = fr.events[g];
      o.g[g] = grp.desc || g;
      Object.keys(grp.events || {}).forEach(function(n){
        var ev = grp.events[n], all = ev.params || [];
        var ps = all.filter(function(p){ return p.name !== '?'; });
        ps.forEach(function(p){ if (!o.p[p.name]) o.p[p.name] = { t: p.type || 'any', d: p.desc || '', e: p.enum }; });
        o.e[n] = { g: g, d: ev.desc || '', p: ps.map(function(p){ return p.name; }), u: all.length > ps.length };
      });
    });
    // CurEventParam: mỗi trường là chuỗi mô tả (gói cũ) hoặc { type, who, from, fields, desc } (gói mới)
    var cur = (fr.eventParams && fr.eventParams.curEventParam) || {};
    Object.keys(cur).forEach(function(k){
      var v = cur[k], e = typeof v === 'string' ? { d: v, t: /^table\b/.test(v) ? 'table' : '' } : { o: 1, d: v.desc || '', t: v.type || '', who: v.who || null, from: v.from ? String(v.from).split(/\s+/) : null, fields: v.fields || null };
      if (k === 'CurEventParam') o.c.doc = e.d; else o.c.f[k] = e;
    });
    var sse = (fr.modules && fr.modules.ScriptSupportEvent) || { functions: {} };
    o.s.doc = sse.desc || '';
    Object.keys(sse.functions).forEach(function(k){
      var f = sse.functions[k];
      if (f.internal) return;
      o.s.f[k] = { d: f.desc || '', p: (f.params || []).map(function(p){
        return { n: p.name, t: p.type || (p.name === 'func' ? 'function' : p.name === 'eventname' ? 'string' : 'any'), o: p.optional ? 1 : 0, d: p.desc || '' };
      }) };
    });
    return o;
  }
  //#endregion

  //#region [Load] Dữ liệu của phiên (một ngôn ngữ), tầng common trước, rare khi cần
  var data = null, state = 'idle', loadP = null;
  /** <summary>Mọi fragment đã giải mã của phiên { "lang/fragment": JSON } (chỉ trong bộ nhớ).</summary> */
  var frags = {}, rareP = {}, rareFail = {};

  /** <summary>Module rare chưa tải → mảnh giả chỉ có tên hàm (tham số tự do) để IntelliSense và Problems không báo nhầm.</summary> */
  function stubs(m, lang){
    var mods = (m.names && m.names[lang] && m.names[lang].modules) || {}, out = {};
    Object.keys(mods).forEach(function(name){
      var x = mods[name], id = lang + '/' + x.fragment;
      if (frags[id]) return;
      var fns = {};
      (x.functions || []).forEach(function(fn){ fns[fn] = { desc: '', params: [{ name: '...', type: 'any' }], stub: true }; });
      (out[id] = out[id] || { modules: {} }).modules[name] = { desc: '', functions: fns, stub: true };
    });
    return out;
  }

  /** <summary>Dựng lại dữ liệu từ các mảnh đã có (+ mảnh giả của module rare chưa tải).</summary> */
  function rebuild(){
    var m = S.apiSession.manifest(), lang = m.lang;
    var o = Object.assign({}, stubs(m, lang), frags);
    var evId = lang + '/' + FRAG;
    var d = shape(o[evId] || {});
    d.raw = merge(o); // bản gộp mọi mảnh (chỉ trong bộ nhớ) cho hộp tra cứu API (ApiReferenceView.js)
    var rest = Object.assign({}, o); delete rest[evId];
    d.lang = lang;
    d.curT = curType(d);
    d.api = S.mwApi ? S.mwApi.build(rest, { ScriptSupportEvent: 1, CurEventParam: 1 }, { CurEventParam: d.curT }) : [];
    return use(d);
  }

  /**
   * <summary>Nạp dữ liệu của phiên: tầng common (một lần), module rare để sau. Ngôn ngữ = ngôn ngữ của phiên.</summary>
   * <returns>Promise dữ liệu.</returns>
   */
  function load(){
    if (data) { watch(); return Promise.resolve(data); }
    if (loadP) return loadP;
    if (!S.apiSession) return Promise.reject(new Error('no api session'));
    state = 'loading';
    loadP = S.apiSession.start().then(function(){
      var m = S.apiSession.manifest(), have = {};
      (m.fragments || []).forEach(function(f){ have[f] = 1; });
      var common = ((m.tiers && m.tiers.common) || []).filter(function(f){ return have[f]; });
      if (have[FRAG] && common.indexOf(FRAG) < 0) common.unshift(FRAG);
      return S.apiSession.fetch(common);
    }).then(function(o){
      Object.assign(frags, o);
      loadP = null;
      var d = rebuild();
      watch();
      return d;
    }, function(e){
      loadP = null;
      if (!data) state = 'failed';
      console.warn('[mw-events] could not load API data:', e && (e.code || e.message));
      throw e;
    });
    return loadP;
  }

  /**
   * <summary>Tải module rare (tên module, vd "Graphics"). Đã có / đang tải thì dùng lại; lỗi hạn mức thì thôi, giữ tên hàm.</summary>
   * <returns>Promise true khi đã có tài liệu đầy đủ.</returns>
   */
  function need(names){
    var m = S.apiSession && S.apiSession.manifest();
    if (!m || !data) return Promise.resolve(false);
    var mods = (m.names && m.names[m.lang] && m.names[m.lang].modules) || {};
    var want = [];
    (Array.isArray(names) ? names : [names]).forEach(function(n){
      var x = mods[n];
      if (!x || frags[m.lang + '/' + x.fragment] || rareFail[x.fragment] || want.indexOf(x.fragment) >= 0) return;
      want.push(x.fragment);
    });
    var pend = want.filter(function(f){ return !rareP[f]; });
    // Còn bao nhiêu chỗ trong hạn mức của phiên: phần vượt thì không xin (Worker sẽ từ chối cả lô)
    var busy = Object.keys(rareP).length, room = (m.maxFragments || 99) - Object.keys(frags).length - busy;
    if (pend.length > Math.max(0, room)) {
      pend.slice(Math.max(0, room)).forEach(function(f){ rareFail[f] = 1; });
      pend = pend.slice(0, Math.max(0, room));
      if (!need.warned) { need.warned = true; S.ui.toast(S.apiSession.message({ code: 'quota' }), 'err'); }
    }
    if (pend.length) {
      var p = S.apiSession.fetch(pend).then(function(o){
        Object.assign(frags, o);
        rebuild();
        return true;
      }, function(e){
        pend.forEach(function(f){ rareFail[f] = 1; });
        if (e && e.code === 'quota' && !need.warned) { need.warned = true; S.ui.toast(S.apiSession.message(e), 'err'); }
        return false;
      }).then(function(v){ pend.forEach(function(f){ delete rareP[f]; }); return v; });
      pend.forEach(function(f){ rareP[f] = p; });
    }
    return Promise.all(want.map(function(f){ return rareP[f] || Promise.resolve(!rareFail[f]); })).then(function(r){ return r.every(Boolean); });
  }

  /** <summary>Module chưa có tài liệu đầy đủ (chỉ có tên từ manifest).</summary> */
  function isStub(name){ var mod = data && data.raw.modules && data.raw.modules[name]; return !!(mod && mod.stub); }

  /** <summary>Theo dõi code đang mở: thấy "Module." hoặc "Module:" của module rare chưa tải thì tải.</summary> */
  var watching = false, scanT = 0;
  function watch(){
    if (watching || !window.monaco) return;
    watching = true;
    function scanAll(){
      clearTimeout(scanT);
      scanT = setTimeout(function(){
        if (!data) return;
        var names = Object.keys(data.raw.modules || {}).filter(isStub);
        if (!names.length) return;
        var re = new RegExp('\\b(' + names.join('|') + ')\\s*[.:]', 'g'), found = {};
        monaco.editor.getModels().forEach(function(md){
          if (md.getLanguageId() !== 'lua') return;
          var tx = md.getValue(), mm;
          re.lastIndex = 0;
          while ((mm = re.exec(tx))) found[mm[1]] = 1;
        });
        var list = Object.keys(found);
        if (list.length) need(list);
      }, 500);
    }
    function hook(md){ md.onDidChangeContent(scanAll); }
    monaco.editor.getModels().forEach(hook);
    monaco.editor.onDidCreateModel(function(md){ hook(md); scanAll(); });
    scanAll();
  }

  /** <summary>Gộp các mảnh theo khóa gốc (modules của nhiều mảnh gộp thành một bảng).</summary> */
  function merge(o){
    var all = {};
    Object.keys(o).forEach(function(id){
      var fr = o[id];
      Object.keys(fr).forEach(function(k){
        var v = fr[k];
        if (all[k] && typeof all[k] === 'object' && !Array.isArray(all[k]) && v && typeof v === 'object' && !Array.isArray(v)) all[k] = Object.assign({}, all[k], v);
        else all[k] = v;
      });
    });
    return all;
  }

  /** <summary>Dùng dữ liệu mới, dựng lại môi trường kiểu.</summary> */
  function use(d){
    data = d; state = 'ready';
    S.intellisense.addProvider(provider); // dựng lại ScriptSupportEvent, CurEventParam, module với tài liệu mới
    if (S.diagnostics) S.diagnostics.schedule(0);
    if (S.mwColors) S.mwColors.refresh();
    return data;
  }

  /** <summary>Ngôn ngữ tài liệu trong cài đặt khác ngôn ngữ của phiên: chỉ đổi khi tải lại app (Settings lo việc này).</summary> */
  function sync(){}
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

  /**
   * <summary>Kiểu CurEventParam của một bản dữ liệu (một ngôn ngữ): trường có kiểu (objid người chơi/sinh vật..., EventTargetPos {x, y, z},
   * EventTargetBuff {id, lvl}), tài liệu ghi rõ objid của ai và sự kiện có tham số nào thì trường có giá trị.
   * mwCur: DiagnosticService.js chỉ báo tên không phải trường CurEventParam và cũng không phải tham số của sự kiện nào
   * (engine chép trước mọi khóa của param.def vào bảng).</summary>
   */
  function curType(d){
    var lang = d.lang, L2 = function(en, v){ return lang === 'vi' ? v : en; };
    var cur = T.table('CurEventParam');
    cur.doc = d.c.doc; cur.mwCur = true; cur.evAll = d.p; cur.deco = decorate;
    // Gói cũ (trường chỉ là chuỗi mô tả) thiếu vài trường: không báo "không có trường"
    cur.strict = Object.keys(d.c.f).some(function(k){ return d.c.f[k].o; });
    Object.keys(d.c.f).forEach(function(k){
      var e = d.c.f[k], t = T.parseType(e.t);
      if (t.k === 'table') {
        t.name = k;
        if (e.fields) t.sealed = true;
        Object.keys(e.fields || {}).forEach(function(n){ t.fields[n] = { name: n, type: T.parseType(e.fields[n]), doc: '', kind: 'value' }; });
      }
      var parts = [];
      if (e.who && S.mwApi) parts.push('**' + S.mwApi.whoText(e.who, lang) + '**');
      parts.push(e.d);
      if (e.from && e.from.length) parts.push('*' + L2('Set when the event has: ', 'Có giá trị khi sự kiện có: ') + e.from.join(', ') + '*');
      else if (e.o) parts.push('*' + L2('Only set in special cases.', 'Chỉ có giá trị trong trường hợp đặc biệt.') + '*');
      cur.fields[k] = field(k, t, parts.filter(Boolean).join('\n\n'));
      cur.fields[k].mwFrom = e.from;
    });
    return cur;
  }

  /**
   * <summary>eventobjid của sự kiện là loại đối tượng nào, suy từ tên sự kiện (null = không chắc, vd Item.*, Block.*, Plot.*).
   * Engine chỉ điền TriggerByPlayer / TriggerByCreature / TriggerByMissile / EventTargetDropItem theo loại thật của eventobjid.</summary>
   */
  var EV_OBJ = [
    [/^(Player|Game\.AnyPlayer|UI|Developer|Craft|Particle\.Player|QQMusic)\./, 'player'],
    [/^(Actor\.Projectile|Missile|Particle\.Projectile)\./, 'missile'],
    [/^(Actor|Particle\.Mob)\./, 'creature'],
    [/^(DropItem|Particle\.Item)\./, 'drop']
  ];
  function objKind(ev){ for (var i = 0; i < EV_OBJ.length; i++) if (EV_OBJ[i][0].test(ev)) return EV_OBJ[i][1]; return null; }

  /**
   * <summary>Sự kiện ev có điền trường k của CurEventParam không: true / false / null (trường chỉ có trong trường hợp đặc biệt, hoặc không biết).</summary>
   */
  function filledBy(ev, k){
    var e = data && data.c.f[k], E = data && data.e[ev];
    if (!e || !E || E.u) return null;
    if (!e.from) return null; // chỉ có trong trường hợp đặc biệt (EventADName...): không gợi ý, cũng không cảnh báo
    var kind = objKind(ev);
    return e.from.some(function(n){
      if (n === ev) return true;
      if (E.p.indexOf(n) < 0) return false;
      // Trường theo loại của eventobjid (TriggerByCreature...): sự kiện của người chơi không bao giờ điền trường của sinh vật
      if (n === 'eventobjid' && kind) {
        if (k === 'EventShortCutIdx') return kind === 'player';
        if (e.who && e.who !== 'any') return e.who === kind;
      }
      return true;
    });
  }

  /**
   * <summary>Gợi ý sau "CurEventParam." trong hàm xử lý của một sự kiện đã biết: trường sự kiện này điền lên đầu,
   * trường sự kiện không điền xếp cuối và ghi rõ.</summary>
   */
  function decorate(items, ctx){
    var ev = data && ctx && ctx.an ? eventAt(ctx.an, ctx.off) : null;
    if (!ev || data.e[ev].u) return items;
    // Chỉ gợi ý trường mà sự kiện này thật sự điền (trường người dùng tự gán vẫn giữ)
    return items.filter(function(it){
      if (!data.c.f[it.label]) return true;
      var f = filledBy(ev, it.label);
      if (f !== true) return false;
      it.detail = it.detail + ' · ' + ev;
      return true;
    });
  }

  /** <summary>Tên sự kiện của hàm xử lý gần nhất chứa vị trí off (hàm viết liền hoặc hàm local/toàn cục đăng ký đúng một lần).</summary> */
  function eventAt(an, off){
    var best = null, bestAt = -1;
    an.calls.forEach(function(c){
      if (c.method !== 'registerEvent' || !c.args || !c.args[0] || c.args[0].op !== 'str' || !c.args[1]) return;
      var a = c.args[1], fn = a.op === 'func' ? a : (a.op === 'name' && a.sym && a.sym.init && a.sym.init.op === 'func' ? a.sym.init : null);
      if (!fn && a.op === 'name' && !a.sym) an.funcs.forEach(function(f){ if (f.name === a.name) fn = f; });
      if (fn && fn.at <= off && off <= (fn.end || 0) && fn.at > bestAt) { best = c.args[0].v; bestAt = fn.at; }
    });
    return best && data.e[best] ? best : null;
  }

  /**
   * <summary>Kiểu tham số của hàm xử lý sự kiện ev: các trường của sự kiện (eventobjid...) + CurEventParam (engine cũng gắn vào param).
   * Sự kiện không rõ: mọi trường đã biết của mọi sự kiện.</summary>
   */
  function handlerType(ev){
    var cache = data.hT || (data.hT = Object.create(null)), key = ev && data.e[ev] ? ev : '';
    if (cache[key]) return cache[key];
    var t = T.table(key || 'param'), names = key ? data.e[key].p : Object.keys(data.p);
    names.forEach(function(n){
      var p = data.p[n] || {};
      t.fields[n] = field(n, T.parseType(p.t), (p.d ? txt(p.d) : '') + (p.e ? ' (`' + p.e + '`)' : '') + (key ? '\n\n*' + key + '*' : ''));
    });
    t.fields.CurEventParam = field('CurEventParam', data.curT, data.c.doc);
    t.evHandler = key || null;
    return (cache[key] = t);
  }

  function globals(){
    if (!data) return [];
    var sse = T.table('ScriptSupportEvent');
    sse.doc = data.s.doc; sse.lib = true;
    Object.keys(data.s.f).forEach(function(k){
      var f = data.s.f[k];
      var fn = T.func({ name: 'ScriptSupportEvent:' + k, doc: f.d, method: true, params: f.p.map(param), rets: [] });
      // registerEvent("X", function(param) ...): param có kiểu theo sự kiện X
      if (k === 'registerEvent') fn.params.forEach(function(p){
        if (p.name === 'func') p.cb = function(call, pi){ var a = call.args && call.args[0]; return pi === 0 ? handlerType(a && a.op === 'str' ? a.v : null) : null; };
      });
      sse.fields[k] = field(k, fn, f.d);
    });
    var cur = data.curT;
    return [
      { name: 'ScriptSupportEvent', type: sse, doc: sse.doc, kind: 'lib', source: 'Mini World' },
      { name: 'CurEventParam', type: cur, doc: cur.doc, kind: 'lib', source: 'Mini World' }
    ].concat(data.api || []);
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

  //#endregion

  //#region [Provider]
  function suggest(ctx){
    sync();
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
    // Trường của tham số hàm xử lý (e.eventobjid) và CurEventParam: IntelliSense tự gợi ý theo kiểu (handlerType, curType)
    return [];
  }

  var provider = { id: 'mw-events', globals: globals, suggest: suggest };
  //#endregion

  //#region [Hover]
  function hover(model, pos){
    sync();
    if (!data) return null;
    var line = model.getLineContent(pos.lineNumber), re = /(["'])([\w.]+)\1/g, m;
    while ((m = re.exec(line))) {
      var s = m.index + 2, e = s + m[2].length;
      if (pos.column >= s && pos.column <= e && data.e[m[2]] && new RegExp('(?:' + NAME_FNS + ')\\s*\\(\\s*$').test(line.slice(0, m.index)))
        return { range: new monaco.Range(pos.lineNumber, s, pos.lineNumber, e), contents: [{ value: eventDoc(m[2]) }] };
    }
    // Trường của tham số hàm xử lý: hover chung của IntelliSense (tham số đã có kiểu theo sự kiện)
    return null;
  }
  //#endregion

  //#region [Form] hộp chọn sự kiện và chèn khung đăng ký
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
    if (!editor || !editor.getModel()) { S.ui.toast(t('Open a script first, then press {0} to add an event.', S.settings.get('eventKey')), 'err'); return; }
    if (!data) {
      S.ui.toast(state === 'failed' ? 'Retrying to load Mini World events…' : 'Loading Mini World events…');
      load().then(form, function(){ S.ui.toast('Could not load the Mini World event list. Check your connection and try again.', 'err'); });
      return;
    }
    var names = Object.keys(data.e), sel = last.ev && data.e[last.ev] ? last.ev : null, picks = {};
    var groups = Object.keys(data.g).filter(function(g){ return g !== 'MiNiVip_3'; });

    var html =
      '<div class="idp-root">' +
      // Đầu hộp giống hộp cài đặt / Insert ID: tiêu đề trái, ô tìm viên thuốc ở giữa, X phải
      '<div class="sd-head"><h3>' + esc(t('Register event')) + '</h3>' +
        '<div class="field sd-find"><i class="fa-solid fa-magnifying-glass"></i><input id="evfQ" type="search" spellcheck="false" autocomplete="off" placeholder="' + esc(t('Search events (name or description)')) + '" aria-label="' + esc(t('Search events (name or description)')) + '"></div>' +
        '<button class="sd-x" data-x="cancel" title="' + esc(t('Close (Esc)')) + '" aria-label="' + esc(t('Close')) + '"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div class="side-dlg idp idp3 evf3">' +
        // Nhóm sự kiện ở thanh dọc bên trái (thay ô chọn nhóm), kèm số sự kiện
        '<div class="th-tabs side-tabs" role="tablist" aria-orientation="vertical">' +
          '<button role="tab" data-evg=""><i class="fa-solid fa-layer-group"></i> <span>' + esc(t('All groups')) + '</span><small>' + names.length + '</small></button>' +
          groups.map(function(g){
            var n = names.filter(function(x){ return data.e[x].g === g || (g === 'MiNiVip_1' && data.e[x].g === 'MiNiVip_3'); }).length;
            return '<button role="tab" data-evg="' + esc(g) + '" title="' + esc(g) + '"><i class="fa-solid fa-bolt"></i> <span>' + esc(txt(data.g[g]) || g) + '</span><small>' + n + '</small></button>';
          }).join('') + '</div>' +
        '<div class="idp-card">' +
          '<div class="idp-top"><b class="idp-kind" id="evfKind"></b><span class="idp-count" id="evfCount"></span></div>' +
          '<div class="evf-list idp-list" id="evfList" role="listbox" tabindex="-1"></div>' +
        '</div>' +
        // Khung chi tiết: thân cuộn (mô tả, tham số, kiểu hàm), "Sẽ chèn" (xem trước code) ghim đáy
        '<div class="idp-card idp-det evf-det"><div class="idp-det-body" id="evfDetail"></div><div class="idp-det-foot evf-foot"><small><i class="fa-solid fa-code"></i> ' + esc(t('Inserts')) + '</small><pre class="evf-preview" id="evfPrev"></pre></div></div>' +
      '</div>' +
      '<div class="dlg-acts idp-acts">' +
        '<button class="btn" data-x="cancel">' + esc(t('Cancel')) + '</button><button class="btn btn-primary" data-x="ok">' + esc(t('Insert')) + '</button>' +
      '</div>' +
      '</div>';

    S.ui.dialog({
      title: 'Register event', html: html, ok: 'Insert', wide: true, bare: true,
      onOpen: function(d){
        d.classList.add('idp-dlg', 'evf-dlg');
        var q = d.querySelector('#evfQ'), list = d.querySelector('#evfList'), det = d.querySelector('#evfDetail');
        var g = { value: last.group }, kindEl = d.querySelector('#evfKind'), count = d.querySelector('#evfCount');
        /** <summary>Chọn nhóm ở thanh bên trái.</summary> */
        function group(v){
          g.value = last.group = v;
          d.querySelectorAll('[data-evg]').forEach(function(b){ var on = b.dataset.evg === v; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
          kindEl.innerHTML = '<i class="fa-solid ' + (v ? 'fa-bolt' : 'fa-layer-group') + '"></i> ' + esc(v ? txt(data.g[v]) || v : t('All groups'));
        }
        if (!data.g[last.group]) last.group = '';
        group(last.group);
        d.querySelectorAll('[data-evg]').forEach(function(b){ b.addEventListener('click', function(){ group(b.dataset.evg); renderList(); var on = list.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest' }); }); });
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
              '<b>' + (S.syntax ? S.syntax.nameHtml(n, 'event') : esc(n)) + '</b><span>' + esc(txt(ev.d)) + '</span></div>';
          }).join('') : '<p class="evf-empty">' + esc(t('No event matches.')) + '</p>';
          count.textContent = arr.length;
          renderDetail();
          var on = list.querySelector('.on');
          if (on) on.scrollIntoView({ block: 'nearest' });
        }
        function renderDetail(){
          if (!sel) { det.innerHTML = ''; d.querySelector('#evfPrev').textContent = ''; return; }
          var ev = data.e[sel];
          if (!picks[sel]) picks[sel] = ev.p.slice();
          det.innerHTML =
            '<h4>' + (S.syntax ? S.syntax.nameHtml(sel, 'event') : esc(sel)) + '</h4><p class="evf-desc">' + esc(txt(ev.d)) + '</p>' +
            (ev.u ? '<p class="field-hint">' + esc(t('Parameters for this event are not known yet.')) + '</p>' : '') +
            (ev.p.length ? '<div class="field-lab">' + esc(t('Parameters (checked = copy into a local variable)')) + '</div>' +
              '<div class="evf-params">' + ev.p.map(function(n){
                var p = data.p[n] || {};
                return '<label class="evf-p"><input type="checkbox" data-p="' + esc(n) + '"' + (picks[sel].indexOf(n) >= 0 ? ' checked' : '') + '>' +
                  '<code>' + esc(n) + '</code><em>' + esc(p.t || 'any') + '</em><span>' + esc(p.d ? txt(p.d) : '') + '</span></label>';
              }).join('') + '</div>' : (ev.u ? '' : '<p class="field-hint">' + esc(t('This event has no parameters.')) + '</p>')) +
            '<div class="field-lab">' + esc(t('Handler')) + '</div>' +
            '<div class="evf-opts">' +
              '<label><input type="radio" name="evfH" value="inline"' + (last.named ? '' : ' checked') + '> ' + esc(t('Inline function')) + '</label>' +
              '<label><input type="radio" name="evfH" value="named"' + (last.named ? ' checked' : '') + '> ' + esc(t('Named local function')) + '</label>' +
            '</div>' +
            '<div class="evf-names">' +
              '<div class="field"><input id="evfFn" spellcheck="false" placeholder="' + esc(handlerName(sel)) + '"' + (last.named ? '' : ' disabled') + ' aria-label="' + esc(t('Function name')) + '"></div>' +
              '<div class="field evf-arg"><input id="evfArg" spellcheck="false" value="' + esc(last.arg) + '" aria-label="' + esc(t('Parameter name')) + '" title="' + esc(t('Name of the handler parameter')) + '"></div>' +
            '</div>';
          preview();
        }
        function opts(){
          var named = (det.querySelector('input[name=evfH]:checked') || {}).value === 'named';
          var fn = (det.querySelector('#evfFn') || {}).value || '', arg = ((det.querySelector('#evfArg') || {}).value || '').trim() || 'e';
          return { named: named, fn: fn.trim(), arg: arg, locals: sel ? data.e[sel].p.filter(function(n){ return picks[sel].indexOf(n) >= 0; }) : [] };
        }
        function preview(){
          var pv = d.querySelector('#evfPrev');
          if (!pv || !sel) return;
          var code = build(sel, opts()).replace(/\$0/, '').replace(/\t/g, '    ').replace(/\n\s*\n/g, '\n').trimEnd();
          if (S.syntax) pv.innerHTML = S.syntax.html(code); else pv.textContent = code;
        }
        function pick(n){ sel = n; list.querySelectorAll('.evf-item').forEach(function(x){ x.classList.toggle('on', x.dataset.ev === n); }); renderDetail(); }
        function move(dlt){
          var arr = shown(), i = arr.indexOf(sel);
          if (!arr.length) return;
          pick(arr[Math.max(0, Math.min(arr.length - 1, i + dlt))]);
          var on = list.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest' });
        }
        q.addEventListener('input', renderList);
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
    if (S.mwColors) S.mwColors.install();
    load().catch(function(){});
  }
  //#endregion

  S.mwEvents = {
    install: install, load: load, form: form,
    state: function(){ return state; },
    /** <summary>Số sự kiện đã nạp (0 = chưa nạp).</summary> */
    count: function(){ return data ? Object.keys(data.e).length : 0; },
    /** <summary>Dữ liệu đã nạp của ngôn ngữ tài liệu hiện tại (null = chưa nạp): { g, p, e, c, s, raw: mọi mảnh gộp lại }.</summary> */
    data: function(){ return data; },
    /** <summary>Ngôn ngữ của dữ liệu đang dùng ('en' | 'vi', null = chưa nạp).</summary> */
    lang: function(){ return data ? data.lang : null; },
    /** <summary>Tải tài liệu đầy đủ của module rare (tên hoặc mảng tên). Promise true khi đã có.</summary> */
    need: need,
    /** <summary>Module chỉ mới có tên hàm (chưa tải tài liệu).</summary> */
    isStub: isStub,
    /** <summary>Chèn một khung đăng ký sự kiện như hộp Register event (o: { arg, locals, named, fn }).</summary> */
    insert: function(editor, ev, o){ insert(editor, build(ev, o)); },
    /** <summary>Sự kiện của hàm xử lý registerEvent gần nhất chứa vị trí off (null nếu không có / không rõ).</summary> */
    eventAt: function(an, off){ return data ? eventAt(an, off) : null; },
    /** <summary>Sự kiện ev có điền CurEventParam.k không: true / false / null (không biết).</summary> */
    fieldSet: function(ev, k){
      var r = data ? filledBy(ev, k) : null;
      return r === false && k === 'EventTargetBuff' ? null : r; // engine luôn tạo bảng EventTargetBuff (id = nil, lvl = 1), không phải nil
    },
    /** <summary>Bảng sự kiện đã nạp { tên: {...} } (null = chưa nạp).</summary> */
    events: function(){ return data ? data.e : null; },
    /**
     * <summary>Tham số hàm xử lý sự kiện (s = ký hiệu tham số) → { event, params: tên trường của sự kiện đó, all: tên trường của mọi sự kiện };
     * null nếu không phải hàm xử lý sự kiện đã biết, hoặc tài liệu sự kiện chưa đủ (có tham số chưa rõ).</summary>
     */
    handlerParams: function(text, s){
      if (!data || !s || s.kind !== 'param') return null;
      var ev = eventOfParam(text, s.at), e = ev && data.e[ev];
      if (!e || e.u) return null;
      // Hàm đặt tên đăng ký cho nhiều sự kiện: tham số có thể là của sự kiện khác, không kiểm tra
      var m = /function\s+([A-Za-z_][\w.:]*)\s*\(\s*$/.exec(text.slice(Math.max(0, s.at - 300), s.at));
      if (m && (text.match(new RegExp('registerEvent\\s*\\(\\s*["\'][\\w.]+["\']\\s*,\\s*' + m[1].replace(/[.:]/g, '\\$&') + '\\s*\\)', 'g')) || []).length > 1) return null;
      return { event: ev, params: e.p.concat('CurEventParam'), all: data.p };
    },
    _build: build, _eventOfParam: eventOfParam
  };
})(window.Studio = window.Studio || {});
