/**
 * <summary>
 * [MW reference] Hộp "API reference" (menu API trên thanh menu, phím tắt mặc định Ctrl+Alt+R, đổi trong Editor settings):
 * tra cứu mọi thứ của Mini World rồi chèn vào editor.
 * - Thanh dọc bên trái: All API, Modules, Events, Enums, Globals, Trigger (nội bộ), Lua library, rồi Blocks / Items / Creatures và Color codes.
 * - Tìm không cần dấu theo tên hoặc mô tả, lọc theo nhóm (module, nhóm sự kiện, nhóm hằng...), chia trang, cột thẳng hàng.
 * - Bên phải: tài liệu, tham số, giá trị trả về, xem trước code; hàm của module ghi rõ nhận gì (Player: chỉ người chơi, Actor: người chơi và sinh vật).
 * - Ngôn ngữ tài liệu là MỘT cài đặt chung cho cả app (Editor settings › Code suggestions); chân hộp có lối tắt tới đó. ID chưa có bản dịch riêng nên hai ngôn ngữ dùng chung.
 * - Đầu hộp giống hộp cài đặt: ô tìm hình viên thuốc ở giữa, nút X bên phải.
 * - Mở trên một tên đã biết: nút chính thành Replace (thay tên đó bằng mục cùng loại); mục loại khác thì vẫn Insert.
 * - Insert: chèn đoạn code có ô điền (Actor:getPosition(objid)), sự kiện thì chèn khung ScriptSupportEvent:registerEvent(...).
 *   Không có editor đang mở thì vẫn tra cứu được, nút chính thành Copy.
 * - Mở khi con trỏ đứng trên một tên đã biết (Actor:getPosition, GROUP.NAME, tên sự kiện trong chuỗi): hộp mở sẵn mục đó.
 * Dữ liệu API lấy qua phiên dữ liệu (_api-session.js), giải mã trong bộ nhớ (_mw-events.js); không ghi ra đĩa hay bộ nhớ trình duyệt.
 * © Lyra Everlyn. Code theo giấy phép MIT; dữ liệu API bảo lưu mọi quyền.
 * </summary>
 */
