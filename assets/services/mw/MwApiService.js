/**
 * <summary>
 * [MW API] Dựng kiểu cho IntelliSense từ các fragment đã giải mã (một ngôn ngữ):
 * - modules/<Tên>: bảng toàn cục Tên với các hàm gọi bằng ":" (Actor:getPosition(objid)), tham số, giá trị trả về, tài liệu.
 * - enums: bảng hằng số NHÓM.TÊN (giá trị + mô tả); nhóm _scalar là các hằng toàn cục đơn lẻ.
 * - core: hàm toàn cục riêng của Mini World ngoài thư viện chuẩn Lua (JSON, LoadLuaScript, printtag, warn).
 * - internal: Trigger (lớp của khối lệnh trực quan: Trigger:wait, Trigger.Actor:getPosition...) và threadpool (wait, work).
 *   Module Trigger.* có tài liệu đầy đủ như module gốc ({desc, extends, functions}); dạng gọn cũ "(chữ ký) | mô tả" vẫn đọc được.
 * Hàm đánh dấu internal (công dụng chưa rõ) VẪN được thêm (để không bị báo "không có trường này" khi dùng),
 * nhưng xếp cuối danh sách gợi ý và ghi rõ là nội bộ.
 * Không tự nạp gì: MwEventService.js nạp mảnh rồi gọi S.mwApi.build(mảnh) và trả kết quả qua provider "mw-events".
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

  /** <summary>Ghi chú cho tham số "ignore" (có trong engine, tài liệu chính thức không có, bỏ qua được).</summary> */
  var IGNORE_NOTE = ['*Not in the official docs: exists in the engine and can be left out.*', '*Không có trong tài liệu chính thức: engine có nhận nhưng bỏ qua được.*'];

  /** <summary>Ghi chú cho hàm nội bộ / chưa rõ công dụng (theo ngôn ngữ tài liệu khi đọc).</summary> */
  var INTERNAL_NOTE = ['*Internal or undocumented: it exists in the game, but what it does may be unclear or change.*', '*Hàm nội bộ hoặc chưa có tài liệu: có trong game nhưng công dụng có thể chưa rõ hoặc thay đổi.*'];

  /**
   * <summary>Hàm từ chữ ký gọn của lớp nội bộ: "(objid, dir:table, speed, decay=0) | mô tả".
   * Tham số có "=giá trị" là tùy chọn; phần hỏng (vd "info={") bị bỏ qua.</summary>
   */
  function looseFunc(owner, name, s, named){
    var i = s.indexOf(' | '), sig = (i < 0 ? s : s.slice(0, i)).trim(), doc = i < 0 ? '' : s.slice(i + 3).trim();
    var fn = T.func({ name: owner + ':' + name, doc: doc, method: true, params: [], rets: [] });
    var inner = sig.replace(/^\(/, '').replace(/\)\s*$/, '');
    T.splitTop(inner, ',').forEach(function(a){
      a = a.trim();
      if (!a) return;
      if (a === '...') { fn.vararg = true; fn.varType = 'any'; return; }
      // kiểu có thể là hàm gọi lại: func:function(reqdisable:boolean, data:TriggerData)
      var m = /^([A-Za-z_]\w*)\s*(?::\s*(function\s*\(.*\)|[\w|]+))?\s*(?:=\s*(.*))?$/.exec(a);
      if (!m) return;
      fn.params.push({ name: m[1], type: T.parseType(m[2], named), label: m[2] || '', opt: m[3] != null, desc: m[3] != null ? '(default: ' + m[3] + ')' : '' });
    });
    fn.retLabel = '';
    fn.rets = []; // chưa biết trả gì
    fn.retCount = null;
    return { type: fn, doc: doc };
  }

  /**
   * <summary>Kiểu hàm từ mô tả trong dữ liệu: { desc, params: [{name, type, desc, enum, default, optional}], returns }.
   * named: hàm tra kiểu đặt tên trong chữ ký (data:TriggerData, func:function(..., data:TriggerData)), chỉ lớp Trigger dùng.</summary>
   */
  function funcType(owner, name, f, named){
    var fn = T.func({ name: owner + ':' + name, doc: funcDoc(f), method: true, params: [], rets: [] });
    (f.params || []).forEach(function(p){
      if (p.name === '...') { fn.vararg = true; fn.varType = p.type || 'any'; return; }
      var label = (p.type || '') + (p.enum ? (p.type ? ' ' : '') + '(' + p.enum + ')' : '');
      // objid: ghi đậm loại đối tượng hàm này thật sự nhận, thay câu chung chung
      var w = who(owner, name, p.name), d = p.desc || '';
      if (w) d = '**' + whoText(w, docLang()) + '**' + (genericObj(d) ? '' : ' — ' + d);
      // ignore: có trong mã nguồn engine, không có trong tài liệu chính thức → không bắt buộc, ẩn trong gợi ý chữ ký / snippet
      if (p.ignore) d = (d ? d + ' — ' : '') + IGNORE_NOTE[docLang() === 'vi' ? 1 : 0];
      fn.params.push({
        name: p.name, type: T.parseType(p.type, named), label: label, opt: !!(p.optional || p.ignore || p['default'] != null), hidden: !!p.ignore,
        desc: d + (p['default'] != null ? ' (default: ' + p['default'] + ')' : '')
      });
    });
    if (Array.isArray(f.returns)) {
      fn.rets = f.returns.map(function(r){ return T.parseType(r.type, named); });
      fn.retLabel = f.returns.map(function(r){ return r.name + (r.type ? ': ' + r.type : ''); }).join(', ') + (f.returnsIncomplete ? ', ...' : '');
      fn.retCount = f.returnsIncomplete ? null : f.returns.length; // số giá trị trả về (null = chưa biết hết)
    } else fn.retCount = null;
    return fn;
  }
  //#endregion

  //#region [Who] objid ở mỗi hàm thực sự nhận đối tượng gì
  /**
   * <summary>Mô tả objid trong dữ liệu là câu chung ("ID đối tượng trong thế giới (người chơi, sinh vật, vật rơi, đạn)…") làm người dùng
   * tưởng hàm nào cũng nhận mọi loại. Bảng dưới ghi rõ từng chỗ: Player chỉ nhận người chơi, Actor nhận người chơi và sinh vật,
   * Creature chỉ nhận sinh vật... Khóa: "Module" hoặc "Module:hàm" (hàm ghi đè module).</summary>
   */
  var WHO = {
    Player: 'player', Backpack: 'player', Customui: 'player', DisPlayBoard: 'player', Valuegroup: 'player', VarLib2: 'player', CloudSever: 'player', Team: 'player', PlayerGroup: 'player',
    Actor: 'actor', Buff: 'actor', Graphics: 'actor', ListenParam: 'actor',
    Creature: 'creature', CreatureGroup: 'creature', 'Customui:getMonsterObjIcon': 'creature', 'World:despawnCreature': 'creature', 'World:despawnActor': 'creature',
    Item: 'drop', 'World:despawnItemByObjid': 'drop',
    Area: 'any'
  };
  var WHO_TEXT = {
    player: ['Player only (uin)', 'Chỉ người chơi (uin)'],
    actor: ['Player or creature', 'Người chơi hoặc sinh vật'],
    creature: ['Creature only (objid of one creature)', 'Chỉ sinh vật (objid của một con)'],
    drop: ['Dropped item only (objid of the item on the ground)', 'Chỉ vật phẩm rơi (objid của vật trên mặt đất)'],
    missile: ['Projectile only (objid of the projectile)', 'Chỉ vật bay/đạn (objid của vật bay)'],
    any: ['Any object: player, creature, dropped item or projectile', 'Mọi đối tượng: người chơi, sinh vật, vật rơi hoặc đạn']
  };
  /** <summary>Tham số chứa ID một đối tượng cụ thể (không phải ID loại như actorid/itemid).</summary> */
  var OBJ_PARAM = /^(objid|objid[AB]|self_objid|target_objid|cobjid|playerid|uin)$/;
  /**
   * <summary>Loại đối tượng mà tham số p của Module:hàm nhận: 'player' | 'actor' | 'creature' | 'drop' | 'any' | null.</summary>
   */
  function who(mod, fn, pname){
    if (!OBJ_PARAM.test(pname || '')) return null;
    if (pname === 'playerid' || pname === 'uin') return 'player';
    if (pname === 'cobjid') return 'creature';
    return WHO[mod + ':' + fn] || WHO[mod] || null;
  }
  /** <summary>Câu mô tả ngắn của loại, theo ngôn ngữ tài liệu (lang = 'vi' | 'en').</summary> */
  function whoText(k, lang){ var t = WHO_TEXT[k]; return t ? t[lang === 'vi' ? 1 : 0] : ''; }
  /** <summary>Câu mô tả chung của objid trong dữ liệu (cả hai ngôn ngữ).</summary> */
  function genericObj(d){ return /^(ID of an object in the world|ID đối tượng trong thế giới)/.test(d || ''); }
  function docLang(){ return S.settings && S.settings.get('docsLang') === 'vi' ? 'vi' : 'en'; }
  //#endregion

  //#region [Build]
  /**
   * <summary>Dựng danh sách toàn cục từ các mảnh (đã gộp theo khóa gốc).</summary>
   * <param name="frags">{ id: mảnh } — mảnh giữ khóa gốc cấp trên cùng (modules, enums, lua...).</param>
   * <param name="skip">Tên toàn cục đã có nơi khác (vd ScriptSupportEvent từ mảnh sự kiện).</param>
   * <returns>[{ name, type, doc, kind, source }]</returns>
   */
  function build(frags, skip, types){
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
    // Kiểu đặt tên dùng trong chữ ký (data:TriggerData, curparams: CurEventParam): từ types của mảnh internal + kiểu do nơi gọi đưa vào
    var named = Object.assign(Object.create(null), types || {});
    function resolve(x){ return named[x] || { k: 'any', label: x }; }
    Object.keys((tr && tr.types) || {}).forEach(function(n){
      var d = tr.types[n], t = named[n] = T.table(n);
      t.doc = d.desc || '';
      Object.keys(d.fields || {}).forEach(function(k){
        var s = String(d.fields[k]), i = s.indexOf(' | '), ty = i < 0 ? s : s.slice(0, i), doc = i < 0 ? '' : s.slice(i + 3);
        t.fields[k] = { name: k, type: T.parseType(ty, resolve), doc: doc, kind: 'value' };
      });
    });
    if (tr && tr.modules) {
      var root = T.table('Trigger'); root.doc = tr.desc || ''; root.lib = true; root.mw = 'module';
      var subs = {};
      Object.keys(tr.modules).forEach(function(m){
        var tt = root, mod = tr.modules[m], sub = null;
        if (m !== 'Trigger') {
          sub = m.slice(m.indexOf('.') + 1);
          tt = subs[m] = T.table(m); tt.lib = true; tt.mw = 'module';
          root.fields[sub] = { name: sub, type: tt, doc: m, kind: 'value' };
        }
        if (mod && typeof mod.functions === 'object') {
          // Dạng đầy đủ { desc, extends?, functions: { hàm: { desc, params, returns, internal } } } giống module API gốc
          if (sub) { tt.doc = mod.desc || m; root.fields[sub].doc = tt.doc; }
          Object.keys(mod.functions).forEach(function(fn){
            var f = mod.functions[fn], fl = field(fn, funcType(m, fn, f, resolve), funcDoc(f));
            if (f.internal) { fl.internal = true; fl.doc = [fl.doc ? fl.doc + '\n\n' + INTERNAL_NOTE[0] : INTERNAL_NOTE[0], fl.doc ? fl.doc + '\n\n' + INTERNAL_NOTE[1] : INTERNAL_NOTE[1]]; }
            tt.fields[fn] = fl;
          });
        } else {
          // Dạng gọn cũ: hàm → "(chữ ký) | mô tả"
          if (sub) tt.doc = m;
          Object.keys(mod || {}).forEach(function(fn){
            var r = looseFunc(m, fn, String(mod[fn]), resolve);
            tt.fields[fn] = field(fn, r.type, r.doc);
          });
        }
      });
      // Kế thừa: Trigger.Player / Trigger.Creature dùng được mọi hàm của Trigger.Actor (hàm riêng đứng trước)
      Object.keys(tr.modules).forEach(function(m){
        var ext = tr.modules[m] && tr.modules[m]['extends'];
        if (ext && subs[m] && subs[ext]) subs[m].mixins.push(subs[ext]);
      });
      // Trigger.PlayerGroup / Trigger.CreatureGroup: bảng ủy quyền (makeObjGroupEx). Hàm của <X>GroupIns gọi thẳng;
      // hàm của Trigger.<X> gọi dạng (groupid, ...) và chạy cho từng thành viên, không trả gì.
      [['PlayerGroup', 'Player', 'pgroupid', ['Player group ID (every player in it)', 'ID nhóm người chơi (chạy cho từng người)']],
       ['CreatureGroup', 'Creature', 'cgroupid', ['Creature group ID (every creature in it)', 'ID nhóm sinh vật (chạy cho từng con)']]].forEach(function(g){
        var ins = subs['Trigger.' + g[0] + 'Ins'], one = subs['Trigger.' + g[1]];
        if (!ins || !one || root.fields[g[0]]) return;
        var px = T.table('Trigger.' + g[0]); px.lib = true; px.mw = 'module'; px.mixins.push(ins);
        var note = ['Runs Trigger.' + g[1] + ':%s for every member of the group, returns nothing.', 'Chạy Trigger.' + g[1] + ':%s cho từng thành viên trong nhóm, không trả gì.'];
        px.doc = ins.doc;
        [one].concat(one.mixins).forEach(function(src){
          Object.keys(src.fields).forEach(function(fn){
            var f0 = src.fields[fn];
            if (px.fields[fn] || ins.fields[fn] || !f0.type || f0.type.k !== 'function') return;
            var t0 = f0.type, ps = (t0.params || []).slice(1);
            var lang = docLang() === 'vi' ? 1 : 0, gp = { name: g[2], type: T.NUM, label: 'number', opt: false, desc: g[3][lang] };
            var fnT = T.func({ name: 'Trigger.' + g[0] + ':' + fn, doc: '', method: true, params: [gp].concat(ps), rets: [] });
            fnT.vararg = t0.vararg; fnT.varType = t0.varType; fnT.retLabel = ''; fnT.retCount = 0;
            // bỏ phần "giá trị trả về" của hàm gốc: qua nhóm thì không trả gì
            var d = note[lang].replace('%s', fn) + '\n\n' + T.text(f0.doc).split('\n\n').filter(function(x){ return x.indexOf('- `') !== 0; }).join('\n\n');
            px.fields[fn] = field(fn, fnT, d);
          });
        });
        root.fields[g[0]] = { name: g[0], type: px, doc: px.doc, kind: 'value' };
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

  S.mwApi = { build: build, who: who, whoText: whoText, genericObj: genericObj };
})(window.Studio = window.Studio || {});
