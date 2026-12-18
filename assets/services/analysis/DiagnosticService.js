/**
 * <summary>
 * [Diagnostics] Lỗi và cảnh báo cho code Lua, luôn trong đúng phạm vi Mini World (Creative Tools / từng UI, bỏ script đang tắt):
 * - Lỗi cú pháp (thiếu end, chuỗi chưa đóng, code sau return/break của Lua 5.1, break ngoài vòng lặp...).
 * - Biến cục bộ, hàm cục bộ, tham số / biến vòng lặp không dùng; biến cục bộ che biến khác (shadowing).
 * - Tên toàn cục chưa khai báo trong phạm vi (tên API Mini World luôn được biết; thêm tên bỏ qua trong cài đặt).
 * - Code không bao giờ chạy (sau return, break, error(), vòng lặp vô tận); khóa trùng trong { }.
 * - Khai báo dư biến nhận giá trị trả về (local code, name, x = Player:getNickname(id) trong khi hàm chỉ trả 2 giá trị).
 * - Sai số lượng tham số khi gọi hàm đã biết; gọi giá trị không phải hàm; trường không có trong thư viện Lua (math.flor, s:lenght()),
 *   trong bảng tự tạo chắc chắn đã biết hết trường (Store.nam) và trong tham số hàm xử lý sự kiện (e.notAField).
 * - Phép toán chắc chắn lỗi khi chạy: "abc" + 1, true .. "x", 1 < "2", #5.
 * Mỗi luật chỉnh được mức độ (Off / Hint / Info / Warning / Error) trong Editor settings › Problems.
 * Tắt tại chỗ bằng chú thích (giống Lua Language Server): ---@diagnostic disable-next-line: unused-local
 *   (disable-line, disable / enable cho phần còn lại của tệp; không ghi luật = mọi luật).
 * Kết quả: marker của Monaco (gạch dưới, thanh dưới editor, F8) + danh sách cả dự án cho panel Problems (ProblemsView.js).
 * Thông điệp theo ngôn ngữ tài liệu (English / Tiếng Việt) trong Editor settings › Code suggestions.
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';
  var P = S.luaParse, IS = S.intellisense, t = S.i18n.t;
  var OWNER = 'everlyn', SOURCE = 'Everlyn Studio';

  //#region [Rules]
  /** <summary>Các luật: id (dùng trong chú thích ---@diagnostic), mức mặc định, tên + mô tả (chuỗi gốc tiếng Anh, dịch lúc vẽ bằng t()).</summary> */
  var RULES = [
    { id: 'syntax', group: 'syntax', def: 'error', name: 'Syntax errors', note: 'Missing end, unfinished strings, code after return or break' },
    { id: 'undefined-global', group: 'names', def: 'warning', name: 'Undefined globals', note: 'Names not declared anywhere in this scope (Mini World API names are always known)' },
    { id: 'unused-local', group: 'unused', def: 'hint', name: 'Unused local variables', note: 'Locals that are never read' },
    { id: 'unused-function', group: 'unused', def: 'hint', name: 'Unused local functions', note: 'Local functions that are never called' },
    { id: 'unused-param', group: 'unused', def: 'hint', name: 'Unused parameters and loop variables', note: 'Only the last ones in the list (earlier ones keep their place); self is never reported' },
    { id: 'shadowing', group: 'names', def: 'hint', name: 'Shadowed locals', note: 'A local with the same name as another local that it hides' },
    { id: 'unreachable', group: 'flow', def: 'warning', name: 'Unreachable code', note: 'Code after return, break, error() or an endless loop' },
    { id: 'arg-count', group: 'calls', def: 'warning', name: 'Wrong number of arguments', note: 'Calls to known functions with too many or too few arguments' },
    { id: 'undefined-field', group: 'names', def: 'warning', name: 'Unknown fields', note: 'Like math.flor, s:lenght(), Store.nam on a table whose fields are all known, or e.notAField in an event handler' },
    { id: 'arg-type', group: 'calls', def: 'warning', name: 'Wrong argument type', note: 'A value of the wrong type passed to a Mini World API or a function with ---@param, like Player:getPosition("abc")' },
    { id: 'type-mismatch', group: 'calls', def: 'warning', name: 'Wrong value types', note: 'Operations that always fail at runtime, like "abc" + 1, true .. "x" or 1 < "2"' },
    { id: 'extra-return-vars', group: 'calls', def: 'warning', name: 'More variables than return values', note: 'Like local code, name, x = Player:getNickname(id) when the function returns only 2 values' },
    { id: 'not-callable', group: 'calls', def: 'warning', name: 'Calling a non-function', note: 'Calling a number, string or boolean' },
    { id: 'unset-event-field', group: 'names', def: 'warning', name: 'Event fields the event never sets', note: 'Like CurEventParam.TriggerByCreature in a UI.Button.Click handler: always nil there' },
    { id: 'unknown-event', group: 'names', def: 'warning', name: 'Unknown event names', note: 'Like registerEvent("Player.Dye", ...): a name that is not a Mini World event never fires' },
    { id: 'duplicate-key', group: 'flow', def: 'warning', name: 'Duplicate table keys', note: 'The same key twice in one { } (only the last value is kept)' }
  ];
  var RULE = {}; RULES.forEach(function(r){ RULE[r.id] = r; });
  // Nhóm luật trong Editor settings › Problems (thứ tự hiển thị)
  var GROUPS = [
    { id: 'syntax', name: 'Errors', icon: 'fa-solid fa-circle-xmark' },
    { id: 'unused', name: 'Unused code', icon: 'fa-regular fa-eye-slash' },
    { id: 'names', name: 'Names and scope', icon: 'fa-solid fa-at' },
    { id: 'calls', name: 'Function calls', icon: 'fa-solid fa-code' },
    { id: 'flow', name: 'Code flow and tables', icon: 'fa-solid fa-diagram-project' }
  ];
  var SEVS = ['off', 'hint', 'info', 'warning', 'error'];
  var SEV_NAME = { off: 'Off', hint: 'Hint', info: 'Info', warning: 'Warning', error: 'Error' };

  /** <summary>Mức đang dùng của một luật.</summary> */
  function sevOf(id){ var c = S.prefs.get('diagRules', {}) || {}; return SEVS.indexOf(c[id]) >= 0 ? c[id] : RULE[id].def; }

  /**
   * <summary>
   * Tên toàn cục bỏ qua nằm trong tệp .everlynignore ở gốc dự án (giống .gitignore: mỗi dòng một tên, # là ghi chú,
   * cũng nhận nhiều tên cách nhau bằng dấu phẩy). Tệp đang mở trong editor thì đọc nội dung đang sửa (chưa lưu cũng tính).
   * Danh sách cũ lưu trong trình duyệt (pref diagIgnore, áp cho mọi dự án) vẫn được tính.
   * </summary>
   */
  var IGNORE_FILE = '.everlynignore';
  function ignoreText(){
    var ws = S.scopes.workspace();
    if (!ws || ws.single) return null;
    var open = S.editors && S.editors.textOf(IGNORE_FILE);
    return open != null ? open : (IGNORE_FILE in ws.files ? ws.files[IGNORE_FILE] : null);
  }
  function namesIn(text){
    var out = [];
    String(text || '').split(/\r?\n/).forEach(function(l){ l.replace(/#.*$/, '').split(/[\s,;]+/).forEach(function(n){ if (n && out.indexOf(n) < 0) out.push(n); }); });
    return out;
  }
  function ignored(){
    var o = Object.create(null);
    String(S.prefs.get('diagIgnore', '') || '').split(/[\s,;]+/).forEach(function(n){ if (n) o[n] = 1; });
    namesIn(ignoreText()).forEach(function(n){ o[n] = 1; });
    return o;
  }

  // Tên toàn cục của Mini World (module API, enum, hàm riêng của sandbox): luôn coi là đã khai báo,
  // để code dùng API không bị báo "chưa khai báo" khi gợi ý API Mini World chưa được thêm.
  var MW = Object.create(null);
  ('Actor Area Backpack Block Buff Chat CloudSever Creature CreatureGroup Customui Debug DisPlayBoard Dynamic Game GameEventQue GameRule ' +
   'Graphics Item ListenParam MapMark MiniCode MiniTimer ObjectLib Player PlayerGroup Spawnport Task Team UI Valuegroup VarLib2 World ' +
   'WorldContainer ScriptSupportEvent WorldType TerrainType CameraEditState GAMEMAKER_RULE MAPMARK_TYPE EQUIP_SLOT_TYPE MODATTRIB_TYPE ' +
   'TEAM_RESULTS GSOUND_TYPE ACTORBODY_EFFECT GameActorType OBJ_TYPE GameActorTypeToObjType BACKPACK_TYPE FACE_DIRECTION CREATUREATTR ' +
   'CREATUREMOTION PLAYERATTR PLAYERMOTION TEAMATTR HURTTYPE BLOCKID BLOCKATTR BLOCKSTATUS WEATHERSTATUS WEATHERGROUP VIEWPORTTYPE ' +
   'RESLIBTYPE KEYSTYPE VARTYPE WOKESTAGE GRAPHICS FURNACEID STORAGEID SORT MOVETYPE QQMUSICOP VIEDOPLAYMODE EVENTDATE AreaSimilarity ' +
   'ITEMATTR DROPMODE ANIMMODE LinearTransformation SKYBOXMAP SKYBOXCOLOR SKYBOXATTR SKYBOXPARTICLE SKYBOXFILTER SKYBOXFILTERSWITCH ' +
   'SKYBOXSWITCH CameraModel CameraRotate ABSOLUTECAMPTYPE RELATIVECAMPTYPE BTREE_RANGE_TYPE PlayerRelations BLOCKATTR_ENABLE ' +
   'CREATUREATTR_ENABLE ErrorCode PLAYERATTR_ITEM JSON LoadLuaScript printtag warn CurEventParam Trigger threadpool').split(' ').forEach(function(n){ MW[n] = 1; });

  // Hàm Lua bị chặn trong sandbox của Mini World
  var BLOCKED = Object.assign(Object.create(null), { require: 1, dofile: 1, loadfile: 1, loadstring: 2, load: 2, module: 1, io: 1, package: 1, setfenv: 1, getfenv: 1, collectgarbage: 1, newproxy: 1 });
  //#endregion

  //#region [Messages] Thông điệp [en, vi] theo ngôn ngữ giao diện; {0}, {1}... được thay bằng tham số
  var M = {
    expected: ["'{0}' expected", "Thiếu '{0}'"],
    closeEnd: ["Missing '{0}' to close this '{1}'", "Thiếu '{0}' để đóng '{1}' này"],
    expectedClose: ["'{0}' expected (to close '{1}')", "Thiếu '{0}' (để đóng '{1}')"],
    nameExpected: ['A name is expected here', 'Cần một tên ở đây'],
    unexpected: ["Unexpected '{0}'", "'{0}' không đúng chỗ"],
    unexpectedEof: ['Unexpected end of file', 'Tệp kết thúc giữa chừng'],
    nearSyntax: ["Syntax error near {0}: a value cannot stand alone here (missing a call or an assignment?)", "Lỗi cú pháp gần {0}: giá trị không thể đứng một mình (thiếu lời gọi hàm hoặc phép gán?)"],
    unfinishedString: ['Unfinished string: the closing quote is missing', 'Chuỗi chưa đóng: thiếu dấu nháy đóng'],
    unfinishedLong: ['Unfinished long {0}: the closing ]] is missing', '{0} dài chưa đóng: thiếu ]]'],
    lastStatement: ["Code after '{0}' is not allowed: '{0}' must be the last statement of its block (Lua 5.1)", "Không được viết code sau '{0}': '{0}' phải là lệnh cuối của khối (Lua 5.1)"],
    breakOutside: ["'break' is not inside a loop", "'break' nằm ngoài vòng lặp"],
    unusedLocal: ["Unused local '{0}'", "Biến cục bộ '{0}' không được dùng"],
    assignedNotRead: ["'{0}' is assigned but its value is never read", "'{0}' được gán nhưng giá trị không bao giờ được đọc"],
    unusedFunction: ["Local function '{0}' is never called", "Hàm cục bộ '{0}' không được gọi ở đâu"],
    unusedParam: ["Unused parameter '{0}'", "Tham số '{0}' không được dùng"],
    unusedLoop: ["Unused loop variable '{0}'", "Biến vòng lặp '{0}' không được dùng"],
    shadowOuter: ["'{0}' hides the local '{0}' declared on line {1}", "'{0}' che biến cục bộ '{0}' khai báo ở dòng {1}"],
    redefined: ["'{0}' is declared again; the '{0}' from line {1} can no longer be used after this", "'{0}' được khai báo lại; '{0}' ở dòng {1} không dùng được nữa từ đây"],
    undefinedGlobal: ["Undefined global '{0}'", "Biến toàn cục '{0}' chưa được khai báo"],
    otherScope: ["{0}. It is defined in {1}, which this code cannot see", "{0}. Nó được khai báo ở {1}, nơi code này không thấy được"],
    disabledOnly: ["{0}. It is only defined in a disabled script ({1})", "{0}. Nó chỉ được khai báo trong script đang tắt ({1})"],
    blocked: ["'{0}' is not available in Mini World's Lua sandbox", "'{0}' không dùng được trong sandbox Lua của Mini World"],
    blockedLoad: ["'{0}' is not available in Mini World's Lua sandbox; use LoadLuaScript instead", "'{0}' không dùng được trong sandbox Lua của Mini World; hãy dùng LoadLuaScript"],
    unreachable: ['Unreachable code: it comes after return, break, error() or an endless loop', 'Code không bao giờ chạy: nằm sau return, break, error() hoặc vòng lặp vô tận'],
    tooMany: ["Too many arguments: '{0}' takes at most {1}, got {2}", "Thừa tham số: '{0}' nhận tối đa {1}, đang truyền {2}"],
    noArgs: ["Too many arguments: '{0}' takes none, got {1}", "Thừa tham số: '{0}' không nhận tham số nào, đang truyền {1}"],
    tooFew: ["Missing argument '{3}': '{0}' needs at least {1}, got {2}", "Thiếu tham số '{3}': '{0}' cần ít nhất {1}, đang truyền {2}"],
    extraRet: ["'{0}' gets no value: '{1}' returns only {2}{3}, so '{0}' is always nil", "'{0}' không nhận được giá trị nào: '{1}' chỉ trả về {2}{3}, nên '{0}' luôn là nil"],
    extraRetNone: ["'{0}' gets no value: '{1}' returns nothing, so '{0}' is always nil", "'{0}' không nhận được giá trị nào: '{1}' không trả về gì, nên '{0}' luôn là nil"],
    notCallable: ["This is a {0}, not a function: calling it fails at runtime", "Đây là {0}, không phải hàm: gọi sẽ lỗi khi chạy"],
    noField: ["'{1}' has no field '{0}'", "'{1}' không có trường '{0}'"],
    noTableField: ["'{1}' has no field '{0}', so this is always nil{2}", "'{1}' không có trường '{0}', nên giá trị này luôn là nil{2}"],
    noEventField: ["The event '{1}' has no parameter '{0}', so this is always nil{2}", "Sự kiện '{1}' không có tham số '{0}', nên giá trị này luôn là nil{2}"],
    badArith: ["Cannot do math with {0}: this fails at runtime", "Không thể tính toán với {0}: sẽ lỗi khi chạy"],
    argType: ["'{1}' expects {2} for '{0}', got {3}", "'{1}' cần {2} cho tham số '{0}', đang truyền {3}"],
    badConcat: ["Cannot join {0} with '..': this fails at runtime (use tostring)", "Không thể nối {0} bằng '..': sẽ lỗi khi chạy (dùng tostring)"],
    badCompare: ["Cannot compare {0} with {1} using '{2}': this fails at runtime", "Không thể so sánh {0} với {1} bằng '{2}': sẽ lỗi khi chạy"],
    badLen: ["Cannot take the length (#) of {0}: this fails at runtime", "Không thể lấy độ dài (#) của {0}: sẽ lỗi khi chạy"],
    unsetField: ["'{1}' never sets CurEventParam.{0}, so this is always nil here", "Sự kiện '{1}' không điền CurEventParam.{0}, nên ở đây nó luôn là nil"],
    unknownEvent: ["'{0}' is not a Mini World event, so this handler never runs{1}", "'{0}' không phải sự kiện của Mini World, nên hàm xử lý này không bao giờ chạy{1}"],
    didYouMean: ["Did you mean '{0}'?", "Có phải ý bạn là '{0}'?"],
    dupKey: ["Key '{0}' is already set on line {1} of this table; only the last value is kept", "Khóa '{0}' đã có ở dòng {1} của bảng này; chỉ giá trị cuối được giữ"]
  };
  var TYPE_VI = { number: 'một số', string: 'một chuỗi', boolean: 'một giá trị boolean' };
  var TYPE_EN = { number: 'number', string: 'string', boolean: 'boolean' };

  function vi(){ return S.i18n.lang() === 'vi'; }
  /** <summary>Tên gần nhất trong danh sách (khoảng cách Levenshtein ≤ 1/3 độ dài, không phân biệt hoa thường), null nếu không có.</summary> */
  function closest(w, list){
    var best = null, bd = Math.max(2, Math.floor(w.length / 3)) + 1, lw = w.toLowerCase();
    list.forEach(function(x){
      var lx = x.toLowerCase();
      if (Math.abs(lx.length - lw.length) >= bd) return;
      var prev = [], cur, i, j;
      for (j = 0; j <= lx.length; j++) prev[j] = j;
      for (i = 1; i <= lw.length; i++) {
        cur = [i];
        for (j = 1; j <= lx.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (lw[i - 1] === lx[j - 1] ? 0 : 1));
        prev = cur;
      }
      if (prev[lx.length] < bd) { bd = prev[lx.length]; best = x; }
    });
    return best;
  }

  /** <summary>Thông điệp theo ngôn ngữ đang chọn, thay {0}, {1}...</summary> */
  function msg(k){
    var a = arguments, s = M[k][vi() ? 1 : 0];
    return s.replace(/\{(\d)\}/g, function(_, i){ return a[+i + 1]; });
  }

  /** <summary>Dịch lỗi cú pháp của parser (tiếng Anh ngắn) sang thông điệp đầy đủ.</summary> */
  function syntaxMsg(e){
    var m = e.msg, x;
    if (e.open) return msg('closeEnd', 'end', e.open);
    if (e.last) return msg('lastStatement', e.last);
    if ((x = /^'(.+)' expected to close '(\w+)'$/.exec(m))) return msg('expectedClose', x[1], x[2]);
    if ((x = /^'(.+)' expected$/.exec(m))) return msg('expected', x[1]);
    if (m === 'name expected') return msg('nameExpected');
    if (m === 'unexpected end of file') return msg('unexpectedEof');
    if ((x = /^unexpected '(.*)'$/.exec(m))) return msg('unexpected', x[1]);
    if ((x = /^syntax error near (.+)$/.exec(m))) return msg('nearSyntax', x[1]);
    if (m === 'unfinished string') return msg('unfinishedString');
    if ((x = /^unfinished long (\w+)$/.exec(m))) return msg('unfinishedLong', vi() ? (x[1] === 'string' ? 'Chuỗi' : 'Chú thích') : x[1]);
    if (m === "'break' outside a loop") return msg('breakOutside');
    return m;
  }
  //#endregion

  //#region [Helpers]
  /** <summary>Vị trí đầu các dòng của văn bản (nhớ trên kết quả phân tích).</summary> */
  function lines(an){
    if (an._lines) return an._lines;
    var src = an.src, l = [0];
    for (var i = src.indexOf('\n'); i >= 0; i = src.indexOf('\n', i + 1)) l.push(i + 1);
    return (an._lines = l);
  }
  /** <summary>Offset → { line, col } (đếm từ 1).</summary> */
  function pos(an, at){
    var l = lines(an), lo = 0, hi = l.length - 1;
    while (lo < hi) { var mid = (lo + hi + 1) >> 1; if (l[mid] <= at) lo = mid; else hi = mid - 1; }
    return { line: lo + 1, col: at - l[lo] + 1 };
  }
  function lineOf(an, at){ return pos(an, at).line; }
  function set(list){ var o = Object.create(null); (list || []).forEach(function(x){ o[x] = 1; }); return o; }

  /** <summary>Mọi tệp .lua của dự án.</summary> */
  function luaFiles(ws){ return Object.keys(ws.files).filter(function(p){ return /\.lua$/i.test(p); }).sort(); }

  // Bảng tên toàn cục của mọi tệp trong dự án (để nói "được khai báo ở UI khác / script đang tắt")
  var gIndex = null;
  function projectGlobals(){
    var ws = S.scopes.workspace();
    if (!ws) return {};
    var files = luaFiles(ws), ans = files.map(function(p){ return IS.analysis(p); });
    if (gIndex && gIndex.ans.length === ans.length && gIndex.ans.every(function(a, i){ return a === ans[i] && gIndex.files[i] === files[i]; })) return gIndex.map;
    var map = Object.create(null);
    files.forEach(function(p, i){ Object.keys(ans[i].globals).forEach(function(n){ (map[n] = map[n] || []).push(p); }); });
    gIndex = { files: files, ans: ans, map: map };
    return map;
  }
  //#endregion

  //#region [Check] Chẩn đoán một tệp
  var cache = {}; // path → { an, env, key, list }

  /**
   * <summary>Lỗi và cảnh báo của một tệp (đã áp mức độ của từng luật và chú thích tắt luật).</summary>
   * <returns>[{ path, rule, sev, msg, s, e, line, col, endLine, endCol, unnecessary }] sắp theo vị trí</returns>
   */
  function check(path){
    var an = IS.analysis(path), env = IS.envFor(path), key = cfgKey();
    var c = cache[path];
    if (c && c.an === an && c.env === env && c.key === key && c.peers === peersKey(path)) return c.list;
    var raw = [];
    function add(rule, s, len, text, unnecessary){
      raw.push({ rule: rule, s: s, e: Math.max(s + (len || 0), s), msg: text, unnecessary: !!unnecessary });
    }
    try { collect(path, an, env, add); } catch (e) { console.warn('[diagnostics]', path, e); }
    var list = finish(path, an, raw);
    cache[path] = { an: an, env: env, key: key, list: list, peers: peersKey(path) };
    return list;
  }
  function peersKey(path){ return S.scopes.peers(path).join('\n'); }
  function cfgKey(){ return (vi() ? 'vi' : 'en') + (S.mwEvents ? S.mwEvents.count() : 0) + JSON.stringify(S.prefs.get('diagRules', {})) + '|' + S.prefs.get('diagIgnore', '') + '|' + (ignoreText() || ''); }

  /** <summary>Chạy mọi luật trên một tệp.</summary> */
  function collect(path, an, env, add){
    var src = an.src, toks = an.tokens;

    //#region Syntax
    an.errors.forEach(function(e){
      var s = Math.min(e.at, src.length), len = e.len;
      if (len == null) { var k = P.tokenIndex(an, s), t = toks[k]; len = t && t.s === s && t.t !== 'eof' ? t.e - t.s : 0; }
      if (s >= src.length) { s = Math.max(0, src.length - 1); len = src.length ? 1 : 0; }
      add('syntax', s, len, syntaxMsg(e));
    });
    //#endregion

    //#region Unused + shadowing
    function reads(s){
      var w = set(s.sets), fn = s.kind === 'localfn' ? s.init : (s.init && s.init.op === 'func' ? s.init : null);
      return s.refs.filter(function(a){ return !w[a] && !(fn && a > fn.at && a < fn.end); }); // gọi đệ quy trong chính thân hàm không tính
    }
    an.syms.forEach(function(s){
      if (s.implicit || s.name === '_') return;
      // Shadowing: cùng tên với biến cục bộ khác đang thấy được ở chỗ khai báo
      var prev = null, same = false, sc = s.scope, i;
      for (i = sc.syms.indexOf(s) - 1; i >= 0 && !prev; i--) if (sc.syms[i].name === s.name && !sc.syms[i].implicit) { prev = sc.syms[i]; same = true; }
      for (sc = s.scope.parent; sc && !prev; sc = sc.parent)
        for (i = sc.syms.length - 1; i >= 0; i--) { var x = sc.syms[i]; if (x.name === s.name && !x.implicit && x.from <= s.at) { prev = x; break; } }
      if (prev && s.name.charAt(0) !== '_') add('shadowing', s.at, s.name.length, msg(same ? 'redefined' : 'shadowOuter', s.name, lineOf(an, prev.at)));

      if (s.name.charAt(0) === '_' || reads(s).length) return;
      if (s.kind === 'param' && s.name === 'self') return; // function(self) của phương thức: tên quy ước, không bỏ được
      if (s.kind === 'param' || s.kind === 'for') {
        // Chỉ báo các tham số / biến vòng lặp ở cuối danh sách: biến đứng trước vẫn cần để giữ vị trí
        var group = s.scope.syms.filter(function(x){ return x.kind === s.kind && (s.kind === 'param' || x.loopAt === s.loopAt); });
        if (group.slice(group.indexOf(s) + 1).some(function(x){ return reads(x).length; })) return;
        add('unused-param', s.at, s.name.length, msg(s.kind === 'param' ? 'unusedParam' : 'unusedLoop', s.name), true);
      } else if (s.multiAt != null && s.scope.syms.some(function(x){ return x.multiAt === s.multiAt && x.at > s.at && reads(x).length; })) {
        return; // local ok, value = f(): ok giữ chỗ để lấy value, không bỏ được
      } else if (s.kind === 'localfn' || (s.init && s.init.op === 'func')) add('unused-function', s.at, s.name.length, msg('unusedFunction', s.name), true);
      else add('unused-local', s.at, s.name.length, msg(s.refs.length ? 'assignedNotRead' : 'unusedLocal', s.name), true);
    });
    //#endregion

    //#region Undefined globals
    var ig = ignored(), pg = null, here = S.scopes.scopeOf(path), ws = S.scopes.workspace();
    an.globalRefs.forEach(function(g){
      var nm = g.name;
      if (env.defs[nm] || env.ext[nm] || MW[nm] || ig[nm]) return;
      if (g.viaG) return; // _G.x khi chưa có ai gán x: hợp lệ trong Lua (trả nil), hay dùng để kiểm tra đã khởi tạo chưa
      if (BLOCKED[nm]) { add('undefined-global', g.at, nm.length, msg(BLOCKED[nm] === 2 ? 'blockedLoad' : 'blocked', nm)); return; }
      var text = msg('undefinedGlobal', nm);
      pg = pg || projectGlobals();
      var where = (pg[nm] || []).filter(function(p){ return p !== path; });
      var other = where.filter(function(p){ return S.scopes.scopeOf(p).id !== here.id && (!ws || ws.enabled(p)); });
      var off = where.filter(function(p){ return S.scopes.scopeOf(p).id === here.id; });
      if (other.length) text = msg('otherScope', text, S.scopes.scopeOf(other[0]).label);
      else if (off.length) text = msg('disabledOnly', text, off[0]);
      add('undefined-global', g.at, nm.length, text);
    });
    //#endregion

    //#region Unreachable
    an.unreachable.forEach(function(u){ if (!u.skip) add('unreachable', u.s, u.e - u.s, msg('unreachable'), true); });
    //#endregion

    //#region Calls: số tham số, gọi giá trị không phải hàm
    an.calls.forEach(function(c){
      var colon = !!c.method, fnT;
      fnT = colon ? env.member(env.ev(c.fn), c.method, true).type : env.ev(c.fn);
      if (!fnT) return;
      var s, len;
      if (colon) { s = c.at; len = c.method.length; }
      else if (c.fn.op === 'name') { s = c.fn.at; len = c.fn.name.length; }
      else if (c.fn.op === 'index' && c.fn.key != null && toks[P.tokenIndex(an, c.fn.at)].v === c.fn.key) { s = c.fn.at; len = c.fn.key.length; }
      else { s = c.s; len = c.e - c.s; }
      if (!colon && TYPE_EN[fnT.k]) { add('not-callable', s, len, msg('notCallable', vi() ? TYPE_VI[fnT.k] : TYPE_EN[fnT.k])); return; }
      if (fnT.k !== 'function') return;
      // Hàm toàn cục khai báo nhiều nơi: không chắc bản nào được gọi
      if (!colon && c.fn.op === 'name' && !c.fn.sym && env.defs[c.fn.name] && env.defs[c.fn.name].length > 1) return;
      var params = fnT.params.slice();
      if (colon && !fnT.method) params = params.slice(1);
      if (!colon && fnT.method) params.unshift({ name: 'self', opt: true });
      var user = !!fnT.node, min = 0, missing = [];
      // Hàm của người dùng: chỉ tham số có ---@param (không có ? / nil) mới bắt buộc; thư viện: tham số không có dấu ?
      function isReq(p){ return user ? !!(p.label && !p.opt && !/(^|\|)nil(\||$)|\?$/.test(p.label)) : !p.opt; }
      params.forEach(function(p){ if (isReq(p)) { min++; missing.push(p.name); } });
      /** <summary>Tham số tùy chọn mà sau nó còn tham số bắt buộc.</summary> */
      function skippable(p, i){ return !isReq(p) && params.slice(i + 1).some(isReq); }
      var max = fnT.vararg ? Infinity : params.length, n = c.args.length, last = c.args[n - 1];
      var multi = !!last && (last.op === 'call' || last.op === 'vararg'), fixed = multi ? n - 1 : n;
      var label = colon ? c.method : (fnT.name && !/[.:]/.test(fnT.name) ? fnT.name : (c.fn.op === 'name' ? c.fn.name : c.fn.key || fnT.name || 'function'));
      if (fixed > max) add('arg-count', s, len, max === 0 ? msg('noArgs', label, n) : msg('tooMany', label, max, n));
      else if (!multi && n < min) add('arg-count', s, len, msg('tooFew', label, min, n, missing[n] || missing[missing.length - 1]));
      // Sai kiểu tham số: chỉ khi biết chắc giá trị (hằng, hoặc biến local gán một lần bằng hằng) và kiểu tham số rõ ràng
      // Tham số tùy chọn đứng trước tham số bắt buộc (table.insert(list, [pos,] value)): khi gọi thiếu, Lua bỏ qua nó
      // nên đối số thứ 2 là value chứ không phải pos. Ghép đối số theo đúng thứ tự đó trước khi kiểm tra kiểu.
      var slots = params, spare = n - min;
      if (!multi && spare >= 0) slots = params.filter(function(p, i){ return !skippable(p, i) || spare-- > 0; });
      else if (multi && params.some(skippable)) slots = []; // đối số cuối là f() / ...: không biết bao nhiêu giá trị
      slots.forEach(function(p, i){
        var a = c.args[i];
        if (!a || (multi && i === n - 1) || (user && !p.label)) return;
        var want = kindsOf(p.type), got = want && known(a);
        if (!got) return;
        if (got.k === 'nil' ? (p.opt || want.indexOf('nil') >= 0 || /(^|\|)nil(\||$)|\?$/.test(p.label || '')) : fits(got, want)) return;
        add('arg-type', opStart(a), opEnd(a) - opStart(a), msg('argType', p.name, label, want.map(function(k){ return what({ k: k }); }).join(vi() ? ' hoặc ' : ' or '), what(got)));
      });
    });
    /** <summary>Các kiểu cơ bản mà tham số nhận (null = không rõ / nhận mọi thứ).</summary> */
    function kindsOf(t){
      if (!t) return null;
      var list = t.k === 'union' ? t.of : [t], out = [];
      for (var i = 0; i < list.length; i++) {
        var k = list[i].k;
        if (!/^(number|string|boolean|table|function|nil)$/.test(k)) return null;
        if (out.indexOf(k) < 0) out.push(k);
      }
      return out.length ? out : null;
    }
    /** <summary>Giá trị hợp với kiểu tham số (Lua tự đổi chuỗi số ↔ số khi gọi API).</summary> */
    function fits(got, want){
      if (want.indexOf(got.k) >= 0) return true;
      if (got.k === 'string' && want.indexOf('number') >= 0 && numberLike(got)) return true;
      return got.k === 'number' && want.indexOf('string') >= 0;
    }
    //#endregion

    //#region Tên sự kiện không có thật: registerEvent("Player.Dye", ...) (chỉ khi đã nạp danh sách sự kiện)
    var evs = S.mwEvents && S.mwEvents.events();
    if (evs) an.calls.forEach(function(c){
      if (c.method !== 'registerEvent') return;
      var a = c.args[0];
      if (!a || a.op !== 'str' || typeof a.v !== 'string' || evs[a.v]) return;
      var near = closest(a.v, Object.keys(evs));
      add('unknown-event', a.at, (a.e || a.at + a.v.length + 2) - a.at, msg('unknownEvent', a.v, near ? '. ' + msg('didYouMean', near) : ''));
    });
    //#endregion

    //#region Khai báo dư biến nhận giá trị trả về: local a, b, c = f() khi f chỉ trả 2 giá trị
    an.multi.forEach(function(m){
      var list = m.list, last = list[list.length - 1];
      if (!last || last.op !== 'call' || m.names.length < list.length) return;
      var colon = !!last.method, fnT = colon ? env.member(env.ev(last.fn), last.method, true).type : env.ev(last.fn);
      if (!fnT || fnT.k !== 'function' || typeof fnT.retCount !== 'number') return;
      // Hàm toàn cục khai báo nhiều nơi: không chắc bản nào được gọi
      if (!colon && last.fn.op === 'name' && !last.fn.sym && env.defs[last.fn.name] && env.defs[last.fn.name].length > 1) return;
      var got = list.length - 1 + fnT.retCount;
      if (m.names.length <= got) return;
      var label = colon ? c0(last.fn) + ':' + last.method : (last.fn.op === 'name' ? last.fn.name : (fnT.name || last.fn.key || 'function'));
      var what = fnT.retCount === 1 ? (vi() ? '1 giá trị' : '1 value') : fnT.retCount + (vi() ? ' giá trị' : ' values');
      var names = (fnT.retLabel || '').replace(/:\s*[^,]+/g, '');
      m.names.slice(got).forEach(function(x){
        if (!x.name) return;
        add('extra-return-vars', x.at, x.name.length, fnT.retCount ? msg('extraRet', x.name, label, what, names ? ' (' + names + ')' : '') : msg('extraRetNone', x.name, label), true);
      });
    });
    /** <summary>Bảng CurEventParam (chính nó hoặc bản bọc của Env), null nếu không phải.</summary> */
    function curOf(t){ return t.mwCur ? t : (t.mixins || []).filter(function(m){ return m.mwCur; })[0] || null; }
    /** <summary>Tên ngắn của bảng gọi hàm (Player trong Player:getNickname).</summary> */
    function c0(n){ return n.op === 'name' ? n.name : n.op === 'index' && n.key != null ? c0(n.obj) + '.' + n.key : '…'; }
    //#endregion

    //#region Unknown fields of Lua libraries and strings
    var strExt = null;
    an.fieldRefs.forEach(function(r){
      if (r.table || r.write || (r.node && r.node.write) || !r.obj) return;
      var t = env.ev(r.obj);
      if (t.k === 'string') {
        if (env.member(t, r.key, true).field) return;
        strExt = strExt || env.globalType('string');
        if (env.member(strExt, r.key, true).field) return; // hàm tự thêm vào string
        add('undefined-field', r.at, r.key.length, msg('noField', r.key, 'string'));
      } else if (t.k === 'table' && (t.lib || t.sealed) && t.name) { // sealed: bảng dữ liệu biết hết trường (EventTargetPos {x, y, z})
        if (!env.member(t, r.key, !!r.method).field) add('undefined-field', r.at, r.key.length, msg('noField', r.key, t.name));
      } else if (t.k === 'table' && curOf(t) && !(r.obj.op === 'name' && r.obj.sym && (r.obj.sym.kind === 'param' || r.obj.sym.assigns.length))) {
        // (bỏ qua tham số / biến bị gán lại: x = x and x.param or CurEventParam → x lúc đọc chưa chắc là CurEventParam)
        // CurEventParam (cả param.CurEventParam, data.curparams): engine chép trước khóa của param.def, nên chỉ báo tên không phải tham số của sự kiện nào
        var ct = curOf(t), cm = env.member(t, r.key, !!r.method);
        // Trường có thật nhưng sự kiện của hàm xử lý này không điền (vd TriggerByCreature trong UI.Button.Click)
        if (ct.strict && cm.field && !cm.field.path && S.mwEvents && S.mwEvents.eventAt) {
          var evn = S.mwEvents.eventAt(an, r.at);
          if (evn && S.mwEvents.fieldSet(evn, r.key) === false) add('unset-event-field', r.at, r.key.length, msg('unsetField', r.key, evn));
        }
        if (ct.strict && !env.member(t, r.key, !!r.method).field && !(ct.evAll && ct.evAll[r.key])) {
          var nearC = r.key.length >= 3 ? closest(r.key, env.members(t).map(function(m){ return m.name; })) : null;
          add('undefined-field', r.at, r.key.length, msg('noField', r.key, 'CurEventParam') + (nearC ? '. ' + msg('didYouMean', nearC) : ''));
        }
      }
    });
    //#endregion

    //#region Trường không có trong bảng tự tạo đã biết hết trường (Store.nam) và trong tham số sự kiện (e.notAField)
    var closed = closedNames(path, an, env), evParams = new Map();
    an.fieldRefs.forEach(function(r){
      if (r.table || r.write || r.fnDecl || (r.node && r.node.write) || !r.obj || r.obj.op !== 'name') return;
      var o = r.obj, near;
      if (o.sym && o.sym.kind === 'param') {
        if (!S.mwEvents || !S.mwEvents.handlerParams) return;
        if (!evParams.has(o.sym)) evParams.set(o.sym, paramInfo(an, o.sym));
        var ep = evParams.get(o.sym);
        // Chỉ báo tên không phải tham số của BẤT KỲ sự kiện nào (tài liệu một sự kiện có thể thiếu)
        if (!ep || ep.params.indexOf(r.key) >= 0 || ep.all[r.key] || ep.written[r.key]) return;
        near = r.key.length >= 3 ? closest(r.key, ep.params) : null;
        add('undefined-field', r.at, r.key.length, msg('noEventField', r.key, ep.event, near ? '. ' + msg('didYouMean', near) : ''));
        return;
      }
      if (!closed(o)) return;
      var t = env.ev(o);
      if (t.k !== 'table' || t.meta || t.lib || env.member(t, r.key, !!r.method).field) return;
      near = r.key.length >= 3 ? closest(r.key, env.members(t).map(function(m){ return m.name; })) : null; // tên quá ngắn: gợi ý dễ sai
      add('undefined-field', r.at, r.key.length, msg('noTableField', r.key, o.name, near ? '. ' + msg('didYouMean', near) : ''));
    });
    /** <summary>Sự kiện của tham số hàm xử lý + các trường mà chính hàm gán vào tham số (e.x = ...).</summary> */
    function paramInfo(an, sym){
      var hp = S.mwEvents.handlerParams(an.src, sym);
      if (!hp || sym.assigns.length) return null;
      hp.written = Object.create(null);
      an.writes.forEach(function(w){ if (w.obj && w.obj.op === 'name' && w.obj.sym === sym) hp.written[w.key] = 1; });
      if (an.dynWrites.some(function(w){ return w.obj && w.obj.op === 'name' && w.obj.sym === sym; })) return null;
      return hp;
    }
    //#endregion

    //#region Phép toán chắc chắn lỗi: "abc" + 1, true .. "x", 1 < "2", #5
    an.ops.forEach(function(n){
      var o = n.o;
      if (n.op === 'un') {
        if (o === 'not') return;
        var a = known(n.e);
        if (!a) return;
        if (o === '-' && !numberLike(a)) add('type-mismatch', n.at, opEnd(n.e) - n.at, msg('badArith', what(a)));
        else if (o === '#' && a.k !== 'string' && a.k !== 'table') add('type-mismatch', n.at, opEnd(n.e) - n.at, msg('badLen', what(a)));
        return;
      }
      if (o === 'and' || o === 'or' || o === '==' || o === '~=') return;
      var L = known(n.l), R = known(n.r);
      if (o === '..') {
        [[L, n.l], [R, n.r]].some(function(x){
          if (!x[0] || x[0].k === 'string' || x[0].k === 'number') return false;
          add('type-mismatch', opStart(x[1]), opEnd(x[1]) - opStart(x[1]), msg('badConcat', what(x[0])));
          return true;
        });
      } else if (o === '<' || o === '>' || o === '<=' || o === '>=') {
        if (!L || !R) return;
        var ok = (L.k === 'number' && R.k === 'number') || (L.k === 'string' && R.k === 'string');
        if (!ok) add('type-mismatch', n.at, o.length, msg('badCompare', what(L), what(R), o));
      } else {
        [[L, n.l], [R, n.r]].some(function(x){
          if (!x[0] || numberLike(x[0])) return false;
          add('type-mismatch', opStart(x[1]), opEnd(x[1]) - opStart(x[1]), msg('badArith', what(x[0])));
          return true;
        });
      }
    });
    /** <summary>Đầu / cuối của một toán hạng (để gạch dưới đúng chỗ).</summary> */
    function opStart(e){ return e.op === 'bin' ? opStart(e.l) : e.op === 'call' && e.s != null ? e.s : e.at; }
    function opEnd(e){
      if (e.op === 'bin') return opEnd(e.r);
      if (e.op === 'un') return opEnd(e.e);
      if (e.op === 'str' && e.e) return e.e;
      if (e.op === 'table' && e.end) return e.end;
      if (e.op === 'call' && e.e) return e.e;
      var t = toks[P.tokenIndex(an, e.at)];
      return t && t.s === e.at ? t.e : e.at + 1;
    }
    //#endregion

    //#region Duplicate keys
    an.dupKeys.forEach(function(d){ add('duplicate-key', d.at, d.len, msg('dupKey', d.key, lineOf(an, d.first))); });
    //#endregion
  }

  //#region [Types] Kiểu CHẮC CHẮN của một biểu thức (chỉ dùng để báo lỗi chắc chắn; không chắc thì null)
  /**
   * <summary>{ k: 'number'|'string'|'boolean'|'nil'|'table'|'function', v?: nội dung chuỗi } hoặc null.
   * Biến cục bộ chỉ được tính khi không bao giờ gán lại; kết quả lời gọi hàm, and/or, tham số... luôn là "không chắc".</summary>
   */
  function known(n, depth){
    if (!n || (depth = depth || 0) > 8) return null;
    switch (n.op) {
      case 'num': return { k: 'number' };
      case 'str': return { k: 'string', v: n.v, lit: true };
      case 'true': case 'false': return { k: 'boolean' };
      case 'nil': return { k: 'nil' };
      case 'table': return { k: 'table' };
      case 'func': return { k: 'function' };
      case 'paren': return known(n.e, depth + 1);
      case 'un': return n.o === 'not' ? { k: 'boolean' } : { k: 'number' };
      case 'bin':
        if (n.o === '..') return { k: 'string' };              // nội dung không rõ ("1" .. "2" vẫn là số)
        if ('+-*/%^'.indexOf(n.o) >= 0) return { k: 'number' };
        if (n.o === 'and' || n.o === 'or') return null;
        return { k: 'boolean' };
      case 'name':
        var s = n.sym;
        // Bảng / hàm qua tên có thể có metatable (__add, __concat...): chỉ giữ số, chuỗi, boolean, nil
        if (!s || s.implicit || s.kind !== 'local' || s.assigns.length || !s.init || s.ann) return null;
        var t = known(s.init, depth + 1);
        return t && (t.k === 'table' || t.k === 'function') ? null : t;
    }
    return null;
  }
  /** <summary>Giá trị dùng được trong phép toán số: số, hoặc chuỗi mà Lua đổi được sang số ("10", " 0x1F ").</summary> */
  function numberLike(t){
    if (t.k === 'number') return true;
    if (t.k !== 'string') return false;
    if (t.v == null || /\\/.test(t.v)) return true; // không rõ nội dung / có ký tự thoát: coi như có thể là số
    return /^\s*[+-]?(0[xX][0-9a-fA-F]+|(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?|inf(inity)?|nan)\s*$/i.test(t.v);
  }
  /** <summary>Mô tả giá trị cho thông điệp: the string "abc", a boolean...</summary> */
  function what(t){
    var V = vi();
    if (t.k === 'string' && t.v != null) { var v = t.v.length > 24 ? t.v.slice(0, 24) + '…' : t.v; return (V ? 'chuỗi "' : 'the string "') + v + '"'; }
    return ({ number: ['a number', 'một số'], string: ['a string', 'một chuỗi'], boolean: ['a boolean (true/false)', 'giá trị boolean (true/false)'],
      nil: ['nil', 'nil'], table: ['a table', 'một bảng'], 'function': ['a function', 'một hàm'] })[t.k][V ? 1 : 0];
  }
  //#endregion

  //#region [Closed tables] Bảng tự tạo mà mọi trường đều biết chắc (để báo Store.nam)
  // Hàm thư viện nhận bảng mà không thêm trường có tên
  var SAFE_FN = set(['pairs', 'ipairs', 'next', 'print', 'type', 'tostring', 'unpack', 'select', 'rawequal', 'rawlen']);
  var SAFE_TABLE_FN = set(['concat', 'insert', 'remove', 'sort', 'unpack', 'getn', 'maxn']);

  /**
   * <summary>Các vị trí trong tệp nơi một tên được dùng "an toàn": làm đối tượng của a.b / a:b(), tham số của hàm thư viện trên,
   * toán hạng của ==, ~=, not, #. Mọi chỗ dùng khác (truyền cho hàm tự viết, return, gán cho biến khác, setmetatable, rawset...)
   * có thể thêm trường lúc chạy, nên bảng đó không được kiểm tra.</summary>
   */
  function safeUses(an){
    if (an._safeUses) return an._safeUses;
    var ok = Object.create(null), dyn = Object.create(null);
    function name(e){ return e && e.op === 'name' ? e : null; }
    // function A:m() có self = A: self có thể bị truyền đi nơi khác, nên A không được coi là an toàn
    an.fieldRefs.forEach(function(r){ var o = name(r.obj); if (o && !(r.fnDecl && r.method)) ok[o.at] = 1; });
    an.calls.forEach(function(c){
      var f = c.fn, safe = !c.method && ((f.op === 'name' && !f.sym && SAFE_FN[f.name]) ||
        (f.op === 'index' && f.key != null && SAFE_TABLE_FN[f.key] && f.obj.op === 'name' && !f.obj.sym && f.obj.name === 'table'));
      if (safe) c.args.forEach(function(a){ if (name(a)) ok[a.at] = 1; });
    });
    an.ops.forEach(function(n){
      if (n.op === 'un' && n.o !== '-' && name(n.e)) ok[n.e.at] = 1;
      if (n.op === 'bin' && (n.o === '==' || n.o === '~=')) { if (name(n.l)) ok[n.l.at] = 1; if (name(n.r)) ok[n.r.at] = 1; }
    });
    an.dynWrites.forEach(function(w){ var o = name(w.obj); if (o) { delete ok[o.at]; dyn[o.at] = 1; } });
    return (an._safeUses = { ok: ok, dyn: dyn });
  }

  /** <summary>Hàm kiểm tra "tên này là bảng đã biết hết trường" cho một tệp (nhớ kết quả theo ký hiệu / tên toàn cục).</summary> */
  function closedNames(path, an, env){
    var memo = new Map();
    function isTable(n){ return n && n.op === 'table' && !n.dyn; }
    return function(o){
      var k = o.sym || ('g:' + o.name);
      if (memo.has(k)) return memo.get(k);
      var r = false;
      if (o.sym) {
        var s = o.sym, su = safeUses(an), w = set(s.sets);
        r = s.kind === 'local' && !s.implicit && !s.ann && isTable(s.init) && !s.assigns.length &&
          s.refs.every(function(a){ return su.ok[a] && !w[a]; });
      } else if (!env.ext[o.name] && !MW[o.name] && env.defs[o.name] && !(env.defs[o.name].length > 1)) {
        // Toàn cục: đúng một chỗ khai báo bằng { }, mọi chỗ dùng trong các tệp cùng phạm vi đều an toàn
        r = isTable(env.defs[o.name][0].node) && [path].concat(S.scopes.peers(path)).every(function(p){
          var a = IS.analysis(p), su = safeUses(a), w = Object.create(null);
          (a.globals[o.name] || []).forEach(function(d){ w[d.at] = 1; });
          return a.globalRefs.every(function(g){ return g.name !== o.name || w[g.at] || (su.ok[g.at] && !g.viaG); });
        });
      }
      memo.set(k, r);
      return r;
    };
  }
  //#endregion

  /** <summary>Áp mức độ + chú thích ---@diagnostic, đổi offset ra dòng/cột, sắp xếp.</summary> */
  function finish(path, an, raw){
    var sup = suppressions(an), out = [];
    raw.forEach(function(d){
      var sev = sevOf(d.rule);
      if (sev === 'off' || suppressed(sup, d, an)) return;
      var a = pos(an, d.s), b = pos(an, d.e);
      out.push({ path: path, rule: d.rule, sev: sev, msg: d.msg, s: d.s, e: d.e, line: a.line, col: a.col, endLine: b.line, endCol: b.col, unnecessary: d.unnecessary });
    });
    out.sort(function(x, y){ return x.s - y.s || SEVS.indexOf(y.sev) - SEVS.indexOf(x.sev); });
    return out;
  }

  /** <summary>Đọc các chú thích ---@diagnostic disable-next-line / disable-line / disable / enable [: luật, ...].</summary> */
  function suppressions(an){
    var lineRules = {}, ranges = [];
    an.comments.forEach(function(c){
      var m = /^-{2,}\s*@diagnostic\s+(disable-next-line|disable-line|disable|enable)\b\s*(?::\s*([\w\-,\s]+))?/.exec(c.text);
      if (!m) return;
      var rules = m[2] ? m[2].split(/[\s,]+/).filter(Boolean) : ['*'], ln = lineOf(an, c.s);
      if (m[1] === 'disable-next-line' || m[1] === 'disable-line') {
        var L = m[1] === 'disable-line' ? ln : ln + 1;
        lineRules[L] = (lineRules[L] || []).concat(rules);
      } else ranges.push({ at: c.s, on: m[1] === 'enable', rules: rules });
    });
    return { lines: lineRules, ranges: ranges };
  }
  function suppressed(sup, d, an){
    function hit(rules){ return rules.indexOf('*') >= 0 || rules.indexOf(d.rule) >= 0; }
    var L = sup.lines[lineOf(an, d.s)];
    if (L && hit(L)) return true;
    var off = false;
    sup.ranges.forEach(function(r){ if (r.at < d.s && hit(r.rules)) off = !r.on; });
    return off;
  }
  //#endregion

  //#region [Run] Chạy cho cả dự án, cập nhật marker và báo cho panel
  var timer = null, subs = [], results = {}, installed = false;
  var SEV_MONACO = { error: 8, warning: 4, info: 2, hint: 1 };

  function schedule(ms){ clearTimeout(timer); timer = setTimeout(run, ms == null ? 350 : ms); }

  /** <summary>Chẩn đoán mọi tệp .lua đang bật của dự án + mọi tệp đang mở (kể cả tệp đang tắt).</summary> */
  function run(){
    clearTimeout(timer);
    var ws = S.scopes.workspace(), next = {}, g0 = gIndex;
    if (ws) projectGlobals();
    if (gIndex !== g0) cache = {}; // tên toàn cục ở phạm vi khác đổi: thông điệp "khai báo ở ..." có thể đổi
    if (ws) luaFiles(ws).forEach(function(p){ if (ws.single || ws.enabled(p)) next[p] = check(p); });
    results = next;
    if (window.monaco && installed) monaco.editor.getModels().forEach(function(m){
      var p = ws && S.scopes.pathOfModel(m);
      if (!p || !/\.lua$/i.test(p)) { monaco.editor.setModelMarkers(m, OWNER, []); return; }
      var list = results[p] || check(p);
      monaco.editor.setModelMarkers(m, OWNER, list.map(function(d){ return toMarker(d); }));
    });
    subs.forEach(function(f){ try { f(results); } catch (e) { console.warn(e); } });
  }

  function toMarker(d){
    return {
      severity: SEV_MONACO[d.sev], message: d.msg, code: d.rule, source: SOURCE,
      startLineNumber: d.line, startColumn: d.col, endLineNumber: d.endLine, endColumn: Math.max(d.endCol, d.endLine === d.line ? d.col + 1 : d.endCol),
      tags: d.unnecessary ? [1] : []
    };
  }

  /** <summary>Đếm theo mức độ trên cả dự án.</summary> */
  function counts(){
    var n = { error: 0, warning: 0, info: 0, hint: 0 };
    Object.keys(results).forEach(function(p){ results[p].forEach(function(d){ n[d.sev]++; }); });
    return n;
  }
  //#endregion

  //#region [Quick fixes] Bóng đèn: thêm _ trước tên, bỏ qua tên toàn cục, tắt trên dòng này, tắt luật
  function install(){
    if (installed) return;
    installed = true;
    var reg = monaco.editor.registerCommand ? function(id, fn){ monaco.editor.registerCommand(id, fn); return id; } : function(){ return null; };
    var cmdIgnore = reg('everlyn.ignoreGlobal', function(_, name){ addIgnored(name); });
    var cmdOff = reg('everlyn.ruleOff', function(_, rule){
      var was = sevOf(rule);
      setRule(rule, 'off');
      S.ui.toast(t('Turned off the rule {0}. Turn it back on in Editor settings › Problems.', rule), 'ok', {
        view: function(){ S.settings.open('problems'); },
        undo: function(){ setRule(rule, was); S.ui.toast(t('Turned the rule {0} back on.', rule), 'ok', { actions: [{ label: 'Redo', icon: 'fa-solid fa-rotate-right', run: function(){ setRule(rule, 'off'); } }] }); }
      });
    });

    monaco.languages.registerCodeActionProvider('lua', {
      provideCodeActions: function(model, range, ctx){
        var acts = [], path = S.scopes.pathOfModel(model);
        if (!path) return { actions: [], dispose: function(){} };
        try {
          ctx.markers.filter(function(m){ return m.source === SOURCE; }).forEach(function(m){
            var rule = typeof m.code === 'object' && m.code ? m.code.value : m.code;
            var r = new monaco.Range(m.startLineNumber, m.startColumn, m.endLineNumber, m.endColumn), word = model.getValueInRange(r);
            if (/^unused-/.test(rule) && /^[A-Za-z]\w*$/.test(word)) {
              var refs = S.symbols.references(path, model.getOffsetAt({ lineNumber: m.startLineNumber, column: m.startColumn }), true);
              if (refs && refs.sym.kind === 'local') acts.push({
                title: t("Prefix '{0}' with _ (mark it as intentionally unused)", word),
                kind: 'quickfix', diagnostics: [m], isPreferred: true,
                edit: { edits: refs.locs.map(function(l){
                  var a = model.getPositionAt(l.at);
                  return { resource: model.uri, versionId: model.getVersionId(), textEdit: { range: new monaco.Range(a.lineNumber, a.column, a.lineNumber, a.column), text: '_' } };
                }) }
              });
            }
            if (rule === 'undefined-global' && cmdIgnore && /^[A-Za-z_]\w*$/.test(word)) acts.push({
              title: t("Ignore the global '{0}' (add it to {1})", word, IGNORE_FILE),
              kind: 'quickfix', diagnostics: [m], command: { id: cmdIgnore, title: t('Ignore global'), arguments: [word] }
            });
            if (rule) {
              var ln = m.startLineNumber, text = model.getLineContent(ln), indent = /^\s*/.exec(text)[0];
              acts.push({
                title: t('Ignore {0} on this line', rule),
                kind: 'quickfix', diagnostics: [m],
                edit: { edits: [{ resource: model.uri, versionId: model.getVersionId(), textEdit: { range: new monaco.Range(ln, 1, ln, 1), text: indent + '---@diagnostic disable-next-line: ' + rule + model.getEOL() } }] }
              });
              if (cmdOff && rule !== 'syntax') acts.push({
                title: t('Turn off the {0} rule everywhere', rule),
                kind: 'quickfix', diagnostics: [m], command: { id: cmdOff, title: t('Turn off rule'), arguments: [rule] }
              });
            }
          });
        } catch (e) { console.warn('[diagnostics]', e); }
        return { actions: acts, dispose: function(){} };
      }
    }, { providedCodeActionKinds: ['quickfix'] });

    // Sửa nội dung bất kỳ tệp nào → chạy lại (tệp khác cùng phạm vi cũng có thể đổi kết quả)
    function watch(m){ m.onDidChangeContent(function(){ schedule(); }); }
    monaco.editor.getModels().forEach(watch);
    monaco.editor.onDidCreateModel(function(m){ watch(m); schedule(60); });
    schedule(0);
  }
  //#endregion

  //#region [Settings] Mục "Problems" trong Editor settings
  function setRule(id, sev){
    var c = Object.assign({}, S.prefs.get('diagRules', {}) || {});
    if (sev === RULE[id].def) delete c[id]; else c[id] = sev;
    S.prefs.set('diagRules', c);
    schedule(0);
  }
  function setIgnore(text){ S.prefs.set('diagIgnore', text); schedule(200); }
  var IGNORE_HEAD = '# Everlyn Studio: global names made outside your scripts (no "undefined global" warning).\n# One name per line. Lines starting with # are notes.\n';

  /** <summary>Thêm tên vào .everlynignore (tạo tệp nếu chưa có). Không có thư mục dự án thì dùng danh sách trong trình duyệt.</summary> */
  async function addIgnored(name){
    if (ignored()[name]) return;
    var ws = S.scopes.workspace();
    if (!ws || ws.single) {
      var cur = String(S.prefs.get('diagIgnore', '') || '').trim();
      setIgnore(cur ? cur + ', ' + name : name);
      S.ui.toast(t('Now ignoring {0}. Edit the list in Editor settings › Problems.', name), 'ok', {
        view: function(){ S.settings.open('problems'); },
        undo: function(){ unignore(name); }
      });
      return;
    }
    var text = S.editors.textOf(IGNORE_FILE);
    if (text == null) text = IGNORE_FILE in ws.files ? ws.files[IGNORE_FILE] : IGNORE_HEAD;
    if (text && !/\n$/.test(text)) text += '\n';
    if (await writeIgnore(text + name + '\n')) S.ui.toast(t('Added {0} to {1} at the project root.', name, IGNORE_FILE), 'ok', {
      view: function(){ openIgnoreFile(name); },
      undo: function(){ unignore(name); }
    });
  }

  /** <summary>Bỏ tên khỏi danh sách bỏ qua (nút Hoàn tác); thông báo có nút Làm lại.</summary> */
  async function unignore(name){
    var ws = S.scopes.workspace(), ok;
    if (!ws || ws.single) {
      setIgnore(String(S.prefs.get('diagIgnore', '') || '').split(/[\s,;]+/).filter(function(n){ return n && n !== name; }).join(', '));
      ok = true;
    } else {
      var text = S.editors.textOf(IGNORE_FILE);
      if (text == null) text = ws.files[IGNORE_FILE] || '';
      // Bỏ tên khỏi từng dòng (giữ ghi chú); dòng chỉ còn trống thì bỏ cả dòng
      var lines = text.split(/\r?\n/), outl = [];
      lines.forEach(function(l){
        var note = /#.*$/.exec(l), body = note ? l.slice(0, note.index) : l;
        if (!body.trim()) { outl.push(l); return; }
        var rest = body.split(/[\s,;]+/).filter(function(n){ return n && n !== name; });
        if (rest.length || note) outl.push(rest.join(', ') + (note ? (rest.length ? ' ' : '') + note[0] : ''));
      });
      ok = await writeIgnore(outl.join('\n'));
    }
    if (ok) S.ui.toast(t('{0} is no longer ignored.', name), '', { actions: [{ label: 'Redo', icon: 'fa-solid fa-rotate-right', run: function(){ addIgnored(name); } }] });
  }

  /** <summary>Ghi nội dung mới cho .everlynignore: tệp đang mở thì sửa trong editor (Ctrl+Z được) rồi lưu.</summary> */
  async function writeIgnore(text){
    var ws = S.scopes.workspace();
    try {
      if (S.editors.textOf(IGNORE_FILE) != null) {
        var m = S.editors.modelFor(IGNORE_FILE);
        m.pushEditOperations([], [{ range: m.getFullModelRange(), text: text }], function(){ return null; });
        await S.editors.save(IGNORE_FILE);
      } else {
        await ws.write(IGNORE_FILE, text);
        if (S.shell && S.shell.refresh) S.shell.refresh();
      }
      schedule(0);
      return true;
    } catch (e) { S.ui.toast(t('Could not write {0}: {1}', IGNORE_FILE, e.message), 'err'); return false; }
  }

  /** <summary>Mở .everlynignore trong editor (tạo tệp có dòng ghi chú nếu chưa có).</summary> */
  async function openIgnoreFile(name){
    var ws = S.scopes.workspace();
    if (!ws || ws.single) return false;
    try {
      if (!(IGNORE_FILE in ws.files)) { await ws.write(IGNORE_FILE, IGNORE_HEAD); if (S.shell && S.shell.refresh) S.shell.refresh(); }
      await S.editors.open(IGNORE_FILE);
      // Có tên: đưa con trỏ tới dòng của tên đó
      var ed = name && S.editors.editor(), m = ed && ed.getModel();
      if (m && S.editors.active() === IGNORE_FILE) {
        var hit = m.findMatches('^\\s*' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', false, true, true, null, false)[0];
        if (hit) { ed.setSelection(hit.range); ed.revealLineInCenter(hit.range.startLineNumber); ed.focus(); }
      }
      return true;
    } catch (e) { S.ui.toast(t('Could not write {0}: {1}', IGNORE_FILE, e.message), 'err'); return false; }
  }

  /** <summary>HTML mục Problems của hộp Editor settings (SettingsView.js gọi khi vẽ).</summary> */
  function settingsHtml(){
    var esc = S.ui.esc;
    function row(r){
        var cur = sevOf(r.id);
        return '<div class="dg-rule"><span><b>' + esc(t(r.name)) + '</b><small>' + esc(t(r.note)) + ' · <code>' + r.id + '</code></small></span>' +
          '<span class="fs-steps dg-sevs">' + SEVS.map(function(s){
            return '<button class="fs-step dg-' + s + (s === cur ? ' on' : '') + '" data-dg-rule="' + r.id + '" data-dg-sev="' + s + '" title="' + esc(t(SEV_NAME[s]) + (s === r.def ? ' ' + t('(default)') : '')) + '">' + esc(t(SEV_NAME[s])) + '</button>';
          }).join('') + '</span></div>';
    }
    return '<p class="fs-zoom">' + t('How each check is reported. Turn one off for a single line with a comment like {0}.', '<code>---@diagnostic disable-next-line: unused-local</code>') + '</p>' +
      GROUPS.map(function(g){
        return '<h4 class="fs-h dg-group"><i class="' + g.icon + '"></i> ' + esc(t(g.name)) + '</h4><div class="dg-rules">' +
          RULES.filter(function(r){ return r.group === g.id; }).map(row).join('') + '</div>';
      }).join('') +
      '<h4 class="fs-h dg-group"><i class="fa-solid fa-ban"></i> ' + esc(t('Ignored names')) + '</h4>' + ignoreHtml(esc);
  }

  /** <summary>Phần "Ignored names": tệp .everlynignore của dự án + danh sách cũ trong trình duyệt (chỉ hiện khi còn tên).</summary> */
  function ignoreHtml(esc){
    var ws = S.scopes.workspace(), proj = ws && !ws.single, names = namesIn(ignoreText()), old = String(S.prefs.get('diagIgnore', '') || '');
    var html = '<div class="fs-toggle fs-choice dg-ignore"><span><b>' + esc(t('Ignored globals')) + ' · <code>' + IGNORE_FILE + '</code></b><small>' +
      esc(t('Global names made outside your scripts, one per line in the {0} file at the project root (like .gitignore). Mini World API names (Game, Actor, Player, UI…) are always known.', IGNORE_FILE)) + '</small>';
    if (proj) html += '<span class="dg-names">' + (names.length ? names.map(function(n){ return '<code>' + esc(n) + '</code>'; }).join('') : '<small>' + esc(t('No names yet.')) + '</small>') + '</span>' +
      '<button class="btn dg-open" data-dg-open><i class="fa-regular fa-file-lines"></i> ' + esc(t('Open {0}', IGNORE_FILE)) + '</button>';
    else html += '<small class="dg-noproj">' + esc(t('Open a project folder to keep its ignored names in {0}.', IGNORE_FILE)) + '</small>';
    html += '</span></div>';
    if (old.trim() || !proj) html += '<div class="fs-toggle fs-choice dg-ignore"><span><b>' + esc(t('Ignored in every project')) + '</b><small>' +
      esc(t('An older list kept in this browser, separated by commas. Prefer {0} so the list travels with the project.', IGNORE_FILE)) + '</small>' +
      '<span class="field"><input id="dgIgnore" spellcheck="false" placeholder="' + esc(t('e.g. MyLib, Config')) + '" value="' + esc(old) + '"></span></span></div>';
    return html;
  }
  //#endregion

  // Đổi ngôn ngữ giao diện: thông điệp đổi theo
  S.i18n.on(function(){ schedule(0); });

  S.diagnostics = {
    RULES: RULES, OWNER: OWNER, SOURCE: SOURCE, install: install, check: check, run: run, schedule: schedule, counts: counts,
    results: function(){ return results; }, setRule: setRule, setIgnore: setIgnore, settingsHtml: settingsHtml, openIgnoreFile: openIgnoreFile, IGNORE_FILE: IGNORE_FILE,
    /** <summary>Đăng ký hàm nhận kết quả mỗi lần chạy xong: fn({ path: [chẩn đoán] }).</summary> */
    on: function(fn){ subs.push(fn); },
    /** <summary>Đổi dự án: xóa bộ nhớ đệm, chạy lại.</summary> */
    reset: function(){ cache = {}; gIndex = null; results = {}; schedule(0); }
  };
})(window.Studio = window.Studio || {});