(function(S){
  'use strict';

  //#region [Config]
  /** <summary>Các tab. api = dữ liệu API Mini World; id = danh sách ID của _mw-ids.js.</summary> */
  var TABS = [
    { id: 'all', name: 'All API', icon: 'fa-solid fa-layer-group', api: true },
    { id: 'mod', name: 'Modules', icon: 'fa-solid fa-cubes', api: true, one: 'Function', grp: 'All modules' },
    { id: 'ev', name: 'Events', icon: 'fa-solid fa-bolt', api: true, one: 'Event', grp: 'All event groups' },
    { id: 'enum', name: 'Enums', icon: 'fa-solid fa-list-ol', api: true, one: 'Constant', grp: 'All enums' },
    { id: 'glob', name: 'Globals', icon: 'fa-solid fa-globe', api: true, one: 'Global', grp: 'All globals' },
    { id: 'trig', name: 'Trigger', icon: 'fa-solid fa-gears', api: true, one: 'Internal', grp: 'All internal classes' },
    { id: 'lua', name: 'Lua library', icon: 'fa-solid fa-moon', one: 'Lua', grp: 'All Lua libraries' },
    '-',
    { id: 'block', name: 'Blocks', icon: 'fa-solid fa-cube', ids: true, one: 'Block' },
    { id: 'item', name: 'Items', icon: 'fa-solid fa-gem', ids: true, one: 'Item' },
    { id: 'creature', name: 'Creatures', icon: 'fa-solid fa-paw', ids: true, one: 'Creature' },
    { id: 'color', name: 'Color codes', icon: 'fa-solid fa-palette', one: 'Color code' }
  ];
  /** <summary>Số dòng mỗi trang.</summary> */
  var PAGE = 200;
  //#endregion

  //#region [Helpers]
  function esc(s){ return S.ui.esc(s); }
  function vi(){ return S.settings.get('docsLang') === 'vi'; }
  function L(en, v){ return vi() ? v : en; } // nội dung tài liệu (theo ngôn ngữ tài liệu)
  var tr = S.i18n.t; // chữ giao diện của hộp (theo ngôn ngữ giao diện)
  function txt(d){ return S.luaTypes.text(d); }
  /** <summary>Định dạng số theo ngôn ngữ giao diện.</summary> */
  function nf(){ return S.i18n.lang() === 'vi' ? 'vi-VN' : 'en-US'; }
  function tabOf(id){ return TABS.filter(function(t){ return t.id === id; })[0] || null; }
  /** <summary>Bỏ dấu + chữ thường (tìm "lay vi tri" ra "Lấy vị trí").</summary> */
  function fold(s){ return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[đĐ]/g, 'd').toLowerCase(); }
  /** <summary>Dòng đầu của mô tả (cho danh sách).</summary> */
  function firstLine(s){ return String(s || '').split('\n')[0]; }
  function isId(s){ return /^[A-Za-z_]\w*$/.test(s); }
  /** <summary>Thoát ký tự đặc biệt của snippet Monaco ($ } \).</summary> */
  function snipEsc(s){ return String(s).replace(/[\\$}]/g, '\\$&'); }

  /**
   * <summary>Đoạn gọi hàm có ô điền: prefix(a, b). Chỉ tham số bắt buộc; params = [{ n, opt }].</summary>
   */
  function callSnip(prefix, params){
    var i = 0, req = params.filter(function(p){ return !p.opt && p.n !== '...'; });
    return prefix + '(' + req.map(function(p){ return '${' + (++i) + ':' + snipEsc(p.n) + '}'; }).join(', ') + ')';
  }

  /** <summary>"local a, b = " từ tên giá trị trả về (tên lạ hoặc trùng → r1, r2...).</summary> */
  function localsOf(rets){
    var seen = {}, names = (rets || []).map(function(r, i){
      var n = String(r.n || '').replace(/[^\w]/g, '');
      if (!isId(n) || seen[n] || S.luaLib.KEYWORDS[n]) n = 'r' + (i + 1);
      seen[n] = 1;
      return n;
    });
    return names.length ? 'local ' + names.join(', ') + ' = ' : '';
  }

  /**
   * <summary>Chữ ký gọn "(a:number, b?:string) -> x" hoặc "(second=0) | mô tả" → { params: [{ n, t, opt, d }], rets: [{ n, t }], doc }.</summary>
   */
  function parseLoose(s){
    s = String(s || '');
    var i = s.indexOf(' | '), sig = (i < 0 ? s : s.slice(0, i)).trim(), doc = i < 0 ? '' : s.slice(i + 3).trim();
    var m = /^[^(]*\((.*?)\)\s*(?:->\s*(.+))?$/.exec(sig), out = { params: [], rets: [], doc: doc };
    if (!m) return out;
    splitTop(m[1]).forEach(function(a){
      if (!a) return;
      var p = /^(\.\.\.|[A-Za-z_]\w*)(\?)?\s*(?::\s*([^=]+?))?\s*(?:=\s*(.*))?$/.exec(a);
      if (!p) return;
      out.params.push({ n: p[1], t: (p[3] || '').trim(), opt: !!(p[2] || p[4] != null), d: p[4] != null ? '(default: ' + p[4] + ')' : '' });
    });
    if (m[2]) out.rets = m[2].split(',').map(function(t){ return { n: '', t: t.trim() }; });
    return out;
  }
  //#endregion

  //#region [Rows] Dựng các dòng tra cứu từ dữ liệu
  /**
   * <summary>Một dòng: { k: tab, name, right: cột phải, desc, grp: giá trị lọc nhóm, gl: nhãn nhóm,
   * params: [{ n, t, opt, d, e }], rets: [{ n, t, d }], doc: mô tả đầy đủ, snip(o): đoạn chèn, note, internal }.</summary>
   */
  var cache = { lang: null, data: null, rows: null, groups: null };

  function sigShort(params){ return '(' + params.filter(function(p){ return !p.ig; }).map(function(p){ return p.n + (p.opt ? '?' : ''); }).join(', ') + ')'; }

  /** <summary>Hàm của module trong dữ liệu gốc → dòng.</summary> */
  function fnRow(k, owner, sep, name, f, gl){
    var params = (f.params || []).map(function(p){
      // objid: loại đối tượng thật sự nhận (badge nổi bật); câu mô tả chung chung thì bỏ
      var w = S.mwApi && S.mwApi.who(owner, name, p.name), d = p.desc || '';
      if (w && S.mwApi.genericObj(d)) d = '';
      if (p.ignore) d = (d ? d + ' — ' : '') + L('Not in the official docs: exists in the engine and can be left out.', 'Không có trong tài liệu chính thức: engine có nhận nhưng bỏ qua được.');
      return { n: p.name, t: p.type || '', opt: !!(p.optional || p.ignore || p['default'] != null), ig: !!p.ignore, d: d + (p['default'] != null ? ' (default: ' + p['default'] + ')' : ''), e: p.enum, w: w };
    });
    var rets = Array.isArray(f.returns) ? f.returns.map(function(r){ return { n: r.name, t: r.type || '', d: r.desc || '' }; }) : [];
    var full = owner + sep + name;
    return {
      k: k, name: full, right: sigShort(params), desc: firstLine(f.desc), doc: f.desc || '', grp: owner, gl: owner,
      params: params, rets: rets, retsMore: !!f.returnsIncomplete, internal: !!f.internal,
      snip: function(o){ return (o.locals && rets.length ? localsOf(rets) : '') + callSnip(full, params); }
    };
  }

  /**
   * <summary>Phần "nhận gì" của mô tả module (trước dấu ":"), vd "Players only (playerid = uin)" — Player chỉ nhận người chơi,
   * Actor nhận mọi đối tượng (người chơi và sinh vật), Creature chỉ nhận sinh vật. Quá dài thì cắt.</summary>
   */
  function scopeOf(desc){
    var s = firstLine(desc), i = s.indexOf(':');
    if (i > 0 && i < 90) s = s.slice(0, i);
    return s.length > 60 ? s.slice(0, 58).trim() + '…' : s;
  }

  /** <summary>Dựng mọi dòng API từ dữ liệu đang nạp (một ngôn ngữ).</summary> */
  function buildRows(d){
    var raw = d.raw || {}, rows = [], groups = { mod: [], ev: [], enum: [], glob: [], trig: [], lua: [] };

    // Module: Tên:hàm(...) (gồm cả ScriptSupportEvent)
    var mods = raw.modules || {};
    Object.keys(mods).sort().forEach(function(m){
      var mod = mods[m], fns = mod.functions || {};
      // Nhận gì: theo bảng loại đối tượng (Player = người chơi, Actor = người chơi hoặc sinh vật...), không có thì lấy đầu mô tả module
      var wk = S.mwApi && S.mwApi.who(m, '', 'objid'), sc = wk ? S.mwApi.whoText(wk, S.settings.get('docsLang')) : mod.desc ? scopeOf(mod.desc) : '';
      groups.mod.push({ v: m, label: m, cat: mod.group || '', desc: sc });
      Object.keys(fns).forEach(function(fn){ var r = fnRow('mod', m, ':', fn, fns[fn]); r.scope = sc; rows.push(r); });
    });
    // GameRule.Thuộc_tính (đọc/ghi trực tiếp, tên nằm trong mô tả của GAMEMAKER_RULE)
    var rule = raw.enums && raw.enums.GAMEMAKER_RULE;
    if (mods.GameRule && rule) Object.keys(rule.values || {}).forEach(function(k){
      var v = rule.values[k], m2 = /GameRule\.([A-Za-z_]\w*)/.exec(v.desc || '');
      if (!m2 || (mods.GameRule.functions || {})[m2[1]]) return;
      var full = 'GameRule.' + m2[1];
      rows.push({ k: 'mod', name: full, right: 'property', desc: firstLine(v.desc), doc: (v.desc || '') + '\n\nGAMEMAKER_RULE.' + k + ' = ' + v.value, grp: 'GameRule', gl: 'GameRule', snip: function(){ return full; } });
    });

    // Sự kiện
    Object.keys(d.g).forEach(function(g){ if (g !== 'MiNiVip_3') groups.ev.push({ v: g, label: g, desc: txt(d.g[g]) }); });
    Object.keys(d.e).forEach(function(n){
      var ev = d.e[n];
      rows.push({
        k: 'ev', name: n, right: ev.u ? '?' : ev.p.length ? ev.p.length + (ev.p.length > 1 ? ' params' : ' param') : 'no params', desc: firstLine(txt(ev.d)), doc: txt(ev.d),
        grp: ev.g === 'MiNiVip_3' ? 'MiNiVip_1' : ev.g, gl: ev.g, ev: n, unknown: ev.u,
        params: ev.p.map(function(p){ var x = d.p[p] || {}; return { n: p, t: x.t || 'any', d: txt(x.d), e: x.e }; }),
        snip: function(){ return S.mwEvents._build(n, { arg: 'e', locals: ev.p.slice(), named: false }); }
      });
    });

    // Hằng số: NHÓM.TÊN (_scalar = hằng toàn cục)
    var enums = raw.enums || {};
    Object.keys(enums).forEach(function(g){
      var en = enums[g], vals = en.values || {};
      groups.enum.push({ v: g, label: g === '_scalar' ? 'Single constants' : g, cat: en.group || '', desc: en.desc || '' });
      Object.keys(vals).forEach(function(n){
        var v = vals[n], full = g === '_scalar' ? n : isId(n) ? g + '.' + n : g + n.replace(/^(?!\[)/, '.');
        rows.push({
          k: 'enum', name: full, right: '= ' + v.value, desc: firstLine(v.desc), doc: v.desc || '', grp: g, gl: g === '_scalar' ? '' : g, value: v.value,
          snip: function(){ return snipEsc(full); }
        });
      });
    });

    // Hàm toàn cục riêng của Mini World (không phải thư viện chuẩn), rồi CurEventParam.X
    var std = {};
    S.luaLib.GLOBALS.forEach(function(g){ std[g[0].replace(/[(:].*$/, '')] = 1; });
    Object.keys(S.luaLib.LIBS).forEach(function(l){ std[l] = 1; });
    var gl = (raw.lua && raw.lua.globals) || [];
    gl.forEach(function(s){
      var sig = String(s).split(' | ')[0], name = /^([\w.:]+)/.exec(sig);
      if (!name || std[name[1].split(/[.:]/)[0]]) return;
      var r = parseLoose(s), owner = name[1].indexOf(':') > 0 ? name[1].split(':')[0] : 'Functions';
      if (groups.glob.every(function(x){ return x.v !== owner; })) groups.glob.push({ v: owner, label: owner === 'Functions' ? 'Global functions' : owner });
      rows.push({
        k: 'glob', name: name[1], right: sigShort(r.params), desc: firstLine(r.doc), doc: r.doc, grp: owner, gl: owner === 'Functions' ? '' : owner,
        params: r.params, rets: r.rets, snip: function(o){ return (o.locals && r.rets.length ? localsOf(r.rets) : '') + callSnip(name[1], r.params); }
      });
    });
    var cur = d.c && d.c.f;
    if (cur && Object.keys(cur).length) {
      groups.glob.push({ v: 'CurEventParam', label: 'CurEventParam', desc: txt(d.c.doc) });
      Object.keys(cur).forEach(function(k){
        var full = 'CurEventParam.' + k;
        // Tài liệu từ kiểu CurEventParam (_mw-events.js): kiểu, objid của ai, sự kiện nào điền
        var f = d.curT && d.curT.fields[k], ty = f && f.type, right = !ty || ty.k === 'any' ? 'field' : ty.k === 'table' && ty.sealed ? '{' + Object.keys(ty.fields).join(', ') + '}' : ty.k;
        var doc = f ? f.doc : txt(cur[k].d);
        rows.push({ k: 'glob', name: full, right: right, desc: firstLine(cur[k].d), doc: doc + '\n\n' + txt(d.c.doc), grp: 'CurEventParam', gl: 'CurEventParam', snip: function(){ return full; } });
      });
    }

    // Lớp nội bộ: Trigger, Trigger.<Mod>, threadpool
    var inn = raw.internal || {}, tr = inn.trigger, note = L('Internal class of the visual trigger blocks. It works in scripts, but it is not part of the documented API.', 'Lớp nội bộ của khối lệnh trực quan. Dùng được trong script nhưng không thuộc API có tài liệu.');
    if (tr && tr.modules) Object.keys(tr.modules).forEach(function(m){
      var mod = tr.modules[m];
      if (mod && typeof mod.functions === 'object') {
        // Dạng đầy đủ như module gốc: { desc, extends?, functions }
        var ext = mod['extends'], extNote = ext ? L('Also has every function of ' + ext + '.', 'Dùng được cả mọi hàm của ' + ext + '.') : '';
        groups.trig.push({ v: m, label: m, desc: firstLine(mod.desc) });
        Object.keys(mod.functions).forEach(function(fn){
          var r = fnRow('trig', m, ':', fn, mod.functions[fn], m);
          r.note = note + (extNote ? ' ' + extNote : '');
          rows.push(r);
        });
        return;
      }
      groups.trig.push({ v: m, label: m });
      Object.keys(mod || {}).forEach(function(fn){
        var r = parseLoose(mod[fn]), full = m + ':' + fn;
        rows.push({ k: 'trig', name: full, right: sigShort(r.params), desc: firstLine(r.doc), doc: r.doc, grp: m, gl: m, params: r.params, rets: [], note: note, snip: function(){ return callSnip(full, r.params); } });
      });
    });
    var tp = inn.threadpool;
    if (tp && Array.isArray(tp.functions)) {
      groups.trig.push({ v: 'threadpool', label: 'threadpool', desc: tp.desc || '' });
      tp.functions.forEach(function(s){
        var m = /^([A-Za-z_]\w*)/.exec(String(s));
        if (!m) return;
        var r = parseLoose(s), full = 'threadpool:' + m[1];
        rows.push({ k: 'trig', name: full, right: sigShort(r.params), desc: firstLine(r.doc), doc: r.doc + (tp.desc ? '\n\n' + tp.desc : ''), grp: 'threadpool', gl: 'threadpool', params: r.params, rets: [], note: note, snip: function(){ return callSnip(full, r.params); } });
      });
    }
    return { rows: rows, groups: groups };
  }

  /** <summary>Thư viện chuẩn Lua (danh sách sandbox, tài liệu 2 ngôn ngữ) → dòng. Dựng lại mỗi lần (rẻ, đổi theo ngôn ngữ).</summary> */
  function luaRows(){
    var rows = [], groups = [{ v: '_G', label: 'Global functions' }];
    function add(prefix, grp, e){
      var r = parseLoose(e[0]), name = /^([\w.]+)/.exec(e[0])[1], full = prefix + name, doc = vi() ? e[2] || e[1] : e[1];
      var value = e[0].indexOf('(') < 0;
      rows.push({
        k: 'lua', name: full, right: value ? 'value' : sigShort(r.params), desc: doc, doc: doc, grp: grp, gl: grp === '_G' ? '' : grp,
        params: value ? null : r.params, rets: r.rets, snip: function(o){ return value ? full : (o.locals && r.rets.length ? localsOf(r.rets) : '') + callSnip(full, r.params); }
      });
    }
    S.luaLib.GLOBALS.forEach(function(e){ add('', '_G', e); });
    Object.keys(S.luaLib.LIBS).forEach(function(l){
      var lib = S.luaLib.LIBS[l];
      groups.push({ v: l, label: l, desc: vi() ? lib[1] : lib[0] });
      lib[2].forEach(function(e){ add(l + '.', l, e); });
    });
    return { rows: rows, groups: groups };
  }

  /** <summary>Mã màu và mã định dạng của chuỗi Mini World.</summary> */
  function colorRows(){
    var C = S.colorCodes, rows = [];
    if (!C) return rows;
    Object.keys(C.FIXED).forEach(function(k){
      var f = C.FIXED[k];
      rows.push({ k: 'color', name: '#' + k, right: '#' + f[0], desc: vi() ? f[2] : f[1], doc: L('Text after it is ', 'Chữ phía sau có màu ') + (vi() ? f[2].toLowerCase() : f[1].toLowerCase()) + ' (#' + f[0] + ').', swatch: f[0], snip: function(){ return '#' + k; } });
    });
    rows.push({ k: 'color', name: '#cRRGGBB', right: 'hex', desc: L('Any color by hex value, e.g. #cFF8800', 'Màu bất kỳ theo mã hex, vd #cFF8800'), doc: L('Up to 6 hex digits after #c. Type #c inside a string to open the color picker.', 'Tối đa 6 chữ số hex sau #c. Gõ #c trong chuỗi để mở bảng chọn màu.'), swatch: 'FF8800', snip: function(){ return '#c${1:FF8800}'; } });
    Object.keys(C.ATTR).forEach(function(k){
      var a = C.ATTR[k];
      rows.push({ k: 'color', name: '#' + k, right: 'style', desc: vi() ? a[1] : a[0], doc: vi() ? a[1] : a[0], snip: function(){ return '#' + k; } });
    });
    return rows;
  }

  /** <summary>Dữ liệu API cho ngôn ngữ đang dùng (null = chưa nạp). Dựng lại khi dữ liệu / ngôn ngữ đổi.</summary> */
  function api(){
    var d = S.mwEvents && S.mwEvents.data();
    if (!d || !d.raw) return null;
    var lang = S.settings.get('docsLang');
    if (cache.data !== d || cache.lang !== lang) {
      var b = buildRows(d);
      cache = { data: d, lang: lang, rows: b.rows, groups: b.groups };
    }
    return cache;
  }

  /** <summary>Mọi dòng của một tab (null = đang nạp).</summary> */
  function rowsOf(k){
    var t = tabOf(k);
    if (t.ids) {
      var dd = S.mwIds && S.mwIds._data && S.mwIds._data(k);
      if (!dd) return null;
      return dd.rows.map(function(r){ return { k: k, name: String(r[0]), num: r[0], label: r[1], right: '', desc: r[1], sub: r[2], doc: r[2] || '', snip: function(){ return String(r[0]); } }; });
    }
    if (k === 'lua') return luaRows().rows;
    if (k === 'color') return colorRows();
    var a = api();
    if (!a) return null;
    return k === 'all' ? a.rows : a.rows.filter(function(r){ return r.k === k; });
  }
  function groupsOf(k){
    if (k === 'lua') return luaRows().groups;
    var a = api();
    return a && a.groups[k] || [];
  }

  /**
   * <summary>Tìm: tên đúng → tên bắt đầu bằng → phần sau dấu :/. bắt đầu bằng → tên chứa mọi từ → mô tả chứa.</summary>
   */
  function search(rows, q, grp){
    if (grp) rows = rows.filter(function(r){ return r.grp === grp; });
    q = fold(q).trim();
    if (!q) return rows;
    var a = [], b = [], c = [], dd = [], e = [], words = q.split(/\s+/);
    rows.forEach(function(r){
      var n = r._f || (r._f = fold(r.label ? r.name + ' ' + r.label : r.name)), tail = n.replace(/^.*[:.]/, '');
      if (n === q || tail === q) a.push(r);
      else if (n.indexOf(q) === 0) b.push(r);
      else if (tail.indexOf(q) === 0) c.push(r);
      else if (words.every(function(w){ return n.indexOf(w) >= 0; })) dd.push(r);
      else if (q.length > 1) {
        var ds = r._d || (r._d = fold(r.desc + ' ' + (r.sub || '') + ' ' + r.doc));
        if (words.every(function(w){ return ds.indexOf(w) >= 0; })) e.push(r);
      }
    });
    return a.concat(b, c, dd, e);
  }
  //#endregion

  //#region [Detail] Khung tài liệu bên phải
  function mdLite(s){
    // Mô tả là chữ thường, có thể có `code`: chỉ tô phần code, xuống dòng giữ nguyên
    return esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\n/g, '<br>');
  }

  /** <summary>Tách theo dấu phẩy ở cấp ngoài cùng (bỏ qua phẩy trong (), {}, <>, []; "->" không tính là ngoặc).</summary> */
  function splitTop(s){
    var out = [], dep = 0, st = 0;
    for (var i = 0; i < s.length; i++) {
      var c = s[i];
      if ('({<['.indexOf(c) >= 0) dep++;
      else if (')}]'.indexOf(c) >= 0 || (c === '>' && s[i - 1] !== '-')) dep--;
      else if (c === ',' && !dep) { out.push(s.slice(st, i)); st = i + 1; }
    }
    out.push(s.slice(st));
    return out.map(function(x){ return x.trim(); }).filter(Boolean);
  }
  /** <summary>Kiểu hàm "function(a:boolean,b:T) -> x" → { args: [{ n, t }], ret } ; không phải kiểu hàm có tham số → null.</summary> */
  function fnType(t){
    var m = /^fun(?:ction)?\s*\(/.exec(String(t || '').trim());
    if (!m) return null;
    var s = String(t).trim(), dep = 0, i = m[0].length - 1, end = -1;
    for (; i < s.length; i++) { if (s[i] === '(') dep++; else if (s[i] === ')' && !--dep) { end = i; break; } }
    if (end < 0) return null;
    var args = splitTop(s.slice(m[0].length, end)).map(function(a){ var k = /^([\w.]+\??)\s*:\s*(.+)$/.exec(a); return k ? { n: k[1], t: k[2] } : { n: a, t: '' }; });
    if (!args.length) return null;
    return { args: args, ret: s.slice(end + 1).replace(/^\s*(->|:)\s*/, '').trim() };
  }
  /** <summary>Tên kiểu gọn cho dòng tham số: kiểu hàm có tham số chỉ ghi "function" (đã viết đầy đủ trong khối chữ ký).</summary> */
  function typeShort(t){ return fnType(t) ? 'function' : (t || 'any'); }
  /** <summary>Kiểu viết đầy đủ, cho phép xuống dòng sau dấu phẩy (khi không có khối chữ ký, vd tham số sự kiện).</summary> */
  function typeHtml(t){ return esc(t || 'any').replace(/,/g, ',<wbr>'); }

  /** <summary>Khối chữ ký mở rộng: mỗi tham số một dòng, kiểu hàm tách tiếp từng tham số, dòng cuối là giá trị trả về.</summary> */
  function sigHtml(r){
    var h = ['<div class="apr-sig"><div>' + nameOf(r) + '<span class="p">(</span>' + (r.params.length ? '' : '<span class="p">)</span>') + '</div>'];
    var ps = r.params.filter(function(p){ return !p.ig; });
    ps.forEach(function(p, i){
      var f = fnType(p.t), comma = i < ps.length - 1 ? '<span class="p">,</span>' : '';
      var name = '<b>' + esc(p.n) + '</b>' + (p.opt ? '<i>?</i>' : '');
      if (!f) { h.push('<div class="i1">' + name + (p.t ? '<span class="p">: </span><em>' + typeHtml(p.t) + '</em>' : '') + comma + '</div>'); return; }
      h.push('<div class="i1">' + name + '<span class="p">: </span><em>function</em><span class="p">(</span></div>');
      f.args.forEach(function(a, j){ h.push('<div class="i2">' + esc(a.n) + (a.t ? '<span class="p">: </span><em>' + typeHtml(a.t) + '</em>' : '') + (j < f.args.length - 1 ? '<span class="p">,</span>' : '') + '</div>'); });
      h.push('<div class="i1"><span class="p">)</span>' + (f.ret ? '<span class="p"> → </span><em>' + typeHtml(f.ret) + '</em>' : '') + comma + '</div>');
    });
    if (r.params.length) h.push('<div><span class="p">)</span></div>');
    if (r.rets && r.rets.length) h.push('<div class="ret"><span class="p">→ </span>' + r.rets.map(function(x){ return x.n ? '<b>' + esc(x.n) + '</b>' + (x.t ? '<span class="p">: </span><em>' + typeHtml(x.t) + '</em>' : '') : '<em>' + typeHtml(x.t) + '</em>'; }).join('<span class="p">, </span>') + (r.retsMore ? '<span class="p">, …</span>' : '') + '</div>');
    h.push('</div>');
    return h.join('');
  }

  /** <summary>Một dòng tham số / giá trị trả về: "tên : kiểu" rồi mô tả ở dòng dưới.</summary> */
  function itemHtml(p, full){
    var who = p.w ? '<b class="apr-who apr-who-' + p.w + '"><i class="fa-solid ' + (p.w === 'player' ? 'fa-user' : p.w === 'creature' ? 'fa-paw' : p.w === 'drop' ? 'fa-gem' : 'fa-users') + '"></i> ' + esc(S.mwApi.whoText(p.w, S.settings.get('docsLang'))) + '</b> ' : '';
    var d = who + mdLite(p.d || '') + (p.e ? ' <code class="apr-enum">' + esc(p.e) + '</code>' : '');
    return '<div class="apr-it"><div class="apr-it-h"><b>' + esc(p.n || '—') + '</b>' + (p.opt ? '<i>?</i>' : '') + '<span class="p">:</span><em>' + (full ? typeHtml(p.t) : esc(typeShort(p.t))) + '</em></div>' + (d.trim() ? '<div class="apr-it-d">' + d + '</div>' : '') + '</div>';
  }

  /**
   * <summary>Khung tài liệu: đầu mục (loại, tên, mô tả) → khối chữ ký mở rộng → tab Tham số / Trả về → ghi chú → Sẽ chèn.</summary>
   * <param name="o">Tùy chọn của hộp: locals (lưu kết quả vào biến local), dtab (tab đang mở: 'p' | 'r').</param>
   */
  function detailHtml(r, o){
    if (!r) return '<p class="evf-empty">' + esc(tr('Nothing selected.')) + '</p>';
    var t = tabOf(r.k), h = [];
    h.push('<div class="apr-head">');
    h.push('<div class="apr-kind"><span class="apr-badge apr-' + r.k + '">' + esc(tr(t.one || t.name)) + '</span>' + (r.gl ? '<span>' + esc(r.gl) + '</span>' : '') + (r.internal ? '<span class="apr-warn">' + esc(tr('internal')) + '</span>' : '') + (r.scope ? '<span class="apr-scope"><i class="fa-solid fa-user-check"></i> ' + esc(r.scope) + '</span>' : '') + '</div>');
    h.push('<h4>' + (r.swatch ? '<i class="apr-sw" style="background:#' + r.swatch + '"></i>' : '') + esc(r.label ? r.label : r.name) + (r.params ? '<small>' + esc(sigShort(r.params)) + '</small>' : '') + '</h4>');
    if (r.label) h.push('<p class="apr-id">ID <b>' + esc(r.name) + '</b></p>');
    if (r.doc) h.push('<p class="evf-desc">' + mdLite(r.doc) + '</p>');
    if (r.value != null) h.push('<p class="apr-val">' + esc(tr('Value')) + ' <code>' + esc(r.value) + '</code></p>');
    h.push('</div>');

    var ev = r.k === 'ev', sig = r.params && !ev && (r.params.length || (r.rets && r.rets.length));
    if (sig) h.push(sigHtml(r));

    // Tab: Tham số luôn có (trừ mục không phải hàm), Trả về chỉ khi có giá trị trả về
    var tabs = [];
    if (r.params && (r.params.length || !ev)) tabs.push({ id: 'p', icon: 'fa-sliders', name: ev ? tr('Handler parameters (e.name)') : tr('Parameters'), n: r.params.length, items: r.params, empty: tr('No parameters.') });
    if (r.rets && r.rets.length) tabs.push({ id: 'r', icon: 'fa-arrow-turn-down', name: tr('Returns'), n: r.rets.length, items: r.rets, more: r.retsMore });
    if (r.unknown) h.push('<p class="field-hint">' + esc(tr('Parameters for this event are not known yet.')) + '</p>');
    if (tabs.length) {
      var on = tabs.filter(function(x){ return x.id === o.dtab; })[0] || tabs[0];
      h.push('<div class="apr-dtabs" role="tablist">' + tabs.map(function(x){ return '<button type="button" role="tab" data-dtab="' + x.id + '"' + (x === on ? ' class="on" aria-selected="true"' : '') + '><i class="fa-solid ' + x.icon + '"></i>' + esc(x.name) + '<b>' + x.n + '</b></button>'; }).join('') + '</div>');
      tabs.forEach(function(x){
        h.push('<div class="apr-box" data-dpane="' + x.id + '"' + (x === on ? '' : ' hidden') + '>');
        if (!x.items.length) h.push('<p class="apr-none">' + esc(x.empty) + '</p>');
        x.items.forEach(function(p){ if (!p.ig) h.push(itemHtml(p, !sig)); });
        if (x.more) h.push('<div class="apr-it"><div class="apr-it-h"><b>…</b></div></div>');
        h.push('</div>');
      });
    }
    if (r.note) h.push('<div class="apr-note' + (r.k === 'trig' || r.internal ? ' warn' : '') + '"><i class="fa-solid ' + (r.k === 'trig' || r.internal ? 'fa-triangle-exclamation' : 'fa-circle-info') + '"></i><div>' + esc(r.note) + '</div></div>');
    h.push('<div class="apr-prev-h"><span><i class="fa-solid fa-code"></i>' + esc(tr('Inserts')) + '</span><button class="btn apr-copy" data-copy title="' + esc(tr('Copy to the clipboard')) + '"><i class="fa-regular fa-copy"></i> ' + esc(tr('Copy')) + '</button></div>');
    h.push('<pre class="evf-preview apr-prev">' + codeOf(plainOf(r, o)) + '</pre>');
    if (r.rets && r.rets.length && !ev) h.push('<label class="idp-opt apr-opt"><input type="checkbox" data-o="locals"' + (o.locals ? ' checked' : '') + '> ' + esc(tr('Store the results in local variables')) + '</label>');
    return h.join('');
  }

  /** <summary>Đoạn chèn ở dạng chữ thường (bỏ cú pháp ô điền của snippet).</summary> */
  /** <summary>Tên trong danh sách, tô màu như trong code (module, hàm API, sự kiện, hằng).</summary> */
  function nameOf(r){
    var kind = r.k === 'ev' ? 'event' : r.k === 'enum' || r.k === 'mod' ? 'const' : r.k === 'trig' || r.k === 'glob' || r.k === 'lua' ? 'fn' : null;
    return kind && S.syntax ? S.syntax.nameHtml(r.name, kind) : S.ui.esc(r.name);
  }
  /** <summary>Khung "Sẽ chèn": code tô màu theo bộ màu code đang dùng.</summary> */
  function codeOf(text){ return S.syntax ? S.syntax.html(text) : S.ui.esc(text); }

  function plainOf(r, o){
    return r.snip(o).replace(/\$\{\d+:((?:\\.|[^}])*)\}/g, '$1').replace(/\$\d+/g, '').replace(/\\([\\$}])/g, '$1').replace(/\t/g, '    ').replace(/\n\s*\n/g, '\n').trimEnd();
  }
  //#endregion

  //#region [Insert]
  function insert(editor, r, o, tok){
    if (tok) {
      // Mở trên một tên có sẵn: thay tên đó. Đã có "(...)" phía sau, hoặc là tên sự kiện trong chuỗi: chỉ thay tên.
      var bare = r.k === 'ev' || tok.call || !r.params;
      editor.focus();
      editor.setSelection(tok.range);
      if (bare) { editor.pushUndoStop(); editor.executeEdits('mw-ref', [{ range: tok.range, text: r.k === 'ev' || r.params ? r.name : plainOf(r, {}), forceMoveMarkers: true }]); editor.pushUndoStop(); }
      else editor.getContribution('snippetController2').insert(r.snip(o));
      return;
    }
    if (r.k === 'ev') { S.mwEvents.insert(editor, r.ev, { arg: 'e', locals: r.params.map(function(p){ return p.n; }), named: false }); return; }
    editor.focus();
    // Con trỏ nằm giữa một tên (Act|or): chèn sau tên đó, không tách đôi
    var sel = editor.getSelection(), model = editor.getModel();
    if (sel.isEmpty()) {
      var line = model.getLineContent(sel.positionLineNumber), c = sel.positionColumn;
      if (/\w/.test(line.charAt(c - 2)) && /\w/.test(line.charAt(c - 1))) {
        while (c <= line.length && /\w/.test(line.charAt(c - 1))) c++;
        editor.setPosition({ lineNumber: sel.positionLineNumber, column: c });
      }
    }
    editor.getContribution('snippetController2').insert(r.snip(o));
  }

  /**
   * <summary>Tên dưới con trỏ: "Actor:getPosition", "GROUP.NAME", tên sự kiện trong registerEvent("...").
   * Trả { text, range, call: ngay sau là "(" } hoặc null.</summary>
   */
  function tokenAt(editor){
    var model = editor.getModel(), pos = editor.getPosition(), sel = editor.getSelection();
    if (sel && !sel.isEmpty()) return sel.startLineNumber === sel.endLineNumber ? { text: model.getValueInRange(sel).trim(), range: sel, call: false } : null;
    var line = model.getLineContent(pos.lineNumber), re = /[A-Za-z_][\w]*(?:\s*[.:]\s*[A-Za-z_]\w*)*/g, m;
    while ((m = re.exec(line))) {
      var a = m.index + 1, b = a + m[0].length;
      if (pos.column < a || pos.column > b) continue;
      return { text: m[0].replace(/\s+/g, ''), range: new monaco.Range(pos.lineNumber, a, pos.lineNumber, b), call: /^\s*\(/.test(line.slice(b - 1)) };
    }
    return null;
  }

  /** <summary>Tìm dòng khớp đúng tên (Actor.getPosition cũng khớp Actor:getPosition). Trả { tab, row } hoặc { tab, grp }.</summary> */
  function locate(word){
    var a = api();
    if (!word || !a) return null;
    var w = word.replace(/\./g, ':'), hit = null;
    a.rows.some(function(r){ if (r.name === word || r.name.replace(/\./g, ':') === w) { hit = r; return true; } return false; });
    if (hit) return { tab: hit.k, row: hit };
    var lua = luaRows().rows.filter(function(r){ return r.name === word; })[0];
    if (lua) return { tab: 'lua', row: lua };
    var head = word.split(/[.:]/)[0];
    var tabs = ['mod', 'enum', 'glob', 'trig'];
    for (var i = 0; i < tabs.length; i++) if (a.groups[tabs[i]].some(function(g){ return g.v === head || g.v === word; })) return { tab: tabs[i], grp: a.groups[tabs[i]].some(function(g){ return g.v === word; }) ? word : head };
    return null;
  }
  //#endregion

  //#region [Dialog]
  var last = { tab: 'all', q: {}, grp: {}, sel: {} };

  /**
   * <summary>Mở hộp tra cứu. tab = tab mở sẵn (bỏ trống: tab lần trước, hoặc theo tên dưới con trỏ).</summary>
   */
  function open(tab){
    var editor = S.editors && S.editors.editor && S.editors.editor();
    if (editor && !editor.getModel()) editor = null;
    var hit = null, tok = null;
    if (!tab && editor) { try { tok = tokenAt(editor); hit = tok && locate(tok.text); } catch (e) { hit = null; } }
    if (!hit) tok = null; // chỉ thay khi tên dưới con trỏ là một mục đã biết
    var k = tab || (hit && hit.tab) || last.tab;
    if (hit) { last.q[hit.tab] = ''; if (hit.row) { last.grp[hit.tab] = ''; last.sel[hit.tab] = hit.row.name; } else last.grp[hit.tab] = hit.grp; }
    var opts = { locals: !!S.prefs.get('apiLocals', false) };

    var ok0 = !editor ? 'Copy' : tok ? 'Replace' : 'Insert';
    var html =
      '<div class="apr-root">' +
      // Đầu hộp giống hộp cài đặt: tiêu đề trái, ô tìm (viên thuốc) ở giữa, X phải
      '<div class="sd-head"><h3>' + esc(tr('API reference')) + '</h3>' +
        '<div class="field sd-find"><i class="fa-solid fa-magnifying-glass"></i><input id="aprQ" type="search" spellcheck="false" autocomplete="off" placeholder="' + esc(tr('Search by name or description')) + '" aria-label="' + esc(tr('Search the API')) + '"></div>' +
        '<button class="sd-x" data-x="cancel" title="' + esc(tr('Close (Esc)')) + '" aria-label="' + esc(tr('Close')) + '"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div class="side-dlg idp apr">' +
        '<div class="th-tabs side-tabs" role="tablist" aria-orientation="vertical">' + TABS.map(function(t){
          if (t === '-') return '<hr class="apr-sep">';
          return '<button role="tab" data-apt="' + t.id + '"><i class="' + t.icon + '"></i> ' + esc(tr(t.name)) + '<small data-cnt="' + t.id + '"></small></button>';
        }).join('') + '</div>' +
        '<div class="apr-pane">' +
          '<div class="apr-top">' +
            '<div class="field apr-grp"><select id="aprG" aria-label="' + esc(tr('Filter by group')) + '"></select></div>' +
            '<span class="apr-count" id="aprCount"></span>' +
          '</div>' +
          '<div class="apr-main">' +
            '<div class="apr-col">' +
              '<div class="evf-list apr-list" id="aprList" role="listbox" tabindex="-1"></div>' +
              '<div class="idp-pager" id="aprPager">' +
                '<button class="btn idp-pg" data-pg="-1" title="' + esc(tr('Previous page (Alt+←)')) + '"><i class="fa-solid fa-chevron-left"></i></button>' +
                '<span id="aprMore"></span>' +
                '<button class="btn idp-pg" data-pg="1" title="' + esc(tr('Next page (Alt+→)')) + '"><i class="fa-solid fa-chevron-right"></i></button>' +
              '</div>' +
            '</div>' +
            '<div class="evf-detail apr-detail" id="aprDetail"></div>' +
          '</div>' +
        '</div>' +
      '</div>' +
      // Chân hộp: ngôn ngữ tài liệu (một cài đặt chung cho cả app) bên trái, nút bên phải
      '<div class="dlg-acts apr-acts"><button class="apr-langlink" data-apr-lang title="' + esc(tr('Docs language for the whole app: suggestions, hovers, events and this box')) + '">' +
        '<i class="fa-solid fa-language"></i> ' + esc(tr('Docs:')) + ' <b>' + (vi() ? 'Tiếng Việt' : 'English') + '</b> <u>' + esc(tr('Change')) + '</u></button>' +
        '<button class="btn" data-x="cancel">' + esc(tr('Cancel')) + '</button><button class="btn btn-primary" data-x="ok">' + esc(tr(ok0)) + '</button></div>' +
      '</div>';

    var cur = null, shown = [], page = 0, all = [];
    return S.ui.dialog({
      title: 'API reference', html: html, ok: ok0, wide: true, bare: true,
      onOpen: function(d){
        d.classList.add('apr-dlg');
        var q = d.querySelector('#aprQ'), g = d.querySelector('#aprG'), list = d.querySelector('#aprList'), det = d.querySelector('#aprDetail');
        var pager = d.querySelector('#aprPager'), more = d.querySelector('#aprMore');

        function counts(){
          TABS.forEach(function(t){
            if (t === '-') return;
            var s = d.querySelector('[data-cnt="' + t.id + '"]'), rs = null;
            try { rs = rowsOf(t.id); } catch (e) { rs = null; }
            if (s) s.textContent = rs ? rs.length.toLocaleString(nf()) : '';
          });
        }

        function tab(id){
          k = id; last.tab = id;
          d.querySelectorAll('[data-apt]').forEach(function(b){ var on = b.dataset.apt === id; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
          q.value = last.q[id] || '';
          var t = tabOf(id);
          fill();
        }
        /** <summary>Nạp dữ liệu (nếu cần) rồi vẽ.</summary> */
        function fill(){
          var t = tabOf(k), rs = rowsOf(k);
          if (!rs) {
            list.innerHTML = '<p class="evf-empty"><i class="fa-solid fa-spinner fa-spin"></i> ' + esc(tr('Loading…')) + '</p>'; det.innerHTML = ''; pager.hidden = true; g.parentNode.hidden = true;
            var want = k, p = t.ids ? S.mwIds.load(k) : S.mwEvents.load();
            p.then(function(){ counts(); if (k === want) fill(); }, function(){
              if (k === want) list.innerHTML = '<p class="evf-empty">' + esc(tr(t.ids ? 'Could not load the ID list. Check your connection and try again.' : 'Could not load the Mini World API. Check your connection and try again.')) + '</p>';
            });
            return;
          }
          all = rs;
          var gs = groupsOf(k);
          g.parentNode.hidden = !gs.length && k !== 'all';
          if (k === 'all') g.innerHTML = '<option value="">' + esc(tr('Everything')) + '</option>' + TABS.filter(function(x){ return x.api && x.id !== 'all'; }).map(function(x){ return '<option value="' + x.id + '">' + esc(tr(x.name)) + '</option>'; }).join('');
          else {
            var cats = {}, order = [];
            gs.forEach(function(x){ var c = x.cat || ''; if (!cats[c]) { cats[c] = []; order.push(c); } cats[c].push(x); });
            g.innerHTML = '<option value="">' + esc(tr(t.grp || 'All')) + '</option>' + order.map(function(c){
              var opts = cats[c].map(function(x){ return '<option value="' + esc(x.v) + '">' + esc(tr(x.label) + (x.desc ? ' · ' + scopeOf(x.desc) : '')) + '</option>'; }).join('');
              return c ? '<optgroup label="' + esc(c) + '">' + opts + '</optgroup>' : opts;
            }).join('');
          }
          g.value = last.grp[k] || '';
          if (g.value !== (last.grp[k] || '')) last.grp[k] = '';
          cur = last.sel[k] || null;
          render();
        }

        function results(){
          if (k === 'all') { var kk = g.value; return search(kk ? all.filter(function(r){ return r.k === kk; }) : all, q.value); }
          return search(all, q.value, g.value);
        }
        function rowByName(n){ for (var i = 0; i < shown.length; i++) if (shown[i].name === n) return shown[i]; return null; }

        /** <summary>Vẽ một trang (to = số trang; bỏ trống = trang có dòng đang chọn).</summary> */
        function render(to){
          var res = results(), pages = Math.max(1, Math.ceil(res.length / PAGE)), at = -1;
          if (cur != null) for (var i = 0; i < res.length; i++) if (res[i].name === cur) { at = i; break; }
          if (to != null) page = Math.max(0, Math.min(pages - 1, to));
          else page = at >= 0 ? Math.floor(at / PAGE) : 0;
          shown = res.slice(page * PAGE, page * PAGE + PAGE);
          if (to != null || !rowByName(cur)) cur = shown.length ? shown[0].name : null;
          var t = tabOf(k);
          list.classList.toggle('apr-ids', !!t.ids);
          list.innerHTML = shown.length ? shown.map(function(r){
            var on = r.name === cur ? ' on' : '';
            if (t.ids) return '<div class="evf-item idp-item' + on + '" role="option" data-n="' + esc(r.name) + '"><em>' + esc(r.name) + '</em><div><b>' + esc(r.label) + '</b>' + (r.sub ? '<span>' + esc(r.sub) + '</span>' : '') + '</div></div>';
            return '<div class="evf-item apr-row' + on + (r.unknown || r.internal ? ' unknown' : '') + '" role="option" data-n="' + esc(r.name) + '">' +
              (k === 'all' ? '<i class="apr-dot apr-' + r.k + '" title="' + esc(tr(tabOf(r.k).name)) + '"></i>' : r.swatch ? '<i class="apr-sw" style="background:#' + r.swatch + '"></i>' : '<i></i>') +
              '<b>' + nameOf(r) + '</b><em>' + esc(r.right) + '</em>' + (r.desc ? '<span>' + esc(r.desc) + '</span>' : '') + '</div>';
          }).join('') : '<p class="evf-empty">' + esc(tr('Nothing matches.')) + '</p>';
          d.querySelector('#aprCount').textContent = S.i18n.tn(res.length, '{0} result', '{0} results').replace(String(res.length), res.length.toLocaleString(nf()));
          pager.hidden = res.length <= PAGE;
          more.textContent = res.length ? tr('{0}–{1} of {2}', (page * PAGE + 1).toLocaleString(nf()), (page * PAGE + shown.length).toLocaleString(nf()), res.length.toLocaleString(nf())) : '';
          pager.querySelector('[data-pg="-1"]').disabled = page === 0;
          pager.querySelector('[data-pg="1"]').disabled = page >= pages - 1;
          if (to != null) list.scrollTop = 0;
          var on = list.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest' });
          detail();
        }
        function detail(){
          var r = rowByName(cur);
          // Module ít dùng chỉ mới có tên hàm: tải tài liệu của nó rồi vẽ lại
          if (r && r.k === 'mod' && S.mwEvents.isStub && S.mwEvents.isStub(r.grp)) {
            det.innerHTML = '<p class="evf-empty"><i class="fa-solid fa-spinner fa-spin"></i> ' + esc(tr('Loading…')) + '</p>';
            var want = cur;
            S.mwEvents.need(r.grp).then(function(ok){
              if (cur !== want) return;
              if (ok) { fill(); return; }
              det.innerHTML = '<p class="evf-empty">' + esc(tr('The docs for this module are not available in this session. Reload Studio later to get them.')) + '</p>';
            });
            return;
          }
          det.innerHTML = detailHtml(r, opts); det.scrollTop = 0;
          // Chỉ "Replace" khi mục đang chọn cùng loại với tên dưới con trỏ (vd hàm thay hàm); loại khác thì chèn mới
          var okb = d.querySelector('[data-x=ok]');
          if (okb && editor) okb.textContent = tr(sameKind(r) ? 'Replace' : 'Insert');
        }
        function choose(n){
          cur = n; last.sel[k] = n;
          list.querySelectorAll('.evf-item').forEach(function(x){ x.classList.toggle('on', x.dataset.n === n); });
          detail();
        }
        function move(dl){
          if (!shown.length) return;
          var i = -1; shown.forEach(function(r, j){ if (r.name === cur) i = j; });
          choose(shown[Math.max(0, Math.min(shown.length - 1, i + dl))].name);
          var on = list.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest' });
        }

        d.querySelector('.side-tabs').addEventListener('click', function(e){ var b = e.target.closest('[data-apt]'); if (b && b.dataset.apt !== k) { tab(b.dataset.apt); q.focus(); } });
        q.addEventListener('input', function(){ last.q[k] = q.value; cur = null; render(); });
        g.addEventListener('change', function(){ last.grp[k] = g.value; cur = null; render(); });
        pager.addEventListener('click', function(e){ var b = e.target.closest('[data-pg]'); if (b && !b.disabled) { render(page + +b.dataset.pg); q.focus(); } });
        q.addEventListener('keydown', function(e){
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); move(e.key === 'ArrowDown' ? 1 : -1); }
          else if (e.key === 'PageDown' || e.key === 'PageUp') { e.preventDefault(); move(e.key === 'PageDown' ? 8 : -8); }
          else if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); if (!pager.hidden) render(page + (e.key === 'ArrowRight' ? 1 : -1)); }
        });
        list.addEventListener('click', function(e){ var it = e.target.closest('.evf-item'); if (it) choose(it.dataset.n); });
        list.addEventListener('dblclick', function(e){ if (e.target.closest('.evf-item')) d.querySelector('[data-x=ok]').click(); });
        det.addEventListener('change', function(e){
          if (e.target.dataset.o === 'locals') { opts.locals = e.target.checked; S.prefs.set('apiLocals', opts.locals); var pv = det.querySelector('.apr-prev'), r = rowByName(cur); if (pv && r) pv.innerHTML = codeOf(plainOf(r, opts)); }
        });
        det.addEventListener('click', function(e){
          // Tab Tham số / Trả về: chỉ ẩn hiện, nhớ tab đang mở khi chuyển sang mục khác
          var tb = e.target.closest('[data-dtab]');
          if (tb) {
            opts.dtab = tb.dataset.dtab;
            det.querySelectorAll('[data-dtab]').forEach(function(x){ var y = x === tb; x.classList.toggle('on', y); if (y) x.setAttribute('aria-selected', 'true'); else x.removeAttribute('aria-selected'); });
            det.querySelectorAll('[data-dpane]').forEach(function(x){ x.hidden = x.dataset.dpane !== opts.dtab; });
            return;
          }
          if (!e.target.closest('[data-copy]')) return;
          var r = rowByName(cur);
          if (r) copy(plainOf(r, opts));
        });
        // Đổi ngôn ngữ tài liệu ở một chỗ duy nhất (Editor settings › Language), áp cho cả app
        d.querySelector('[data-apr-lang]').addEventListener('click', function(){ S.ui.closeDialog(); setTimeout(function(){ S.settings.open('lang'); }, 0); });
        q.addEventListener('keydown', function(e){ if (e.key === 'Escape' && q.value) { e.preventDefault(); e.stopPropagation(); q.value = ''; last.q[k] = ''; cur = null; render(); } });
        tab(k);
        counts();
        setTimeout(function(){ q.focus({ preventScroll: true }); q.select(); }, 0);
        // Dữ liệu chưa nạp, hoặc đang là ngôn ngữ khác với cài đặt: nạp đúng ngôn ngữ rồi vẽ lại
        if (S.mwEvents && (!S.mwEvents.data() || S.mwEvents.lang() !== S.settings.get('docsLang')))
          S.mwEvents.load().then(function(){ counts(); if (tabOf(k).api) fill(); }, function(){});
        if (S.mwIds) Promise.all(S.mwIds.CATS.map(function(c){ return S.mwIds.load(c.id).catch(function(){}); })).then(counts);
      },
      onOk: function(){
        var r = rowByNameAll(cur);
        if (!r) return false;
        return r;
      }
    }).then(function(r){
      if (!r) return;
      if (editor) insert(editor, r, opts, sameKind(r) ? tok : null);
      else copy(plainOf(r, opts));
    });
    function sameKind(r){ return !!(tok && hit && r && r.k === hit.tab); }
    function rowByNameAll(n){ for (var i = 0; i < shown.length; i++) if (shown[i].name === n) return shown[i]; return null; }
  }

  function copy(text){
    if (!navigator.clipboard) { S.ui.toast('Copying is not available in this browser.', 'err'); return; }
    navigator.clipboard.writeText(text).then(function(){ S.ui.toast('Copied.'); }, function(){ S.ui.toast('Could not copy.', 'err'); });
  }
  //#endregion

  S.mwRef = { open: open, TABS: TABS, _rows: rowsOf, _locate: locate, _token: tokenAt, _search: search };
})(window.Studio = window.Studio || {});
