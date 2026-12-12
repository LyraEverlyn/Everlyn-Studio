/**
 * <summary>
 * [MW API] Dựng kiểu cho IntelliSense từ các mảnh API Pack đã giải mã (một ngôn ngữ):
 * - modules/<Tên>: bảng toàn cục Tên với các hàm gọi bằng ":" (Actor:getPosition(objid)), tham số, giá trị trả về, tài liệu.
 * - enums: bảng hằng số NHÓM.TÊN (giá trị + mô tả); nhóm _scalar là các hằng toàn cục đơn lẻ.
 * - core: hàm toàn cục riêng của Mini World ngoài thư viện chuẩn Lua (JSON, LoadLuaScript, printtag, warn).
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
    }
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
    Object.keys(all.modules || {}).forEach(function(m){
      var mod = all.modules[m], t = T.table(m);
      t.doc = mod.desc || ''; t.lib = true; t.mw = 'module';
      Object.keys(mod.functions || {}).forEach(function(fn){
        var f = mod.functions[fn];
        if (f.internal) return;
        t.fields[fn] = field(fn, funcType(m, fn, f), funcDoc(f));
      });
      add(m, t, t.doc, 'lib');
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
    return out;
  }
  //#endregion

  S.mwApi = { build: build };
})(window.Studio = window.Studio || {});
