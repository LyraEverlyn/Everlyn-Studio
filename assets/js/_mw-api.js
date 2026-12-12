/**
 * <summary>
 * [MW API] Dựng kiểu cho IntelliSense từ các mảnh API Pack đã giải mã (một ngôn ngữ):
 * - modules/<Tên>: bảng toàn cục Tên với các hàm gọi bằng ":" (Actor:getPosition(objid)), tham số, giá trị trả về, tài liệu.
 * - enums: bảng hằng số NHÓM.TÊN (giá trị + mô tả); nhóm _scalar là các hằng toàn cục đơn lẻ.
 * - core: hàm toàn cục riêng của Mini World ngoài thư viện chuẩn Lua (JSON, LoadLuaScript, printtag, warn).
 * - internal: Trigger (lớp của khối lệnh trực quan: Trigger:wait, Trigger.Actor:getPosition...) và threadpool (wait, work).
 * Hàm đánh dấu internal (công dụng chưa rõ) VẪN được thêm (để không bị báo "không có trường này" khi dùng),
 * nhưng xếp cuối danh sách gợi ý và ghi rõ là nội bộ.
 * Không tự nạp gì: _mw-events.js nạp mảnh rồi gọi S.mwApi.build(mảnh) và trả kết quả qua provider "mw-events".
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';
  var T = S.luaTypes;
  var SRC = 'Mini World';

  //#region [Helpers]
  function field(name, type, doc){ return { name: name, type: type, doc: doc, kind: type.k === 'function' ? 'function' : 'value' }; }

  /** <summary>Tài liệu hàm: mô tả + danh sách giá trị trả về (nếu biết).</summary> */
  function funcDoc(f){
    var parts = [f.desc || ''];
    if (Array.isArray(f.returns) && f.returns.length) {
      parts.push(f.returns.map(function(r){ return '`' + r.name + '`' + (r.type ? ': ' + r.type : '') + (r.desc ? ' — ' + r.desc : ''); }).map(function(x){ return '- ' + x; }).join('\n'));
    }
    return parts.filter(Boolean).join('\n\n');
  }

  /** <summary>Ghi chú cho hàm nội bộ / chưa rõ công dụng (theo ngôn ngữ tài liệu khi đọc).</summary> */
  var INTERNAL_NOTE = ['*Internal or undocumented: it exists in the game, but what it does may be unclear or change.*', '*Hàm nội bộ hoặc chưa có tài liệu: có trong game nhưng công dụng có thể chưa rõ hoặc thay đổi.*'];

  /**
   * <summary>Hàm từ chữ ký gọn của lớp nội bộ: "(objid, dir:table, speed, decay=0) | mô tả".
   * Tham số có "=giá trị" là tùy chọn; phần hỏng (vd "info={") bị bỏ qua.</summary>
   */
  function looseFunc(owner, name, s){
    var i = s.indexOf(' | '), sig = (i < 0 ? s : s.slice(0, i)).trim(), doc = i < 0 ? '' : s.slice(i + 3).trim();
    var fn = T.func({ name: owner + ':' + name, doc: doc, method: true, params: [], rets: [] });
    var inner = sig.replace(/^\(/, '').replace(/\)\s*$/, '');
    inner.split(',').forEach(function(a){
      a = a.trim();
      if (!a) return;
      if (a === '...') { fn.vararg = true; fn.varType = 'any'; return; }
      var m = /^([A-Za-z_]\w*)\s*(?::\s*([\w|]+))?\s*(?:=\s*(.*))?$/.exec(a);
      if (!m) return;
      fn.params.push({ name: m[1], type: T.parseType(m[2]), label: m[2] || '', opt: m[3] != null, desc: m[3] != null ? '(default: ' + m[3] + ')' : '' });
    });
    fn.retLabel = '';
    fn.rets = []; // chưa biết trả gì
    fn.retCount = null;
    return { type: fn, doc: doc };
  }

  /** <summary>Kiểu hàm từ mô tả trong dữ liệu: { desc, params: [{name, type, desc, enum, default, optional}], returns }.</summary> */
  function funcType(owner, name, f){
    var fn = T.func({ name: owner + ':' + name, doc: funcDoc(f), method: true, params: [], rets: [] });
    (f.params || []).forEach(function(p){
      if (p.name === '...') { fn.vararg = true; fn.varType = p.type || 'any'; return; }
      var label = (p.type || '') + (p.enum ? (p.type ? ' ' : '') + '(' + p.enum + ')' : '');
      fn.params.push({
        name: p.name, type: T.parseType(p.type), label: label, opt: !!(p.optional || p['default'] != null),
        desc: (p.desc || '') + (p['default'] != null ? ' (default: ' + p['default'] + ')' : '')
      });
    });
    if (Array.isArray(f.returns)) {
      fn.rets = f.returns.map(function(r){ return T.parseType(r.type); });
      fn.retLabel = f.returns.map(function(r){ return r.name + (r.type ? ': ' + r.type : ''); }).join(', ') + (f.returnsIncomplete ? ', ...' : '');
      fn.retCount = f.returnsIncomplete ? null : f.returns.length; // số giá trị trả về (null = chưa biết hết)
    } else fn.retCount = null;
    return fn;
  }
  //#endregion

  //#region [Build]
  /**
   * <summary>Dựng danh sách toàn cục từ các mảnh (đã gộp theo khóa gốc).</summary>
   * <param name="frags">{ id: mảnh } — mảnh giữ khóa gốc cấp trên cùng (modules, enums, lua...).</param>
   * <param name="skip">Tên toàn cục đã có nơi khác (vd ScriptSupportEvent từ mảnh sự kiện).</param>
   * <returns>[{ name, type, doc, kind, source }]</returns>
   */
  function build(frags, skip){
    var all = {};
    Object.keys(frags).forEach(function(id){
      var fr = frags[id];
      Object.keys(fr).forEach(function(k){
        if (all[k] && typeof all[k] === 'object' && !Array.isArray(all[k])) Object.assign(all[k], fr[k]); else all[k] = fr[k];
      });
    });
    var out = [], seen = Object.assign(Object.create(null), skip || {});
    function add(name, type, doc, kind){ if (seen[name]) return; seen[name] = 1; out.push({ name: name, type: type, doc: doc, kind: kind, source: SRC }); }

    // Module: Tên:hàm(...)
    var mods = {};
    Object.keys(all.modules || {}).forEach(function(m){
      var mod = all.modules[m], t = mods[m] = T.table(m);
      t.doc = mod.desc || ''; t.lib = true; t.mw = 'module';
      Object.keys(mod.functions || {}).forEach(function(fn){
        var f = mod.functions[fn], fl = field(fn, funcType(m, fn, f), funcDoc(f));
        if (f.internal) { fl.internal = true; fl.doc = [fl.doc ? fl.doc + '\n\n' + INTERNAL_NOTE[0] : INTERNAL_NOTE[0], fl.doc ? fl.doc + '\n\n' + INTERNAL_NOTE[1] : INTERNAL_NOTE[1]]; }
        t.fields[fn] = fl;
      });
      add(m, t, t.doc, 'lib');
    });
    // Player và Creature dùng được mọi hàm của Actor (ví dụ chính thức: Player:getPosition(playerId), Player:setPosition(...)).
    // Hàm riêng của module đứng trước, hàm cùng tên của Actor bị che.
    ['Player', 'Creature'].forEach(function(m){ if (mods[m] && mods.Actor) mods[m].mixins.push(mods.Actor); });
    // GameRule đọc/ghi thẳng dạng thuộc tính: GameRule.Weather = 2 (tên thuộc tính nằm trong mô tả của GAMEMAKER_RULE)
    var rule = all.enums && all.enums.GAMEMAKER_RULE;
    if (mods.GameRule && rule) Object.keys(rule.values || {}).forEach(function(k){
      var v = rule.values[k], m2 = /GameRule\.([A-Za-z_]\w*)/.exec(v.desc || '');
      if (m2 && !mods.GameRule.fields[m2[1]]) mods.GameRule.fields[m2[1]] = { name: m2[1], type: T.NUM, doc: (v.desc || '') + ' (' + k + ' = ' + v.value + ')', kind: 'value' };
    });

    // Hằng số: NHÓM.TÊN; _scalar là hằng toàn cục
    Object.keys(all.enums || {}).forEach(function(g){
      var en = all.enums[g], vals = en.values || {};
      if (g === '_scalar') {
        Object.keys(vals).forEach(function(n){ var v = vals[n]; add(n, typeof v.value === 'string' ? T.STR : T.NUM, '= ' + v.value + (v.desc ? ' — ' + v.desc : ''), 'value'); });
        return;
      }
      var t = T.table(g);
      t.doc = en.desc || ''; t.lib = true; t.mw = 'enum';
      Object.keys(vals).forEach(function(n){
        if (!/^[A-Za-z_]\w*$/.test(n)) return; // khóa dạng [GameActorType.X] không gõ được dạng NHÓM.TÊN
        var v = vals[n];
        t.fields[n] = { name: n, type: typeof v.value === 'string' ? T.STR : T.NUM, doc: '= ' + v.value + (v.desc ? ' — ' + v.desc : ''), kind: 'value' };
      });
      add(g, t, t.doc, 'lib');
    });

    // Hàm toàn cục riêng của Mini World (bỏ những hàm thư viện chuẩn đã có)
    var std = T.std().globals, objs = {};
    ((all.lua && all.lua.globals) || []).forEach(function(s){
      var i = s.indexOf(' | '), sig = i < 0 ? s : s.slice(0, i), doc = i < 0 ? '' : s.slice(i + 3);
      var om = /^([A-Za-z_]\w*):(\w+)\((.*)$/.exec(sig);
      if (om) { // JSON:encode(...) → bảng JSON có phương thức
        var r = T.parseSig(om[2] + '(' + om[3], doc);
        if (!r) return;
        r.type.method = true; r.type.name = om[1] + ':' + om[2];
        (objs[om[1]] = objs[om[1]] || []).push(r);
        return;
      }
      var r2 = T.parseSig(sig, doc);
      if (r2 && !std[r2.name]) add(r2.name, r2.type, doc, r2.value ? 'value' : 'function');
    });
    Object.keys(objs).forEach(function(o){
      if (std[o]) return;
      var t = T.table(o); t.lib = true; t.mw = 'module';
      objs[o].forEach(function(r){ t.fields[r.name] = field(r.name, r.type, r.doc); });
      add(o, t, '', 'lib');
    });

    // Lớp nội bộ: Trigger (Trigger:wait, Trigger.Actor:getPosition...) và threadpool
    var inn = all.internal || {}, tr = inn.trigger;
    if (tr && tr.modules) {
      var root = T.table('Trigger'); root.doc = tr.desc || ''; root.lib = true; root.mw = 'module';
      Object.keys(tr.modules).forEach(function(m){
        var tt = root;
        if (m !== 'Trigger') {
          var sub = m.slice(m.indexOf('.') + 1);
          tt = T.table(m); tt.doc = m; tt.lib = true; tt.mw = 'module';
          root.fields[sub] = { name: sub, type: tt, doc: m, kind: 'value' };
        }
        Object.keys(tr.modules[m]).forEach(function(fn){
          var r = looseFunc(m, fn, String(tr.modules[m][fn]));
          tt.fields[fn] = field(fn, r.type, r.doc);
        });
      });
      add('Trigger', root, root.doc, 'lib');
    }
    var tp = inn.threadpool;
    if (tp && Array.isArray(tp.functions)) {
      var pool = T.table('threadpool'); pool.doc = tp.desc || ''; pool.lib = true; pool.mw = 'module';
      tp.functions.forEach(function(s){
        var m = /^([A-Za-z_]\w*)(\(.*)$/.exec(String(s));
        if (!m) return;
        var r = looseFunc('threadpool', m[1], m[2]);
        pool.fields[m[1]] = field(m[1], r.type, r.doc);
      });
      add('threadpool', pool, pool.doc, 'lib');
    }
    return out;
  }
  //#endregion

  S.mwApi = { build: build };
})(window.Studio = window.Studio || {});
