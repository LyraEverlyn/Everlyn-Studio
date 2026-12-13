/**
 * <summary>
 * [MW events] API sự kiện Mini World cho Everlyn Studio:
 * - Dữ liệu là mảnh "vi/events" / "en/events" của API Pack (assets/data/API Pack/): mỗi mảnh .bin mã hóa AES-GCM bằng khóa
 *   ghép từ HAI phần: phần Worker (Cloudflare Worker trả về sau khi đổi token 1 lần, POST /token rồi POST /key) và phần gói
 *   (pack.json). Thiếu một phần thì không giải mã được; khóa gốc DATA_KEY chỉ nằm trong secret của Worker.
 *   Dữ liệu giải mã chỉ giữ trong bộ nhớ (không lưu localStorage/IndexedDB). Ngôn ngữ theo Editor settings › Code suggestions.
 * - Nạp một lần mọi mảnh của ngôn ngữ (sự kiện + module + enum + core); module/enum/JSON... dựng kiểu bằng _mw-api.js.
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
  /** <summary>Worker cấp token và phần khóa (dùng chung với logo).</summary> */
  var API = 'https://image.lyraeverlyn.workers.dev';
  var PAGE = '/Everlyn-Studio/';
  /** <summary>Thư mục API Pack trong repo (pack.json + vi/, en/).</summary> */
  var PACK = 'assets/data/API%20Pack/';
  /** <summary>Mảnh chứa sự kiện (theo ngôn ngữ: vi/events, en/events). Các mảnh còn lại (module, enum, core) dựng kiểu qua _mw-api.js.</summary> */
  var FRAG = 'events';
  /** <summary>Hàm nhận tên sự kiện ở tham số đầu.</summary> */
  var NAME_FNS = 'registerEvent|unregEvent|triggerEvent|dispatchEvent';
  //#endregion

  //#region [Pack] Nạp và giải mã mảnh API Pack
  var te = new TextEncoder(), packP = null;

  function post(path, body){
    return fetch(API + path, {
      method: 'POST', cache: 'no-store', credentials: 'omit', referrerPolicy: 'strict-origin',
      headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(body)
    }).then(function(r){ if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  }
  function get(url, bin){
    return fetch(url, { cache: 'no-cache', credentials: 'omit' }).then(function(r){
      if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + url);
      return bin ? r.arrayBuffer() : r.json();
    });
  }
  function unb64u(s){ return Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), function(c){ return c.charCodeAt(0); }); }

  /** <summary>pack.json: { v, s: salt, f: { id: phần khóa của gói } } (nhớ lại, lỗi thì lần sau thử lại).</summary> */
  function pack(){
    return packP || (packP = get(PACK + 'pack.json').catch(function(e){ packP = null; throw e; }));
  }

  /**
   * <summary>Giải mã một mảnh: khóa = HKDF(phần Worker || phần gói, salt, "LYAPI1|" + id), AES-GCM với AAD = id.</summary>
   * <returns>Promise đối tượng JSON của mảnh.</returns>
   */
  function open(id, bin, wp, cp, salt){
    var ikm = new Uint8Array(wp.length + cp.length);
    ikm.set(wp, 0); ikm.set(cp, wp.length); wp.fill(0);
    var all = new Uint8Array(bin);
    return crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveKey'])
      .then(function(k){
        ikm.fill(0);
        return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: te.encode(salt), info: te.encode('LYAPI1|' + id) }, k, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
      })
      .then(function(key){ return crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12), additionalData: te.encode(id) }, key, all.slice(12)); })
      .then(function(plain){
        var p = new Uint8Array(plain);
        if (new TextDecoder().decode(p.subarray(0, 4)) !== 'LYD1') throw new Error('format');
        var gz = p.slice(4); p.fill(0);
        return new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
      })
      .then(function(text){ return JSON.parse(text); });
  }

  /**
   * <summary>Nạp các mảnh (vd ["vi/events"]): tải .bin + xin phần khóa của Worker (token dùng 1 lần), giải mã.</summary>
   * <returns>Promise { id: mảnh }.</returns>
   */
  function fragments(ids){
    return pack().then(function(pk){
      ids = ids.filter(function(id){ return pk.f[id]; });
      if (!ids.length) throw new Error('not in pack');
      var bins = Promise.all(ids.map(function(id){ return get(PACK + id.split('/').map(encodeURIComponent).join('/') + '.bin', true); }));
      var keys = post('/token', { p: PAGE }).then(function(r){ return post('/key', { t: r.t, p: PAGE, s: pk.s, i: ids }); });
      return Promise.all([bins, keys]).then(function(r){
        return Promise.all(ids.map(function(id, i){ return open(id, r[0][i], unb64u(r[1].k[id]), unb64u(pk.f[id]), pk.s); }));
      }).then(function(list){ var o = {}; ids.forEach(function(id, i){ o[id] = list[i]; }); return o; });
    });
  }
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

  //#region [Load] Dữ liệu theo ngôn ngữ tài liệu; đổi ngôn ngữ thì nạp bản kia
  var byLang = {}, data = null, state = 'idle', loading = {};

  function docLang(){ return S.settings && S.settings.get('docsLang') === 'vi' ? 'vi' : 'en'; }

  /**
   * <summary>Nạp dữ liệu sự kiện cho một ngôn ngữ (mặc định: ngôn ngữ tài liệu). Bản en chưa có trong gói thì dùng vi.</summary>
   * <returns>Promise dữ liệu.</returns>
   */
  function load(lang){
    lang = lang || docLang();
    if (byLang[lang]) return Promise.resolve(use(lang));
    if (loading[lang]) return loading[lang];
    if (!data) state = 'loading';
    loading[lang] = pack().then(function(pk){
      // Mọi mảnh của ngôn ngữ này (cả internal: Trigger.*, threadpool); bản en chưa có trong gói thì dùng vi
      function ids(l){ return Object.keys(pk.f).filter(function(id){ return id.indexOf(l + '/') === 0; }); }
      var list = ids(lang);
      if (list.indexOf(lang + '/' + FRAG) < 0) list = ids(lang === 'vi' ? 'en' : 'vi');
      return fragments(list);
    }).then(function(o){
        var evId = Object.keys(o).filter(function(id){ return /\/events$/.test(id); })[0];
        var d = shape(o[evId] || {});
        d.raw = merge(o); // bản gộp mọi mảnh (chỉ trong bộ nhớ) cho hộp tra cứu API (_mw-ref.js)
        delete o[evId];
        d.lang = lang;
        d.curT = curType(d);
        d.api = S.mwApi ? S.mwApi.build(o, { ScriptSupportEvent: 1, CurEventParam: 1 }, { CurEventParam: d.curT }) : [];
        byLang[lang] = d; delete loading[lang];
        return use(lang);
      }, function(e){
        delete loading[lang];
        if (!data) state = 'failed';
        console.warn('[mw-events] could not load event data:', e && e.message);
        throw e;
      });
    return loading[lang];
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

  /** <summary>Chuyển sang dữ liệu của một ngôn ngữ đã nạp, dựng lại môi trường kiểu.</summary> */
  function use(lang){
    if (data !== byLang[lang]) {
      data = byLang[lang]; state = 'ready';
      S.intellisense.addProvider(provider); // dựng lại ScriptSupportEvent, CurEventParam với tài liệu mới
      if (S.diagnostics) S.diagnostics.schedule(0);
      if (S.mwColors) S.mwColors.refresh();
    }
    return data;
  }

  /** <summary>Ngôn ngữ tài liệu vừa đổi: nạp bản tương ứng ở nền (trong lúc đó vẫn dùng bản cũ).</summary> */
  function sync(){
    var l = docLang();
    if (data && data !== byLang[l] && !loading[l]) load(l).catch(function(){});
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

  /**
   * <summary>Kiểu CurEventParam của một bản dữ liệu (một ngôn ngữ): trường có kiểu (objid người chơi/sinh vật..., EventTargetPos {x, y, z},
   * EventTargetBuff {id, lvl}), tài liệu ghi rõ objid của ai và sự kiện có tham số nào thì trường có giá trị.
   * mwCur: _diagnostics.js chỉ báo tên không phải trường CurEventParam và cũng không phải tham số của sự kiện nào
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
    if (!editor || !editor.getModel()) { S.ui.toast('Open a script first, then press ' + S.settings.get('eventKey') + ' to add an event.', 'err'); return; }
    // Chưa có bản đúng ngôn ngữ tài liệu: chờ nạp (lỗi thì dùng bản đang có, nếu có)
    if (data && !byLang[docLang()] && !form._wait) {
      form._wait = true;
      load().then(function(){ form._wait = false; form(); }, function(){ form(); setTimeout(function(){ form._wait = false; }, 0); });
      return;
    }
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
    lang: function(){ for (var l in byLang) if (byLang[l] === data) return l; return null; },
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
