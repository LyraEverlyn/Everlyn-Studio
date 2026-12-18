/**
 * <summary>
 * [Syntax colors] Màu cú pháp tự chỉnh cho từng loại chữ trong code Lua.
 * - TOKENS: danh sách loại chữ (từ khóa, true/false, nil, biến local, tham số, tên hàm, toán tử, dấu câu...).
 *   Loại nào chưa chỉnh thì lấy màu của bộ Code colors đang dùng (biến --ed-*) hoặc của loại "cha" (from).
 * - Bộ tô màu Lua riêng (Monarch): tách toán tử khỏi dấu câu, chuỗi/chú thích dài [[ ]], ký tự escape.
 * - Loại theo ý nghĩa (biến, tham số, hàm, field...) do MwColorService.js tính từ bộ phân tích code (semantic tokens).
 * - Phần tự chỉnh lưu RIÊNG trong localStorage 'studio.syntaxColors' (không trộn vào theme), xuất/nhập được file .json.
 * Khi đổi màu phát 'studio-theme' để EditorView.js dựng lại theme Monaco.
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';

  //#region [Tokens]
  /**
   * <summary>
   * Các loại chữ. m = token của Monaco (bộ tô màu hoặc semantic), vars = biến màu của theme (lấy biến đầu tiên có),
   * from = lấy màu của loại khác khi chưa chỉnh, st = kiểu chữ mặc định, ex = chữ mẫu.
   * </summary>
   */
  var GROUPS = [
    { id: 'kw', name: 'Keywords' },
    { id: 'val', name: 'Values' },
    { id: 'name', name: 'Names' },
    { id: 'sym', name: 'Operators and punctuation' },
    { id: 'mw', name: 'Mini World API' }
  ];
  var TOKENS = [
    { id: 'keyword', g: 'kw', name: 'Keywords', note: 'if, then, else, end, for, while, do, repeat, until, in', ex: 'if', m: ['keyword'], vars: ['--ed-keyword'] },
    { id: 'kwLocal', g: 'kw', name: 'local', ex: 'local', m: ['keyword.local'], from: 'keyword' },
    { id: 'kwFunction', g: 'kw', name: 'function', ex: 'function', m: ['keyword.function'], from: 'keyword' },
    { id: 'kwReturn', g: 'kw', name: 'return, break, goto', ex: 'return', m: ['keyword.return', 'keyword.break', 'keyword.goto'], from: 'keyword' },
    { id: 'kwLogic', g: 'kw', name: 'and, or, not', ex: 'and', m: ['keyword.and', 'keyword.or', 'keyword.not'], from: 'keyword' },
    { id: 'bool', g: 'kw', name: 'true, false', ex: 'true', m: ['keyword.true', 'keyword.false'], from: 'keyword' },
    { id: 'nil', g: 'kw', name: 'nil', ex: 'nil', m: ['keyword.nil'], from: 'keyword' },
    { id: 'string', g: 'val', name: 'Strings', ex: '"Hello"', m: ['string'], vars: ['--ed-string'] },
    { id: 'escape', g: 'val', name: 'Escapes in strings', note: '\\n, \\t, \\"', ex: '\\n', m: ['string.escape'], from: 'string' },
    { id: 'number', g: 'val', name: 'Numbers', ex: '42', m: ['number'], vars: ['--ed-number'] },
    { id: 'comment', g: 'val', name: 'Comments', ex: '-- note', m: ['comment'], vars: ['--ed-comment'], st: { italic: true } },
    { id: 'variable', g: 'name', name: 'Local variables', note: 'Also loop variables', ex: 'count', m: ['luaLocal'], vars: ['--ed-fg'] },
    { id: 'param', g: 'name', name: 'Parameters', note: 'Names inside function ( )', ex: 'playerId', m: ['luaParam'], from: 'variable' },
    { id: 'self', g: 'name', name: 'self', ex: 'self', m: ['luaSelf'], from: 'keyword' },
    { id: 'fnDecl', g: 'name', name: 'Function names', note: 'Where a function is declared', ex: 'onEnter', m: ['luaFnDecl'], vars: ['--ed-func'] },
    { id: 'fnCall', g: 'name', name: 'Function calls', note: 'Your own functions and methods being called', ex: 'reward', m: ['luaFnCall'], from: 'fnDecl' },
    { id: 'global', g: 'name', name: 'Global variables', note: 'Names your scripts make without local', ex: 'Score', m: ['luaGlobal'], vars: ['--ed-global'] },
    { id: 'field', g: 'name', name: 'Table fields', note: 'b in a.b and keys in { x = 1 }', ex: 'hp', m: ['luaField'], from: 'variable' },
    { id: 'luaLib', g: 'name', name: 'Lua libraries', note: 'math, string, table, os', ex: 'math', m: ['luaLib'], from: 'global' },
    { id: 'luaLibFn', g: 'name', name: 'Lua built-in functions', note: 'print, pairs, tostring, math.floor', ex: 'print', m: ['luaLibFn'], from: 'fnCall' },
    { id: 'identifier', g: 'name', name: 'Other names', note: 'Names not yet analysed', ex: 'x', m: ['identifier'], vars: ['--ed-fg'] },
    { id: 'operator', g: 'sym', name: 'Operators', note: '= + - * / % ^ # == ~= < > <= >= ..', ex: '==', m: ['operator'], vars: ['--ed-op'] },
    { id: 'punct', g: 'sym', name: 'Punctuation', note: ', ; . : ...', ex: ',', m: ['delimiter'], vars: ['--ed-op'] },
    { id: 'bracket', g: 'sym', name: 'Brackets', note: '( ) [ ] { } when colored brackets are off', ex: '( )', m: ['delimiter.parenthesis', 'delimiter.bracket', 'delimiter.array'], from: 'punct' },
    { id: 'mwModule', g: 'mw', name: 'Modules', note: 'Player, Chat, Actor, ScriptSupportEvent', ex: 'Player', m: ['mwModule'], vars: ['--ed-mw-module', '--ed-func'] },
    { id: 'mwMethod', g: 'mw', name: 'API functions', note: 'Player:getNickname, Chat:sendSystemMsg', ex: 'getNickname', m: ['mwMethod'], vars: ['--ed-mw-method', '--ed-func'] },
    { id: 'mwConst', g: 'mw', name: 'Constants', note: 'PLAYERATTR.MAX_HP', ex: 'MAX_HP', m: ['mwConst'], vars: ['--ed-mw-const', '--ed-number'] },
    { id: 'mwParam', g: 'mw', name: 'Event fields', note: 'CurEventParam.TriggerByPlayer, e.eventobjid', ex: 'TriggerByPlayer', m: ['mwParam'], vars: ['--ed-mw-param', '--ed-mw-event'] },
    { id: 'mwEvent', g: 'mw', name: 'Event names', note: '"Game.AnyPlayer.EnterGame". Only when Features › Event name color is on', ex: '"Game.Start"', m: ['mwEvent'], vars: ['--ed-mw-event', '--ed-string'] }
  ];
  var BY = {};
  TOKENS.forEach(function(t){ BY[t.id] = t; });
  //#endregion

  //#region [Store]
  var PREF = 'syntaxColors', FORMAT = 'everlyn-studio-syntax';
  /** <summary>Bộ màu tự chỉnh: { on, name, tokens: { id: { color, bold, italic, underline } } }.</summary> */
  function load(){
    var v = S.prefs ? S.prefs.get(PREF, null) : null;
    return clean(v) || { on: true, name: 'My syntax colors', tokens: {} };
  }
  /** <summary>Kiểm tra dữ liệu (từ localStorage hoặc file nhập): chỉ giữ loại chữ đã biết, màu #RRGGBB, cờ true/false.</summary> */
  function clean(v){
    if (!v || typeof v !== 'object' || !v.tokens || typeof v.tokens !== 'object') return null;
    var out = { on: v.on !== false, name: typeof v.name === 'string' && v.name.trim() ? v.name.trim().slice(0, 60) : 'My syntax colors', tokens: {} };
    Object.keys(v.tokens).forEach(function(id){
      var o = v.tokens[id], r = {};
      if (!BY[id] || !o || typeof o !== 'object') return;
      if (typeof o.color === 'string' && /^#[0-9a-f]{6}$/i.test(o.color)) r.color = o.color.toUpperCase();
      ['bold', 'italic', 'underline'].forEach(function(k){ if (typeof o[k] === 'boolean') r[k] = o[k]; });
      if (Object.keys(r).length) out.tokens[id] = r;
    });
    return out;
  }
  var cur = null;
  function data(){ return cur || (cur = load()); }
  function save(){ S.prefs.set(PREF, data()); changed(); }
  function changed(){ document.dispatchEvent(new CustomEvent('studio-theme')); }
  //#endregion

  //#region [Resolve]
  function cssVar(n){ return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }
  /** <summary>Màu bất kỳ (#rgb, #rrggbb, #rrggbbaa, rgb(a)) → #RRGGBB (bỏ độ trong).</summary> */
  function hex6(c){
    c = (c || '').trim();
    var m = /^rgba?\(([^)]+)\)$/.exec(c);
    if (m) return '#' + m[1].split(',').slice(0, 3).map(function(x){ return ('0' + Math.max(0, Math.min(255, Math.round(parseFloat(x)))).toString(16)).slice(-2); }).join('').toUpperCase();
    if (/^#[0-9a-f]{3}$/i.test(c)) return ('#' + c[1] + c[1] + c[2] + c[2] + c[3] + c[3]).toUpperCase();
    if (/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(c)) return c.slice(0, 7).toUpperCase();
    return '#FFFFFF';
  }
  function custom(id){ var d = data(); return d.on ? d.tokens[id] || null : null; }
  /** <summary>Màu của theme (chưa tính phần tự chỉnh của chính loại này).</summary> */
  function themeColor(id){
    var t = BY[id];
    if (t.from) return colorOf(t.from);
    for (var i = 0; i < t.vars.length; i++) { var v = cssVar(t.vars[i]); if (v) return hex6(v); }
    return hex6(cssVar('--ed-fg'));
  }
  /** <summary>Màu đang dùng của một loại chữ: tự chỉnh, không thì theo loại cha / theme.</summary> */
  function colorOf(id){ var c = custom(id); return c && c.color ? c.color : themeColor(id); }
  /** <summary>Kiểu chữ đang dùng: { bold, italic, underline }.</summary> */
  function styleOf(id){
    var t = BY[id], c = custom(id) || {}, base = t.st || {};
    var r = {};
    ['bold', 'italic', 'underline'].forEach(function(k){ r[k] = typeof c[k] === 'boolean' ? c[k] : !!base[k]; });
    return r;
  }

  /** <summary>Luật màu cho theme Monaco (EditorView.js gọi khi dựng theme).</summary> */
  function rules(){
    var out = [];
    TOKENS.forEach(function(t){
      var fg = colorOf(t.id).replace('#', ''), s = styleOf(t.id);
      var fs = [s.italic ? 'italic' : '', s.bold ? 'bold' : '', s.underline ? 'underline' : ''].filter(Boolean).join(' ');
      t.m.forEach(function(m){ out.push({ token: m, foreground: fg, fontStyle: fs }); });
    });
    return out;
  }
  //#endregion

  //#region [Tokenizer]
  /**
   * <summary>Bộ tô màu Lua (Monarch). Khác bản có sẵn của Monaco: toán tử ('operator') tách khỏi dấu câu ('delimiter'),
   * chuỗi dài [[...]] / [==[...]==], số mũ / hex, chú thích dài đúng số dấu '='.</summary>
   */
  var LANG = {
    defaultToken: '', tokenPostfix: '.lua',
    keywords: ['and', 'break', 'do', 'else', 'elseif', 'end', 'false', 'for', 'function', 'goto', 'if', 'in', 'local', 'nil', 'not', 'or', 'repeat', 'return', 'then', 'true', 'until', 'while'],
    brackets: [
      { token: 'delimiter.bracket', open: '{', close: '}' },
      { token: 'delimiter.array', open: '[', close: ']' },
      { token: 'delimiter.parenthesis', open: '(', close: ')' }
    ],
    escapes: /\\(?:[abfnrtvz\\"'\n]|x[0-9A-Fa-f]{2}|\d{1,3}|u\{[0-9A-Fa-f]+\})/,
    tokenizer: {
      root: [
        [/[a-zA-Z_]\w*/, { cases: { '@keywords': { token: 'keyword.$0' }, '@default': 'identifier' } }],
        { include: '@whitespace' },
        [/\[(=*)\[/, { token: 'string', next: '@longString.$1' }],
        [/[{}()\[\]]/, '@brackets'],
        [/\.\.\./, 'delimiter'],
        [/0[xX][0-9a-fA-F]*(\.[0-9a-fA-F]*)?([pP][\-+]?\d+)?/, 'number.hex'],
        [/(\d+\.?\d*|\.\d+)([eE][\-+]?\d+)?/, 'number'],
        [/==|~=|<=|>=|\.\.|\/\/|<<|>>|[=<>+\-*\/%^#&|~]/, 'operator'],
        [/::|[;,.:]/, 'delimiter'],
        [/"/, 'string', '@string."'],
        [/'/, 'string', "@string.'"]
      ],
      whitespace: [
        [/[ \t\r\n]+/, ''],
        [/--\[(=*)\[/, 'comment', '@longComment.$1'],
        [/--.*$/, 'comment']
      ],
      longComment: [
        [/[^\]]+/, 'comment'],
        [/\](=*)\]/, { cases: { '$1==$S2': { token: 'comment', next: '@pop' }, '@default': 'comment' } }],
        [/./, 'comment']
      ],
      longString: [
        [/[^\]]+/, 'string'],
        [/\](=*)\]/, { cases: { '$1==$S2': { token: 'string', next: '@pop' }, '@default': 'string' } }],
        [/./, 'string']
      ],
      string: [
        [/[^\\"']+/, 'string'],
        [/@escapes/, 'string.escape'],
        [/\\./, 'string.escape.invalid'],
        [/["']/, { cases: { '$#==$S2': { token: 'string', next: '@pop' }, '@default': 'string' } }]
      ]
    }
  };

  /**
   * <summary>Đăng ký bộ tô màu (sau khi Monaco nạp). Monaco tự nạp bộ Lua có sẵn lần đầu gặp ngôn ngữ 'lua'
   * và đè lên, nên đăng ký lại ngay sau lúc đó.</summary>
   */
  var installed = false;
  function install(){
    if (installed) return;
    installed = true;
    var apply = function(){ monaco.languages.setMonarchTokensProvider('lua', LANG); };
    apply();
    monaco.languages.onLanguageEncountered('lua', function(){
      require(['vs/basic-languages/lua/lua'], function(){ setTimeout(apply, 0); setTimeout(apply, 300); }, function(){ setTimeout(apply, 0); });
    });
  }
  //#endregion

  //#region [Import / export]
  /** <summary>Tải bộ màu tự chỉnh xuống thành file .json.</summary> */
  function exportJson(){
    var d = data(), body = { format: FORMAT, version: 1, name: d.name, tokens: d.tokens };
    var blob = new Blob([JSON.stringify(body, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = (d.name || 'syntax-colors').replace(/[\\\/:*?"<>|]+/g, '-') + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function(){ URL.revokeObjectURL(a.href); }, 1000);
  }
  /** <summary>Chọn file .json rồi nhập. Trả Promise&lt;true|false&gt;.</summary> */
  function importJson(){
    return new Promise(function(res){
      var inp = document.createElement('input');
      inp.type = 'file'; inp.accept = '.json,application/json';
      inp.onchange = function(){
        var f = inp.files && inp.files[0];
        if (!f) return res(false);
        f.text().then(function(txt){ res(importText(txt)); }, function(){ res(false); });
      };
      inp.click();
    });
  }
  /** <summary>Nhập từ chuỗi JSON (file của Export, hoặc mục "syntaxColors" trong file cài đặt). false nếu không hợp lệ.</summary> */
  function importText(txt){
    var v;
    try { v = typeof txt === 'string' ? JSON.parse(txt) : txt; } catch (e) { S.ui.toast('This file is not valid JSON.', 'err'); return false; }
    if (v && v.format && v.format !== FORMAT) { S.ui.toast('This file is not an Everlyn Studio syntax colors file.', 'err'); return false; }
    var c = clean(v);
    if (!c) { S.ui.toast('No syntax colors found in this file.', 'err'); return false; }
    c.on = true; cur = c; save();
    S.ui.toast(S.i18n.t('Imported “{0}”: {1} custom colors.', c.name, Object.keys(c.tokens).length));
    return true;
  }
  //#endregion

  //#region [Pane] Tab "Syntax colors" trong hộp Themes
  // Đoạn code mẫu: [chữ, loại]
  var SAMPLE = [
    [['-- Give coins when a player joins', 'comment']],
    [['local', 'kwLocal'], [' ', ''], ['bonus', 'variable'], [' ', ''], ['=', 'operator'], [' ', ''], ['10', 'number']],
    [['function', 'kwFunction'], [' ', ''], ['reward', 'fnDecl'], ['(', 'bracket'], ['playerId', 'param'], [', ', 'punct'], ['ok', 'param'], [')', 'bracket']],
    [['  ', ''], ['if', 'keyword'], [' ', ''], ['ok', 'param'], [' ', ''], ['==', 'operator'], [' ', ''], ['nil', 'nil'], [' ', ''], ['or', 'kwLogic'], [' ', ''], ['ok', 'param'], [' ', ''], ['==', 'operator'], [' ', ''], ['true', 'bool'], [' ', ''], ['then', 'keyword']],
    [['    ', ''], ['Score', 'global'], [' ', ''], ['=', 'operator'], [' ', ''], ['math', 'luaLib'], ['.', 'punct'], ['floor', 'luaLibFn'], ['(', 'bracket'], ['bonus', 'variable'], [' ', ''], ['*', 'operator'], [' ', ''], ['1.5', 'number'], [')', 'bracket']],
    [['    ', ''], ['Chat', 'mwModule'], [':', 'punct'], ['sendSystemMsg', 'mwMethod'], ['(', 'bracket'], ['"Welcome!\\n"', 'string'], [' ', ''], ['..', 'operator'], [' ', ''], ['Score', 'global'], [')', 'bracket']],
    [['  ', ''], ['end', 'keyword']],
    [['  ', ''], ['return', 'kwReturn'], [' ', ''], ['{', 'bracket'], [' ', ''], ['hp', 'field'], [' ', ''], ['=', 'operator'], [' ', ''], ['PLAYERATTR', 'mwConst'], ['.', 'punct'], ['MAX_HP', 'mwConst'], [' ', ''], ['}', 'bracket']],
    [['end', 'keyword']],
    [['ScriptSupportEvent', 'mwModule'], [':', 'punct'], ['registerEvent', 'mwMethod'], ['(', 'bracket'], ['"Game.AnyPlayer.EnterGame"', 'mwEvent'], [', ', 'punct'], ['function', 'kwFunction'], ['(', 'bracket'], ['e', 'param'], [')', 'bracket']],
    [['  ', ''], ['reward', 'fnCall'], ['(', 'bracket'], ['CurEventParam', 'mwModule'], ['.', 'punct'], ['TriggerByPlayer', 'mwParam'], [', ', 'punct'], ['e', 'param'], ['.', 'punct'], ['eventobjid', 'mwParam'], [' ', ''], ['~=', 'operator'], [' ', ''], ['nil', 'nil'], [')', 'bracket']],
    [['end', 'keyword'], [')', 'bracket']]
  ];

  function css(id){
    var s = styleOf(id);
    return 'color:' + colorOf(id) + (s.bold ? ';font-weight:700' : '') + (s.italic ? ';font-style:italic' : '') + (s.underline ? ';text-decoration:underline' : '');
  }
  function preview(){
    var esc = S.ui.esc, fg = hex6(cssVar('--ed-fg'));
    return '<pre class="sx-preview" style="background:' + esc(cssVar('--ed-bg')) + ';color:' + fg + '">' + SAMPLE.map(function(line){
      return line.map(function(p){ var x = p[1] === 'comment' ? S.i18n.t(p[0]) : p[0]; return p[1] ? '<span data-sx="' + p[1] + '" style="' + css(p[1]) + '">' + esc(x) + '</span>' : esc(x); }).join('');
    }).join('\n') + '</pre>';
  }

  /** <summary>HTML của tab: bật/tắt, xuất/nhập, xem trước, danh sách loại chữ theo nhóm.</summary> */
  function paneHtml(){
    var esc = S.ui.esc, tr = S.i18n.t, d = data(), n = Object.keys(d.tokens).length;
    var brackets = S.settings && S.settings.get('bracketPairs') !== false;
    var head = '<div class="sx-bar">' +
      '<label class="fs-toggle sx-on"><input type="checkbox" data-sx-on' + (d.on ? ' checked' : '') + '><span class="fs-sw" aria-hidden="true"></span><span><b>' + esc(tr('Use my syntax colors')) + '</b><small>' +
        esc(n ? S.i18n.tn(n, '{0} custom color on top of the Code colors theme', '{0} custom colors on top of the Code colors theme') : tr('Nothing changed yet: every color follows the Code colors theme')) + '</small></span></label>' +
      '<div class="field sx-name"><input data-sx-name spellcheck="false" maxlength="60" value="' + esc(d.name) + '" title="' + esc(tr('Name of this set (used as the file name when you export)')) + '"></div>' +
      '<button class="btn" data-sx-act="import"><i class="fa-solid fa-file-import"></i> ' + esc(tr('Import .json')) + '</button>' +
      '<button class="btn" data-sx-act="export"><i class="fa-solid fa-file-export"></i> ' + esc(tr('Export .json')) + '</button>' +
      (n ? '<button class="btn" data-sx-act="reset"><i class="fa-solid fa-rotate-left"></i> ' + esc(tr('Reset all')) + '</button>' : '') +
    '</div>';
    var list = GROUPS.map(function(g){
      return '<h4 class="fs-h">' + esc(tr(g.name)) + '</h4><div class="sx-list">' + TOKENS.filter(function(t){ return t.g === g.id; }).map(function(t){
        var c = d.tokens[t.id] || {}, s = styleOf(t.id), mine = !!d.tokens[t.id];
        var parent = t.from ? tr('Same as {0}', tr(BY[t.from].name).toLowerCase()) : tr('From the Code colors theme');
        return '<div class="sx-row' + (mine ? ' mine' : '') + '" data-sx-id="' + t.id + '">' +
          '<label class="sx-color" title="' + esc(tr('Pick a color')) + '"><input type="color" data-sx-color value="' + colorOf(t.id) + '"><span style="background:' + colorOf(t.id) + '"></span></label>' +
          '<span class="sx-txt"><b>' + esc(tr(t.name)) + '</b><small>' + esc(t.note ? tr(t.note) : '') + (t.note ? ' · ' : '') + esc(c.color ? tr('Custom color') : parent) + '</small></span>' +
          '<code class="sx-ex" style="' + css(t.id) + '">' + esc(t.ex) + '</code>' +
          '<span class="sx-st">' +
            '<button class="sx-b' + (s.bold ? ' on' : '') + '" data-sx-st="bold" title="' + esc(tr('Bold')) + '"><i class="fa-solid fa-bold"></i></button>' +
            '<button class="sx-b' + (s.italic ? ' on' : '') + '" data-sx-st="italic" title="' + esc(tr('Italic')) + '"><i class="fa-solid fa-italic"></i></button>' +
            '<button class="sx-b' + (s.underline ? ' on' : '') + '" data-sx-st="underline" title="' + esc(tr('Underline')) + '"><i class="fa-solid fa-underline"></i></button>' +
            '<button class="sx-b sx-reset" data-sx-reset title="' + esc(tr('Back to the theme color')) + '"' + (mine ? '' : ' disabled') + '><i class="fa-solid fa-rotate-left"></i></button>' +
          '</span></div>';
      }).join('') + '</div>';
    }).join('');
    var note = '<label class="fs-toggle"><input type="checkbox" data-sx-brackets' + (brackets ? ' checked' : '') + '><span class="fs-sw" aria-hidden="true"></span><span><b>' + esc(tr('Colored bracket pairs')) + '</b><small>' + esc(tr('Each pair of ( ) [ ] { } gets its own color. Turn off to use the Brackets color below')) + '</small></span></label>';
    var names = S.settings && S.settings.get('nameColors') !== false;
    note += '<label class="fs-toggle"><input type="checkbox" data-sx-names' + (names ? ' checked' : '') + '><span class="fs-sw" aria-hidden="true"></span><span><b>' + esc(tr('Colors by meaning')) + '</b><small>' + esc(tr('Tell apart local variables, parameters, functions, globals and fields. Turn off for plain keyword and string colors only')) + '</small></span></label>';
    return '<p>' + esc(tr('Pick a color and style for each kind of text in your code. These are saved separately from themes, so changing the Code colors theme keeps them. Anything you do not change follows the theme.')) + '</p>' +
      head + '<div class="sx-body' + (d.on ? '' : ' off') + '">' + preview() + '<div class="fs-toggles sx-brk">' + note + '</div>' + list + '</div>';
  }

  /** <summary>Gắn sự kiện cho tab (el = khung tab, redraw = vẽ lại tab).</summary> */
  function bindPane(el, redraw){
    if (el._sx) return;
    el._sx = true;
    function row(e){ var r = e.target.closest('[data-sx-id]'); return r ? r.dataset.sxId : null; }
    function tok(id){ var d = data(); return d.tokens[id] || (d.tokens[id] = {}); }
    function tidy(id){ var d = data(); if (d.tokens[id] && !Object.keys(d.tokens[id]).length) delete d.tokens[id]; }
    /** <summary>Tô lại mẫu và ô màu mà không vẽ lại cả tab (khi đang kéo chọn màu).</summary> */
    function soft(){
      el.querySelectorAll('[data-sx]').forEach(function(s){ s.setAttribute('style', css(s.dataset.sx)); });
      el.querySelectorAll('[data-sx-id]').forEach(function(r){
        var id = r.dataset.sxId, c = colorOf(id);
        r.querySelector('.sx-ex').setAttribute('style', css(id));
        r.querySelector('.sx-color span').style.background = c;
        var inp = r.querySelector('[data-sx-color]'); if (document.activeElement !== inp) inp.value = c;
      });
    }
    el.addEventListener('input', function(e){
      if (e.target.matches('[data-sx-color]')) { var id = row(e); tok(id).color = e.target.value.toUpperCase(); data().on = true; save(); soft(); }
      else if (e.target.matches('[data-sx-name]')) { data().name = e.target.value.trim() || 'My syntax colors'; S.prefs.set(PREF, data()); }
    });
    el.addEventListener('change', function(e){
      if (e.target.matches('[data-sx-color]')) redraw();
      else if (e.target.matches('[data-sx-on]')) { data().on = e.target.checked; save(); redraw(); }
      else if (e.target.matches('[data-sx-brackets]')) { S.settings.set('bracketPairs', e.target.checked); }
      else if (e.target.matches('[data-sx-names]')) { S.settings.set('nameColors', e.target.checked); }
    });
    el.addEventListener('click', function(e){
      var b = e.target.closest('[data-sx-st]'), r = e.target.closest('[data-sx-reset]'), a = e.target.closest('[data-sx-act]'), id = row(e);
      if (b && id) { var k = b.dataset.sxSt, t = tok(id), def = !!(BY[id].st || {})[k], nv = !styleOf(id)[k]; if (nv === def) delete t[k]; else t[k] = nv; tidy(id); data().on = true; save(); redraw(); }
      else if (r && id) { delete data().tokens[id]; save(); redraw(); }
      else if (a) {
        if (a.dataset.sxAct === 'export') exportJson();
        else if (a.dataset.sxAct === 'import') importJson().then(function(ok){ if (ok) redraw(); });
        else if (a.dataset.sxAct === 'reset') {
          // Bấm 2 lần mới xóa (hộp xác nhận sẽ đóng mất hộp Themes)
          if (!a.dataset.armed) { a.dataset.armed = '1'; a.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i> ' + S.ui.esc(S.i18n.t('Click again to reset')); return; }
          data().tokens = {}; save(); redraw();
        }
      }
    });
  }
  //#endregion

  //#region [Html] Tô màu code ngoài editor (khung xem trước của hộp Đăng ký sự kiện, Tra cứu API...)
  var KW_ID = { local: 'kwLocal', 'function': 'kwFunction', 'return': 'kwReturn', 'break': 'kwReturn', 'goto': 'kwReturn',
    and: 'kwLogic', or: 'kwLogic', not: 'kwLogic', 'true': 'bool', 'false': 'bool', nil: 'nil' };
  var libNames = null;
  function libs(){
    if (libNames) return libNames;
    libNames = Object.create(null);
    if (S.luaLib) {
      S.luaLib.GLOBALS.forEach(function(g){ var m = /^(\w+)/.exec(g[0]); if (m) libNames[m[1]] = 'luaLibFn'; });
      Object.keys(S.luaLib.LIBS).forEach(function(k){ libNames[k] = 'luaLib'; });
    }
    return libNames;
  }
  /** <summary>Thẻ span có màu + kiểu chữ của một loại token (theo theme và phần người dùng tự chỉnh).</summary> */
  function span(id, text){
    var esc = S.ui.esc, s = styleOf(id);
    return '<span style="color:' + colorOf(id) + (s.bold ? ';font-weight:600' : '') + (s.italic ? ';font-style:italic' : '') + (s.underline ? ';text-decoration:underline' : '') + '">' + esc(text) + '</span>';
  }
  function isModule(n){ return /^[A-Z][A-Za-z0-9_]*$/.test(n) && !/^[A-Z0-9_]+$/.test(n); }

  /** <summary>HTML tô màu cho một đoạn code Lua (giữ nguyên khoảng trắng, dùng trong &lt;pre&gt;).</summary> */
  function html(code){
    var esc = S.ui.esc, L = S.luaParse.lex(code), toks = L.tokens.filter(function(t){ return t.t !== 'eof'; });
    var items = toks.map(function(t){ return { s: t.s, e: t.e, t: t }; }).concat(L.comments.map(function(c){ return { s: c.s, e: c.e, c: 1 }; }))
      .sort(function(a, b){ return a.s - b.s; });
    var out = '', at = 0, LB = libs();
    items.forEach(function(it, i){
      if (it.s < at) return;
      out += esc(code.slice(at, it.s));
      var text = code.slice(it.s, it.e), id = 'identifier', t = it.t;
      if (it.c) id = 'comment';
      else if (t.t === 'kw') id = KW_ID[t.v] || 'keyword';
      else if (t.t === 'str') id = 'string';
      else if (t.t === 'num') id = 'number';
      else if (t.t === 'op') id = /^[()[\]{}]$/.test(t.v) ? 'bracket' : /^(,|;|\.|:|\.\.\.)$/.test(t.v) ? 'punct' : 'operator';
      else if (t.t === 'name') {
        var k = toks.indexOf(t), prev = toks[k - 1], prev2 = toks[k - 2], next = toks[k + 1];
        var after = function(v){ return prev && prev.t === 'op' && prev.v === v; };
        if (after(':')) id = prev2 && isModule(prev2.v) ? 'mwMethod' : 'fnCall';
        else if (after('.')) id = prev2 && /^[A-Z0-9_]+$/.test(prev2.v) && prev2.t === 'name' ? 'mwConst' : (next && next.v === '(' ? 'fnCall' : 'field');
        else if (next && next.t === 'op' && (next.v === ':' || next.v === '.') && (isModule(t.v) || /^[A-Z0-9_]+$/.test(t.v))) id = LB[t.v] ? 'luaLib' : 'mwModule';
        else if (LB[t.v]) id = LB[t.v];
        else if (prev && prev.t === 'kw' && prev.v === 'function') id = 'fnDecl';
        else if (next && next.t === 'op' && next.v === '(') id = 'fnCall';
        else id = 'variable';
      }
      out += span(id, text);
      at = it.e;
    });
    return out + esc(code.slice(at));
  }

  /**
   * <summary>HTML tô màu cho tên API trong danh sách: Module:method, Module.Event, ENUM.CONST.</summary>
   * <param name="kind">'event' | 'fn' | 'const'.</param>
   */
  function nameHtml(name, kind){
    var m = /^([A-Za-z_][\w]*)([.:])(.+)$/.exec(name);
    var last = kind === 'event' ? 'mwEvent' : kind === 'const' ? 'mwConst' : 'mwMethod';
    if (!m) return span(kind === 'fn' ? (libs()[name] || 'fnCall') : last, name);
    var head = libs()[m[1]] ? 'luaLib' : 'mwModule';
    if (kind === 'event') return span(head, m[1]) + span('punct', m[2]) + span('mwEvent', m[3]);
    return span(head, m[1]) + span('punct', m[2]) + span(head === 'luaLib' ? 'luaLibFn' : last, m[3]);
  }
  //#endregion

  // Hộp Themes bấm Reset: đọc lại màu đã lưu
  S.prefs.onRevert(function(keys){ if (keys.indexOf(PREF) >= 0) { cur = null; changed(); } });
  S.prefs.draftKeys((function(o){ o[PREF] = { on: true, name: 'My syntax colors', tokens: {} }; return o; })({}));

  S.syntax = {
    TOKENS: TOKENS, GROUPS: GROUPS, LANG: LANG, install: install, rules: rules, colorOf: colorOf, styleOf: styleOf, html: html, nameHtml: nameHtml,
    paneHtml: paneHtml, bindPane: bindPane, exportJson: exportJson, importJson: importJson, importText: importText,
    /** <summary>Dữ liệu để gộp vào file cài đặt chung.</summary> */
    data: function(){ var d = data(); return { format: FORMAT, version: 1, on: d.on, name: d.name, tokens: d.tokens }; },
    /** <summary>Đặt lại toàn bộ (dùng khi nhập file cài đặt chung). Trả false nếu dữ liệu sai.</summary> */
    setData: function(v){ var c = clean(v); if (!c) return false; cur = c; save(); return true; }
  };
})(window.Studio = window.Studio || {});