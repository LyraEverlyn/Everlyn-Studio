/**
 * <summary>
 * [IntelliSense] Hệ thống gợi ý code Lua gắn vào Monaco:
 * - Gợi ý (completion): biến cục bộ thấy được tại con trỏ (đúng phạm vi từ vựng), biến/hàm toàn cục của mọi script cùng phạm vi
 *   Mini World (Creative Tools hoặc từng UI, bỏ script đang tắt), thư viện chuẩn Lua, từ khóa, snippet.
 * - Gợi ý trường sau "." và ":" theo kiểu suy luận được: bảng tự khai báo, bảng có metatable (class), chuỗi (s:upper()), thư viện.
 * - Signature help: tham số của hàm đang gọi, tô đậm tham số hiện tại; hover: kiểu + tài liệu + nơi khai báo.
 * - Biến cục bộ chính xác cho go to definition / find references (S.intellisense.localAt, dùng trong ScopeService.js).
 * Nguồn bên ngoài cắm vào qua S.intellisense.addProvider({ id, globals(), suggest(ctx) }): thư viện chuẩn Lua là provider "lua";
 * API Mini World và ID (khối, vật phẩm, sinh vật) sẽ là provider riêng sau này.
 * Tài liệu hiện theo ngôn ngữ chọn trong Editor settings › Code suggestions (English / Tiếng Việt).
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';
  var P = S.luaParse, T = S.luaTypes;
  var providers = [];

  //#region [Providers]
  /**
   * <summary>Thêm một nguồn gợi ý.</summary>
   * <param name="p">{ id, globals?: () =&gt; [{ name, type, doc, kind, source }], suggest?: (ctx) =&gt; [CompletionItem] }.
   * globals: tên toàn cục kèm kiểu (bảng có fields để gợi ý sau dấu chấm). suggest: gợi ý thêm cho ngữ cảnh đặc biệt
   * (vd tên sự kiện trong chuỗi, ID). ctx = { path, model, position, offset, range, typed, where: 'code'|'string'|'member', an, env }.</param>
   */
  function addProvider(p){ providers = providers.filter(function(x){ return x.id !== p.id; }).concat(p); envCache = {}; }

  addProvider({
    id: 'lua',
    globals: function(){ var g = T.std().globals; return Object.keys(g).map(function(k){ return g[k]; }); }
  });
  //#endregion

  //#region [Analysis] Phân tích tệp (nhớ theo nội dung) và môi trường của phạm vi
  var anCache = {};   // path → { text, an }
  var envCache = {};  // danh sách tệp (đã sắp xếp) → { files, env }

  function analysis(path){
    var text = S.scopes.textOf(path), c = anCache[path];
    if (c && c.text === text) return c.an;
    var an = P.parse(text);
    anCache[path] = { text: text, an: an };
    return an;
  }

  /**
   * <summary>Môi trường kiểu cho tệp: tệp này + các tệp cùng phạm vi đang bật. Dựng lại khi có tệp đổi nội dung.
   * Nhớ theo danh sách tệp (sắp xếp), nên mọi tệp cùng phạm vi dùng chung một môi trường (chẩn đoán cả dự án không phải dựng lại).</summary>
   */
  function envFor(path){
    var paths = [path].concat(S.scopes.peers(path)).sort(), key = paths.join('\n');
    var files = paths.map(function(p){ return { path: p, an: analysis(p) }; }), c = envCache[key];
    if (c && c.files.every(function(f, i){ return f.an === files[i].an; })) return c.env;
    if (Object.keys(envCache).length > 24) envCache = {};
    var env = new T.Env(files, providers);
    envCache[key] = { files: files, env: env };
    return env;
  }
  //#endregion

  //#region [Chain] Đọc ngược biểu thức tại con trỏ: a.b:c().d
  function isOp(t, v){ return t && (t.t === 'op' || t.t === 'kw') && t.v === v; }

  /** <summary>Vị trí dấu mở tương ứng với dấu đóng tại j (đi ngược), -1 nếu không có.</summary> */
  function matchOpen(toks, j, o, c){
    for (var d = 0; j >= 0; j--) {
      if (isOp(toks[j], c)) d++;
      else if (isOp(toks[j], o)) { if (--d === 0) return j; }
    }
    return -1;
  }

  /** <summary>Biến cục bộ (nếu có) mà tên tại offset trỏ tới.</summary> */
  function symFor(an, name, at){
    var s = an.refAt[at];
    if (s && s.name === name) return s;
    var vis = P.visible(an, at);
    for (var i = 0; i < vis.length; i++) if (vis[i].name === name) return vis[i];
    return null;
  }

  /**
   * <summary>Phân tích ngược biểu thức hậu tố kết thúc ở token j.</summary>
   * <returns>{ node, j: chỉ số token ngay trước biểu thức } hoặc null</returns>
   */
  function back(an, j, depth){
    var toks = an.tokens, t = toks[j];
    if (!t || j < 0 || (depth || 0) > 40) return null;
    depth = (depth || 0) + 1;
    if (t.t === 'name') {
      var prev = toks[j - 1];
      if (isOp(prev, '.')) { var b = back(an, j - 2, depth); return b && { node: { op: 'index', obj: b.node, key: t.v, at: t.s }, j: b.j }; }
      if (isOp(prev, ':')) return null;
      return { node: { op: 'name', name: t.v, at: t.s, sym: symFor(an, t.v, t.s) }, j: j - 1 };
    }
    if (t.t === 'str') {
      var pv = toks[j - 1];
      if (pv && (pv.t === 'name' || isOp(pv, ')') || isOp(pv, ']'))) return callBack(an, j - 1, [{ op: 'str', v: t.v }], depth);
      return { node: { op: 'str', v: t.v, at: t.s }, j: j - 1 };
    }
    if (isOp(t, ')')) {
      var m = matchOpen(toks, j, '(', ')');
      if (m < 0) return null;
      var bf = toks[m - 1];
      if (bf && (bf.t === 'name' || isOp(bf, ')') || isOp(bf, ']') || bf.t === 'str') && !isOp(toks[m - 2], 'function') && !(bf.t === 'name' && isOp(toks[m - 2], 'function')))
        return callBack(an, m - 1, argNodes(an, m, j), depth);
      // (biểu thức) trong ngoặc: chỉ hiểu được chuỗi đơn ("abc"):upper()
      var inner = j - m === 2 && toks[m + 1].t === 'str' ? { op: 'str', v: toks[m + 1].v } : { op: 'vararg' };
      return { node: inner, j: m - 1 };
    }
    if (isOp(t, ']')) {
      var mb = matchOpen(toks, j, '[', ']');
      if (mb < 0) return null;
      var ob = back(an, mb - 1, depth);
      var key = j - mb === 2 && toks[mb + 1].t === 'str' ? toks[mb + 1].v : null;
      return ob && { node: { op: 'index', obj: ob.node, key: key, at: t.s }, j: ob.j };
    }
    if (isOp(t, '}')) {
      var mt = matchOpen(toks, j, '{', '}');
      if (mt < 0) return null;
      var bt = toks[mt - 1];
      if (bt && (bt.t === 'name' || isOp(bt, ')'))) return callBack(an, mt - 1, [{ op: 'table', items: [], arr: [] }], depth);
      return { node: { op: 'table', items: [], arr: [] }, j: mt - 1 };
    }
    return null;
  }

  /** <summary>Lời gọi kết thúc ở token j là hàm được gọi (f hoặc obj:m).</summary> */
  function callBack(an, j, args, depth){
    var toks = an.tokens, t = toks[j];
    if (t && t.t === 'name' && isOp(toks[j - 1], ':')) {
      var o = back(an, j - 2, depth);
      return o && { node: { op: 'call', fn: o.node, method: t.v, args: args }, j: o.j };
    }
    var f = back(an, j, depth);
    return f && { node: { op: 'call', fn: f.node, method: null, args: args }, j: f.j };
  }

  /** <summary>Tham số đơn giản của lời gọi (để setmetatable({}, Class) vẫn ra kiểu): chỉ nhận tên và bảng rỗng.</summary> */
  function argNodes(an, open, close){
    var toks = an.tokens, out = [], cur = [];
    for (var i = open + 1, d = 0; i < close; i++) {
      var t = toks[i];
      if (isOp(t, '(') || isOp(t, '{') || isOp(t, '[')) d++;
      if (isOp(t, ')') || isOp(t, '}') || isOp(t, ']')) d--;
      if (d === 0 && isOp(t, ',')) { out.push(cur); cur = []; } else cur.push(i);
    }
    if (cur.length) out.push(cur);
    return out.map(function(ix){
      var last = ix[ix.length - 1], b = back(an, last, 0);
      if (b && b.j === ix[0] - 1) return b.node;
      if (ix.length === 2 && isOp(toks[ix[0]], '{')) return { op: 'table', items: [], arr: [] };
      return { op: 'vararg' };
    });
  }
  //#endregion

  //#region [Helpers]
  function lang(){ return S.settings.get('docsLang') === 'vi' ? 'vi' : 'en'; }
  var L = {
    thisFile: { en: 'this file', vi: 'tệp này' },
    line: { en: 'line', vi: 'dòng' },
    definedIn: { en: 'Defined in', vi: 'Khai báo ở' },
    local: { en: 'local', vi: 'cục bộ' },
    param: { en: 'parameter', vi: 'tham số' },
    global: { en: 'global', vi: 'toàn cục' },
    field: { en: 'field', vi: 'trường' },
    lib: { en: 'Lua standard library', vi: 'Thư viện chuẩn Lua' },
    keyword: { en: 'keyword', vi: 'từ khóa' },
    snippet: { en: 'snippet', vi: 'mẫu code' }
  };
  function tr(k){ return L[k][lang()]; }

  function lineOfOffset(text, at){ var n = 1; for (var i = text.indexOf('\n'); i >= 0 && i < at; i = text.indexOf('\n', i + 1)) n++; return n; }

  /** <summary>Dòng "Khai báo ở tệp:dòng" cho một vị trí trong một tệp.</summary> */
  function where(path, at, cur){
    if (path == null || at == null) return '';
    var text = S.scopes.textOf(path);
    return '*' + tr('definedIn') + ' ' + (path === cur ? tr('thisFile') : '`' + path + '`') + ', ' + tr('line') + ' ' + lineOfOffset(text, at) + '*';
  }

  /** <summary>Dòng code mô tả một ký hiệu, vd "local hp: number", "function Shop:buy(item): boolean".</summary> */
  function signatureLine(prefix, name, t){
    if (t && t.k === 'function') return prefix + 'function ' + name + '(' + T.paramList(t) + ')' + T.retText(t);
    return prefix + name + ': ' + T.show(t);
  }

  function md(code, doc, extra){
    var parts = ['```lua\n' + code + '\n```'];
    var d = T.text(doc);
    if (d) parts.push(d);
    if (extra) parts.push(extra);
    return { value: parts.join('\n\n') };
  }

  function docOf(t, fallback){ return (t && t.k === 'function' && t.doc) || (t && t.doc) || fallback || ''; }

  function kindOf(t, isMethod){
    var K = monaco.languages.CompletionItemKind;
    if (!t) return K.Variable;
    if (t.k === 'function') return isMethod ? K.Method : K.Function;
    if (t.k === 'table') return t.lib ? K.Module : K.Struct;
    return K.Variable;
  }

  function pathOf(model){ return S.scopes.pathOfModel(model); }

  function wordBefore(model, pos){
    var line = model.getLineContent(pos.lineNumber).slice(0, pos.column - 1);
    var m = /[A-Za-z_]\w*$/.exec(line);
    return m ? m[0] : '';
  }
  //#endregion

  //#region [Completion]
  /** <summary>Danh sách gợi ý tại vị trí con trỏ.</summary> */
  function complete(model, pos){
    var path = pathOf(model);
    if (!path) return { suggestions: [] };
    var an = analysis(path), off = model.getOffsetAt(pos), typed = wordBefore(model, pos);
    var range = new monaco.Range(pos.lineNumber, pos.column - typed.length, pos.lineNumber, pos.column);
    var inside = P.inCommentOrString(an, off), env = envFor(path), K = monaco.languages.CompletionItemKind;
    var ctx = { path: path, model: model, position: pos, offset: off, range: range, typed: typed, an: an, env: env, where: inside || 'code' };
    var extra = [];
    providers.forEach(function(p){ if (p.suggest) extra = extra.concat(p.suggest(ctx) || []); });
    if (inside) return { suggestions: extra };

    var toks = an.tokens, k = P.tokenIndex(an, off - typed.length), prev = toks[k - 1];
    // Sau số (1.5) không gợi ý
    if (prev && prev.t === 'num' && prev.e === off - typed.length) return { suggestions: extra.filter(function(x){ return x._afterNum; }) };

    // Sau dấu . hoặc : → trường của biểu thức phía trước
    if (isOp(prev, '.') || isOp(prev, ':')) {
      ctx.where = 'member';
      var colon = prev.v === ':', b = back(an, k - 2, 0);
      if (!b) return { suggestions: extra };
      var bt = env.ev(b.node);
      return { suggestions: extra.concat(callParens(memberItems(env, bt, colon, range, path, { an: an, off: off }), model, pos, an, off - typed.length)) };
    }

    // Đặt tên mới: không gợi ý (trừ "local function")
    if (isOp(prev, 'local')) return { suggestions: [kwItem('function', range)] };
    if (isOp(prev, 'for') || (prev && prev.t === 'name' && isOp(toks[k - 2], 'for')) || isOp(prev, 'goto')) return { suggestions: [] };
    if (paramListAt(an, off - typed.length)) return { suggestions: [] };

    var list = extra.slice(), seen = Object.create(null);
    function add(item){ if (seen[item.label]) return; seen[item.label] = 1; list.push(item); }

    // Biến cục bộ (trong cùng phạm vi từ vựng)
    P.visible(an, off).forEach(function(s){
      if (s.name === typed && s.at === off - typed.length) return; // chính tên đang gõ
      var t = env.symType(s);
      add({
        label: s.name, kind: s.kind === 'localfn' ? K.Function : kindOf(t), insertText: s.name, range: range, _fn: t, _user: true,
        detail: (s.kind === 'param' || s.kind === 'self' ? tr('param') : tr('local')) + ' · ' + T.show(t),
        documentation: md(signatureLine(s.kind === 'param' ? '(' + tr('param') + ') ' : 'local ', s.name, t), (s.doc && s.doc.text) || s.desc || docOf(t)),
        sortText: '0' + s.name
      });
    });

    // Toàn cục do code trong phạm vi khai báo
    env.userGlobals().forEach(function(g){
      var d = g.defs[0];
      if (g.name === typed && g.defs.length === 1 && d.path === path && d.at === off - typed.length) return;
      add({
        label: g.name, kind: kindOf(g.type), insertText: g.name, range: range, _fn: g.type, _user: true,
        detail: tr('global') + ' · ' + (d.path === path ? tr('thisFile') : d.path),
        documentation: md(signatureLine('', g.name, g.type), (d.doc && d.doc.text) || docOf(g.type), where(d.path, d.at, path)),
        sortText: '1' + g.name
      });
    });
    if (isOp(prev, 'function')) return { suggestions: list };

    // Thư viện chuẩn và provider khác
    Object.keys(env.ext).forEach(function(nm){
      var e = env.ext[nm];
      add({
        label: nm, kind: kindOf(e.type), insertText: nm, range: range, _fn: e.type,
        detail: (e.source || '') + ' · ' + T.show(e.type),
        documentation: md(signatureLine('', nm, e.type), e.doc),
        sortText: '2' + nm
      });
    });

    // Từ khóa + snippet
    Object.keys(S.luaLib.KEYWORDS).forEach(function(kw){ add(kwItem(kw, range)); });
    if (S.settings.get('snippets')) S.luaLib.SNIPPETS.forEach(function(sn){
      list.push({
        label: sn.label, kind: K.Snippet, insertText: sn.body, range: range,
        insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
        detail: tr('snippet') + ' · ' + T.text(sn.doc),
        documentation: { value: '```lua\n' + sn.body.replace(/\$\{\d+:([^}]*)\}/g, '$1').replace(/\$\d+/g, '') + '\n```' },
        sortText: '4' + sn.label
      });
    });
    return { suggestions: callParens(list, model, pos, an, off - typed.length) };
  }

  function kwItem(kw, range){
    return {
      label: kw, kind: monaco.languages.CompletionItemKind.Keyword, insertText: kw, range: range,
      detail: tr('keyword'), documentation: T.text(S.luaLib.KEYWORDS[kw]), sortText: '3' + kw
    };
  }

  /** <summary>Gợi ý trường của một kiểu. Sau ":" chỉ hiện hàm và bỏ tham số đầu (self) khi hiển thị chữ ký.</summary> */
  function memberItems(env, t, colon, range, path, ctx){
    var K = monaco.languages.CompletionItemKind;
    // Kiểu có deco(items, ctx) (vd CurEventParam: xếp trường sự kiện hiện tại điền lên đầu)
    var deco = t && t.k === 'table' ? (t.deco || (t.mixins || []).reduce(function(d, m){ return d || m.deco; }, null)) : null;
    var items = env.members(t).filter(function(m){ return !colon || m.type.k === 'function'; }).map(function(m){
      var f = m.field, ft = m.type, owner = t.k === 'string' ? 'string' : (t.name || '');
      var label = ft.k === 'function' ? (owner ? owner + (colon || ft.method ? ':' : '.') : '') + m.name : (owner ? owner + '.' : '') + m.name;
      var code = ft.k === 'function'
        ? 'function ' + label + '(' + T.paramList(ft, colon && !ft.method) + ')' + T.retText(ft)
        : (tr('field') === 'field' ? '(field) ' : '(trường) ') + label + ': ' + T.show(ft);
      return {
        label: m.name, kind: ft.k === 'function' ? (colon || ft.method ? K.Method : K.Function) : ft.k === 'table' ? K.Struct : K.Field,
        insertText: m.name, range: range, _fn: ft, _colon: colon, _user: !!f.path,
        detail: (f.internal ? (tr('field') === 'field' ? 'internal · ' : 'nội bộ · ') : '') + T.show(ft),
        documentation: md(code, (f.doc && (f.doc.text != null ? f.doc.text : f.doc)) || docOf(ft), f.path ? where(f.path, f.at, path) : ''),
        sortText: (m.name.indexOf('__') === 0 ? '9' : f.internal ? '8' : '0') + m.name
      };
    });
    return deco ? deco(items, ctx) : items;
  }

  /**
   * <summary>Chọn một hàm thì chèn luôn ngoặc: name(${1:a}, ${2:b}) với chỗ điền cho tham số bắt buộc, rồi hiện chữ ký.
   * Không thêm khi: tắt trong cài đặt, ngay sau đã có "(", đang khai báo (function A:b), hoặc hàm tự viết đứng làm đối số
   * (thường là truyền hàm xử lý: registerEvent("...", onHit)).</summary>
   */
  function callParens(list, model, pos, an, start){
    if (!S.settings.get('callParens')) return list;
    var line = model.getLineContent(pos.lineNumber), after = line.slice(pos.column - 1), before = line.slice(0, pos.column - 1);
    if (/^\w*\s*\(/.test(after) || /\bfunction\s+[\w.:]*$/.test(before)) return list;
    var toks = an.tokens, prev = toks[P.tokenIndex(an, start) - 1];
    var asArg = (isOp(prev, '(') || isOp(prev, ',')) && !!callAt(an, start);
    list.forEach(function(it){
      var ft = it._fn;
      if (!ft || ft.k !== 'function' || (it._user && asArg)) return;
      var ps = (ft.params || []).slice();
      if (it._colon && !ft.method) ps = ps.slice(1);
      if (!it._colon && ft.method && it._colon !== undefined) ps.unshift({ name: 'self' });
      var req = ps.filter(function(p){ return !p.opt && p.name !== '...'; });
      var esc = function(x){ return String(x).replace(/[$}\\]/g, '\\$&'); };
      var body = req.map(function(p, i){ return '${' + (i + 1) + ':' + esc(p.name) + '}'; }).join(', ');
      if (!req.length && (ps.length || ft.vararg)) body = '$1';
      it.insertText = esc(it.insertText) + '(' + body + ')$0';
      it.insertTextRules = monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet;
      if (ps.length || ft.vararg) it.command = { id: 'editor.action.triggerParameterHints', title: 'Signature' };
    });
    return list;
  }

  /** <summary>Con trỏ đang ở danh sách tham số khi khai báo hàm: function f(a, | ) — đang đặt tên mới.</summary> */
  function paramListAt(an, off){
    var c = callAt(an, off);
    return !!(c && c.decl);
  }
  //#endregion

  //#region [Signature help]
  /**
   * <summary>Lời gọi hàm đang mở chứa vị trí off: tìm ngược dấu "(" chưa đóng, đếm dấu phẩy ở cùng cấp.</summary>
   * <returns>{ open: chỉ số token "(", index: tham số thứ mấy, decl: true nếu là khai báo hàm } hoặc null</returns>
   */
  function callAt(an, off){
    var toks = an.tokens, j = P.tokenIndex(an, off) - 1, depth = 0, commas = 0, STOP = { 'then': 1, 'do': 1, 'end': 1, 'local': 1, 'return': 1, 'if': 1, 'while': 1, 'for': 1, 'repeat': 1, 'until': 1, 'else': 1, 'elseif': 1 };
    for (var n = 0; j >= 0 && n < 4000; j--, n++) {
      var t = toks[j];
      if (t.t === 'kw' && STOP[t.v] && depth === 0) return null;
      if (t.t === 'kw' && t.v === 'function' && depth === 0) return null;
      if (isOp(t, ')') || isOp(t, ']') || isOp(t, '}')) depth++;
      else if (isOp(t, '(') || isOp(t, '[') || isOp(t, '{')) {
        if (depth === 0) {
          if (!isOp(t, '(')) return null;
          var b = toks[j - 1], decl = isOp(b, 'function') || (b && b.t === 'name' && (isOp(toks[j - 2], 'function') || ((isOp(toks[j - 2], '.') || isOp(toks[j - 2], ':')) && declChain(toks, j - 1))));
          return { open: j, index: commas, decl: decl };
        }
        depth--;
      } else if (isOp(t, ',') && depth === 0) commas++;
    }
    return null;
  }

  /** <summary>Tên hàm dạng a.b.c:d đứng sau từ khóa function (khai báo).</summary> */
  function declChain(toks, j){
    while (j >= 0 && toks[j].t === 'name' && (isOp(toks[j - 1], '.') || isOp(toks[j - 1], ':'))) j -= 2;
    return toks[j] && toks[j].t === 'name' && isOp(toks[j - 1], 'function');
  }

  /**
   * <summary>Lời gọi hàm chứa vị trí pos: kiểu hàm, nhãn, danh sách tham số (đã chỉnh theo "." / ":") và tham số thứ mấy.
   * Dùng cho signature help và cho InsertIdView.js (số ở tham số blockid/itemid...).</summary>
   * <param name="inString">true: cho phép vị trí nằm trong chuỗi (bỏ qua kiểm tra chú thích/chuỗi).</param>
   * <returns>{ fnT, label, params, index, colon } hoặc null</returns>
   */
  function callInfo(model, pos, inString){
    var path = pathOf(model);
    if (!path) return null;
    var an = analysis(path), off = model.getOffsetAt(pos);
    if (!inString && P.inCommentOrString(an, off)) return null;
    var c = callAt(an, off);
    if (!c || c.decl) return null;
    var toks = an.tokens, bf = toks[c.open - 1], env = envFor(path), fnT, colon = false, label;
    if (bf && bf.t === 'name' && isOp(toks[c.open - 2], ':')) {
      var o = back(an, c.open - 3, 0);
      if (!o) return null;
      var ot = env.ev(o.node);
      fnT = env.member(ot, bf.v, true).type; colon = true;
      label = (ot.k === 'string' ? 'string' : ot.name || '') + ':' + bf.v;
    } else {
      var b = back(an, c.open - 1, 0);
      if (!b) return null;
      fnT = env.ev(b.node);
      label = b.node.op === 'name' ? b.node.name : b.node.op === 'index' ? (fnT.name || b.node.key) : (fnT.name || 'function');
    }
    if (!fnT || fnT.k !== 'function') return null;
    // Gọi bằng ":" hàm khai báo bằng "." → bỏ tham số đầu; gọi bằng "." hàm khai báo bằng ":" → thêm self
    var params = fnT.params.slice();
    if (colon && !fnT.method) params = params.slice(1);
    if (!colon && fnT.method) params.unshift({ name: 'self', label: '' });
    return { fnT: fnT, label: label, params: params, index: c.index, colon: colon };
  }

  function signature(model, pos){
    var ci = callInfo(model, pos);
    if (!ci) return null;
    var fnT = ci.fnT, params = ci.params, label = ci.label;
    // Tham số ẩn (ignore: ngoài tài liệu chính thức) chỉ hiện khi con trỏ đã gõ tới vị trí của nó
    var firstHidden = -1;
    params.forEach(function(p, i){ if (p.hidden && firstHidden < 0) firstHidden = i; });
    if (firstHidden >= 0 && ci.index < firstHidden) params = params.filter(function(p){ return !p.hidden; });
    var plist = params.map(function(p){ return p.name + (p.opt ? '?' : '') + (p.label ? ': ' + p.label : (p.type && p.type.k !== 'any' ? ': ' + T.show(p.type, 2) : '')); });
    if (fnT.vararg) plist.push('...' + (fnT.varType && fnT.varType !== 'any' ? ': ' + fnT.varType : ''));
    var text = label + '(' + plist.join(', ') + ')' + T.retText(fnT);
    var active = ci.index;
    if (active >= plist.length && fnT.vararg) active = plist.length - 1;
    return {
      value: {
        signatures: [{
          label: text, documentation: { value: T.text(fnT.doc) },
          parameters: plist.map(function(p, i){ return { label: p, documentation: params[i] && params[i].desc ? { value: params[i].desc } : undefined }; })
        }],
        activeSignature: 0, activeParameter: active
      },
      dispose: function(){}
    };
  }
  //#endregion

  //#region [Hover]
  function hover(model, pos){
    var path = pathOf(model);
    if (!path) return null;
    var w = model.getWordAtPosition(pos);
    if (!w) return null;
    var an = analysis(path), at = model.getOffsetAt({ lineNumber: pos.lineNumber, column: w.startColumn });
    if (P.inCommentOrString(an, at + 1)) return null;
    var env = envFor(path), toks = an.tokens, k = P.tokenIndex(an, at), t = toks[k];
    if (!t || t.s !== at) return null;
    var range = new monaco.Range(pos.lineNumber, w.startColumn, pos.lineNumber, w.endColumn);
    if (t.t === 'kw') return { range: range, contents: [md(t.v + '  -- ' + tr('keyword'), S.luaLib.KEYWORDS[t.v])] };
    if (t.t !== 'name') return null;

    // Biến cục bộ (khai báo hoặc chỗ dùng)
    var s = an.refAt[at];
    if (s && s.name === t.v && !isOp(toks[k - 1], '.') && !isOp(toks[k - 1], ':')) {
      var st = env.symType(s), pre = s.kind === 'param' || s.kind === 'self' ? '(' + tr('param') + ') ' : 'local ';
      return { range: range, contents: [md(signatureLine(pre, s.name, st), (s.doc && s.doc.text) || s.desc || docOf(st), where(path, s.at, path))] };
    }

    // Phương thức sau ":" (obj:method)
    if (isOp(toks[k - 1], ':')) {
      var o = back(an, k - 2, 0);
      if (!o) return null;
      var ot = env.ev(o.node), mm = env.member(ot, t.v, true);
      if (!mm.field) return null;
      var owner = ot.k === 'string' ? 'string' : ot.name || '';
      var code = mm.type.k === 'function' ? 'function ' + owner + ':' + t.v + '(' + T.paramList(mm.type, !mm.type.method) + ')' + T.retText(mm.type) : signatureLine('', owner + ':' + t.v, mm.type);
      return { range: range, contents: [md(code, fieldDoc(mm.field, mm.type), mm.field.path ? where(mm.field.path, mm.field.at, path) : '')] };
    }

    var b = back(an, k, 0);
    if (!b) return null;
    if (b.node.op === 'name') {
      var nm = t.v, defs = env.defs[nm], gt = env.globalType(nm);
      if (defs) return { range: range, contents: [md(signatureLine('', nm, gt), (defs[0].doc && defs[0].doc.text) || docOf(gt), where(defs[0].path, defs[0].at, path))] };
      var e = env.ext[nm];
      if (e) return { range: range, contents: [md(signatureLine('', nm, e.type), e.doc, '*' + (e.source === 'Lua' ? tr('lib') : e.source) + '*')] };
      return null;
    }
    if (b.node.op === 'index') {
      var objT = env.ev(b.node.obj), m = env.member(objT, t.v, false);
      if (!m.field) return null;
      var full = (objT.name ? objT.name + '.' : '') + t.v;
      var line = m.type.k === 'function' ? signatureLine('', full, m.type) : signatureLine((lang() === 'vi' ? '(trường) ' : '(field) '), full, m.type);
      return { range: range, contents: [md(line, fieldDoc(m.field, m.type), m.field.path ? where(m.field.path, m.field.at, path) : '')] };
    }
    return null;
  }

  function fieldDoc(f, t){ return (f.doc && (f.doc.text != null ? f.doc.text : f.doc)) || docOf(t); }
  //#endregion

  //#region [Locals] Dùng cho go to definition / find references
  /**
   * <summary>Biến cục bộ tại vị trí (khai báo hoặc chỗ dùng), theo đúng phạm vi từ vựng.</summary>
   * <returns>{ sym, at: [vị trí khai báo], refs: [mọi chỗ dùng] } hoặc null nếu là tên toàn cục/trường.</returns>
   */
  function localAt(path, off){
    var an = analysis(path), k = P.tokenIndex(an, off), t = an.tokens[k];
    if (!t || t.s !== off) { t = an.tokens[k - 1]; if (!t || off > t.e) return null; }
    if (t.t !== 'name') return null;
    var s = an.refAt[t.s];
    if (!s || s.name !== t.v) return null;
    if (isOp(an.tokens[an.tokens.indexOf(t) - 1], '.') || isOp(an.tokens[an.tokens.indexOf(t) - 1], ':')) return null;
    return { sym: s, decl: s.implicit ? null : s.at, refs: (s.implicit ? [] : [s.at]).concat(s.refs) };
  }
  //#endregion

  //#region [Install]
  var installed = false;
  /** <summary>Đăng ký provider với Monaco (một lần, sau khi Monaco đã nạp).</summary> */
  function install(){
    if (installed) return;
    installed = true;
    function safe(fn, dflt){ return function(){ try { return fn.apply(null, arguments); } catch (e) { console.warn('[intellisense]', e); return dflt; } }; }
    monaco.languages.registerCompletionItemProvider('lua', {
      triggerCharacters: ['.', ':', '"', "'"],
      provideCompletionItems: safe(complete, { suggestions: [] })
    });
    monaco.languages.registerSignatureHelpProvider('lua', {
      signatureHelpTriggerCharacters: ['(', ','],
      signatureHelpRetriggerCharacters: [','],
      provideSignatureHelp: safe(signature, null)
    });
    monaco.languages.registerHoverProvider('lua', { provideHover: safe(hover, null) });
  }
  //#endregion

  S.intellisense = {
    install: install, addProvider: addProvider, analysis: analysis, envFor: envFor, localAt: localAt, callInfo: callInfo,
    /** <summary>Xóa bộ nhớ đệm (khi đóng/mở dự án hoặc bật/tắt script).</summary> */
    reset: function(){ anCache = {}; envCache = {}; },
    // Lộ ra để kiểm thử
    _complete: complete, _signature: signature, _hover: hover
  };
})(window.Studio = window.Studio || {});
