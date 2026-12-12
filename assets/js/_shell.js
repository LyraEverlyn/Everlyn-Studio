/**
 * <summary>
 * [Shell] Khung editor kiểu VS Code: thanh menu, thanh activity, Explorer (cây tệp, kéo thả, menu chuột phải),
 * tìm trong dự án, tab tệp và Monaco Editor (nạp lười từ CDN ở lần mở đầu tiên).
 * Bản này mới có một nhóm editor; chia màn hình, gợi ý API Mini World, go to definition, references,
 * cảnh báo biến không dùng và theo dõi kiểu sẽ thêm ở các bước sau.
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';
  var esc = S.ui.esc, W = S.Workspace;
  var MONACO = 'https://cdnjs.cloudflare.com/ajax/libs/monaco-editor/0.52.2/min/vs';
  var $ = function(id){ return document.getElementById(id); };
  var treeEl = $('tree'), tabsEl = $('tabs'), host = $('editorHost'), wsEl = document.querySelector('.workspace');
  var sidebar = $('sidebar');

  // Trạng thái của dự án đang mở
  var ws = null, editor = null, monacoP = null;
  var models = {};        // path → { model, saved: alternativeVersionId lúc lưu, view: trạng thái cuộn/con trỏ }
  var tabs = [], active = null, selected = null, open = {}; // open: thư mục đang mở rộng trong cây
  var view = 'explorer';

  //#region [Monaco]
  /** <summary>Đọc một biến màu trong theme (CSS) để Monaco dùng cùng bảng màu.</summary> */
  function cssVar(n){ return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }

  /** <summary>Dựng (lại) theme Monaco 'studio' từ các biến --ed-* của theme đang dùng.</summary> */
  function defineTheme(){
    var h = function(n){ return cssVar(n).replace('#', ''); };
    monaco.editor.defineTheme('studio', {
      base: cssVar('--ed-base') === 'light' ? 'vs' : 'vs-dark', inherit: true,
      rules: [
        { token: 'comment', foreground: h('--ed-comment'), fontStyle: 'italic' },
        { token: 'keyword', foreground: h('--ed-keyword') },
        { token: 'string', foreground: h('--ed-string') },
        { token: 'number', foreground: h('--ed-number') },
        { token: 'delimiter', foreground: h('--ed-op') },
        { token: 'identifier', foreground: h('--ed-fg') }
      ],
      colors: {
        'editor.background': cssVar('--ed-bg'), 'editor.foreground': cssVar('--ed-fg'),
        'editor.lineHighlightBackground': cssVar('--ed-line'), 'editor.selectionBackground': cssVar('--ed-sel'),
        'editorLineNumber.foreground': cssVar('--ed-gutter'), 'editorLineNumber.activeForeground': cssVar('--ed-gutter-on'),
        'editorCursor.foreground': cssVar('--ed-cursor'), 'editorWidget.background': cssVar('--panel'),
        'editorWidget.border': cssVar('--line'), 'input.background': cssVar('--input'), 'focusBorder': cssVar('--lav-d')
      }
    });
    monaco.editor.setTheme('studio');
  }
  // Đổi theme trong hộp Appearance: dựng lại màu Monaco khi CSS mới đã nạp
  document.addEventListener('studio-theme', function(){ if (window.monaco && editor) defineTheme(); });

  /** <summary>Nạp Monaco một lần, định nghĩa theme theo biến --ed-* và tạo editor.</summary> */
  function loadMonaco(){
    if (monacoP) return monacoP;
    monacoP = new Promise(function(res, rej){
      if (!window.require || !require.config) { rej(new Error('Monaco loader is not available (offline?)')); return; }
      require.config({ paths: { vs: MONACO } });
      require(['vs/editor/editor.main'], function(){
        defineTheme();
        editor = monaco.editor.create(host, {
          theme: 'studio', automaticLayout: true, fontSize: 14, tabSize: 4, insertSpaces: true,
          fontFamily: "'Cascadia Code', Consolas, 'Courier New', monospace", fontLigatures: true,
          minimap: { enabled: S.prefs.get('minimap', true) }, wordWrap: S.prefs.get('wrap', 'off'),
          renderWhitespace: 'selection', smoothScrolling: true, cursorBlinking: 'smooth', bracketPairColorization: { enabled: true },
          model: null
        });
        editor.onDidChangeCursorPosition(function(e){ $('stPos').textContent = 'Ln ' + e.position.lineNumber + ', Col ' + e.position.column; });
        res(editor);
      }, function(e){ monacoP = null; rej(e); });
    });
    return monacoP;
  }

  /** <summary>Lấy (hoặc tạo) model Monaco cho một tệp.</summary> */
  function modelOf(path){
    if (models[path]) return models[path];
    var lang = /\.lua$/i.test(path) ? 'lua' : /\.(json|mwproj)$/i.test(path) ? 'json' : /\.md$/i.test(path) ? 'markdown' : 'plaintext';
    var m = monaco.editor.createModel(ws.files[path] || '', lang, monaco.Uri.from({ scheme: 'file', path: '/' + path }));
    var entry = models[path] = { model: m, saved: m.getAlternativeVersionId(), view: null };
    m.onDidChangeContent(function(){ markDirty(path); });
    return entry;
  }

  function isDirty(path){ var e = models[path]; return !!e && e.model.getAlternativeVersionId() !== e.saved; }
  function anyDirty(){ return tabs.some(isDirty); }

  /** <summary>Cập nhật dấu "chưa lưu" trên tab và cây mà không vẽ lại toàn bộ.</summary> */
  function markDirty(path){
    var d = isDirty(path);
    tabsEl.querySelectorAll('.tab').forEach(function(t){ if (t.dataset.p === path) t.classList.toggle('dirty', d); });
    treeEl.querySelectorAll('.tr-row').forEach(function(r){ if (r.dataset.p === path) r.classList.toggle('dirty', d); });
  }
  //#endregion

  //#region [Tabs]
  /** <summary>Mở tệp trong tab (tạo tab nếu chưa có) và đưa lên editor.</summary> */
  async function openFile(path, line){
    if (!(path in ws.files)) return;
    try { await loadMonaco(); } catch(e) { S.ui.toast('Could not load the code editor. Check the internet connection and reload.', 'err'); return; }
    if (tabs.indexOf(path) < 0) tabs.push(path);
    if (active && models[active]) models[active].view = editor.saveViewState();
    active = path; selected = path;
    var e = modelOf(path);
    editor.setModel(e.model);
    if (e.view) editor.restoreViewState(e.view);
    if (line) { editor.revealLineInCenter(line); editor.setPosition({ lineNumber: line, column: 1 }); }
    revealInTree(path);
    renderTabs(); renderTree();
    editor.focus();
  }

  /** <summary>Đóng tab. Hỏi lưu nếu tệp chưa lưu.</summary> */
  async function closeTab(path){
    if (isDirty(path)) {
      var v = await S.ui.dialog({ title: 'Save changes to ' + W.baseOf(path) + '?', html: '<p>Your changes will be lost if you don\'t save them.</p>', ok: 'Save', extra: { x: 'discard', label: 'Don\'t save' } });
      if (!v) return false;
      if (v !== 'discard' && !await save(path)) return false;
    }
    var i = tabs.indexOf(path);
    if (i < 0) return true;
    tabs.splice(i, 1);
    if (models[path]) { models[path].model.dispose(); delete models[path]; }
    if (active === path) {
      active = null;
      var next = tabs[Math.min(i, tabs.length - 1)];
      if (next) return openFile(next).then(function(){ return true; });
      if (editor) editor.setModel(null);
      $('stPos').textContent = '';
    }
    renderTabs(); renderTree();
    return true;
  }

  function renderTabs(){
    wsEl.classList.toggle('has-tab', !!active);
    tabsEl.innerHTML = tabs.map(function(p){
      var fi = S.ui.fileIcon(p);
      return '<div class="tab' + (p === active ? ' on' : '') + (isDirty(p) ? ' dirty' : '') + '" role="tab" draggable="true" data-p="' + esc(p) + '" title="' + esc(p) + '">' +
        '<i class="ic ' + fi.cls + ' ' + fi.ic + '"></i><span class="nm">' + esc(W.baseOf(p)) + '</span>' +
        '<button class="icon-btn x" data-close title="Close (Ctrl+W)"><i class="fa-solid fa-xmark"></i></button></div>';
    }).join('');
    var on = tabsEl.querySelector('.tab.on');
    if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  tabsEl.addEventListener('click', function(e){
    var t = e.target.closest('.tab');
    if (!t) return;
    if (e.target.closest('[data-close]')) closeTab(t.dataset.p); else openFile(t.dataset.p);
  });
  tabsEl.addEventListener('auxclick', function(e){ var t = e.target.closest('.tab'); if (t && e.button === 1) closeTab(t.dataset.p); });
  tabsEl.addEventListener('contextmenu', function(e){
    var t = e.target.closest('.tab');
    if (!t) return;
    e.preventDefault();
    var p = t.dataset.p;
    S.ui.menu(e.clientX, e.clientY, [
      { label: 'Close', kbd: 'Ctrl+W', icon: 'fa-solid fa-xmark', run: function(){ closeTab(p); } },
      { label: 'Close others', icon: '', run: function(){ closeMany(tabs.filter(function(x){ return x !== p; })); } },
      { label: 'Close all', icon: '', run: function(){ closeMany(tabs.slice()); } },
      '-',
      { label: 'Reveal in Explorer', icon: 'fa-regular fa-copy', run: function(){ setView('explorer', true); revealInTree(p); selected = p; renderTree(); } },
      { label: 'Copy path', icon: 'fa-regular fa-clipboard', run: function(){ copy(p); } }
    ]);
  });
  // Kéo tab để đổi thứ tự
  var dragTab = null;
  tabsEl.addEventListener('dragstart', function(e){ var t = e.target.closest('.tab'); if (t) { dragTab = t.dataset.p; e.dataTransfer.effectAllowed = 'move'; } });
  tabsEl.addEventListener('dragover', function(e){ if (dragTab) e.preventDefault(); });
  tabsEl.addEventListener('drop', function(e){
    var t = e.target.closest('.tab');
    if (!dragTab || !t || t.dataset.p === dragTab) { dragTab = null; return; }
    e.preventDefault();
    tabs.splice(tabs.indexOf(dragTab), 1);
    tabs.splice(tabs.indexOf(t.dataset.p) + (e.offsetX > t.offsetWidth / 2 ? 1 : 0), 0, dragTab);
    dragTab = null; renderTabs();
  });

  async function closeMany(list){ for (var p of list) if (!await closeTab(p)) return false; return true; }
  //#endregion

  //#region [Save]
  /** <summary>Lưu một tệp. Trả true khi thành công.</summary> */
  async function save(path){
    path = path || active;
    if (!path || !models[path]) return false;
    var e = models[path], ver = e.model.getAlternativeVersionId();
    try {
      await ws.write(path, e.model.getValue());
      e.saved = ver; markDirty(path);
      return true;
    } catch(err) {
      console.error(err);
      S.ui.toast('Could not save ' + W.baseOf(path) + ': ' + (err.message || err), 'err');
      return false;
    }
  }

  async function saveAll(){
    var n = 0;
    for (var p of tabs) if (isDirty(p) && await save(p)) n++;
    if (n) S.ui.toast('Saved ' + n + ' file' + (n > 1 ? 's' : '') + '.', 'ok');
  }
  //#endregion

  //#region [Tree]
  /** <summary>Dựng cây thư mục từ danh sách tệp + thư mục của workspace.</summary> */
  function buildTree(){
    var root = { dirs: {}, files: [] };
    function dirNode(path){
      var node = root;
      if (!path) return node;
      path.split('/').forEach(function(part, i, arr){
        var p = arr.slice(0, i + 1).join('/');
        node = node.dirs[part] = node.dirs[part] || { path: p, dirs: {}, files: [] };
      });
      return node;
    }
    Object.keys(ws.dirs).forEach(dirNode);
    Object.keys(ws.files).forEach(function(p){ dirNode(W.parentOf(p)).files.push(p); });
    return root;
  }

  function renderTree(){
    if (!ws) {
      treeEl.innerHTML = '<div class="tr-empty">You have not yet opened a folder.<br>' +
        '<button class="btn btn-primary" data-act="open-folder">Open folder</button> <button class="btn" data-act="new-project">New project</button></div>';
      return;
    }
    var html = '';
    (function walk(node, depth){
      Object.keys(node.dirs).sort(cmp).forEach(function(name){
        var d = node.dirs[name], isOpen = !!open[d.path];
        html += '<button class="tr-row' + (isOpen ? '' : ' shut') + (selected === d.path ? ' sel' : '') + '" role="treeitem" aria-expanded="' + isOpen + '" draggable="true" data-p="' + esc(d.path) + '" data-dir style="--d:' + depth + '">' +
          '<i class="chev fa-solid fa-chevron-down"></i><i class="ic dir fa-' + (isOpen ? 'regular fa-folder-open' : 'regular fa-folder') + '"></i><span class="nm">' + esc(name) + '</span></button>';
        if (isOpen) walk(d, depth + 1);
      });
      node.files.sort(function(a, b){ return cmp(W.baseOf(a), W.baseOf(b)); }).forEach(function(p){
        var fi = S.ui.fileIcon(p);
        html += '<button class="tr-row' + (selected === p ? ' sel' : '') + (isDirty(p) ? ' dirty' : '') + '" role="treeitem" draggable="true" data-p="' + esc(p) + '" style="--d:' + depth + '">' +
          '<i class="chev"></i><i class="ic ' + fi.cls + ' ' + fi.ic + '"></i><span class="nm">' + esc(W.baseOf(p)) + '</span></button>';
      });
    })(buildTree(), 0);
    treeEl.innerHTML = html || '<div class="tr-empty">This project has no scripts yet.<br><button class="btn btn-primary" data-cmd="new-file">New script</button></div>';
  }

  function cmp(a, b){ return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }); }

  /** <summary>Mở rộng các thư mục cha để thấy tệp.</summary> */
  function revealInTree(path){ for (var d = W.parentOf(path); d; d = W.parentOf(d)) open[d] = 1; }

  /** <summary>Thư mục đích khi tạo mới: thư mục đang chọn, hoặc thư mục chứa tệp đang chọn.</summary> */
  function targetDir(){
    if (!selected) return '';
    return ws.dirs[selected] ? selected : W.parentOf(selected);
  }

  /** <summary>Kiểm tra tên tệp/thư mục hợp lệ và không trùng.</summary> */
  function nameError(dir, name, self){
    if (!name) return 'Please enter a name.';
    if (/[\\:*?"<>|]/.test(name) || /^\/|\/$|\/\//.test(name) || name.split('/').some(function(p){ return p === '.' || p === '..'; })) return 'This name is not valid.';
    var p = (dir ? dir + '/' : '') + name;
    if (p !== self && ws.exists(p)) return 'A file or folder “' + name + '” already exists here.';
    return '';
  }

  async function newFile(){
    if (!ws) return S.actions.newScript();
    if (ws.single) { S.ui.toast('A single opened file has no folder. Open a folder to add scripts.'); return; }
    var dir = targetDir();
    var name = await S.ui.prompt('New script', 'File name' + (dir ? ' in ' + dir + '/' : ''), 'script.lua', function(v){
      if (v && !/\.[a-z0-9]+$/i.test(v)) v += '.lua';
      return nameError(dir, v);
    });
    if (!name) return;
    if (!/\.[a-z0-9]+$/i.test(name)) name += '.lua';
    var p = (dir ? dir + '/' : '') + name;
    try {
      if (W.parentOf(p)) await ws.mkdir(W.parentOf(p));
      await ws.write(p, '');
    } catch(e) { S.ui.toast('Could not create ' + name + ': ' + e.message, 'err'); return; }
    revealInTree(p); openFile(p);
  }

  async function newFolder(){
    if (!ws || ws.single) { S.ui.toast('Open a folder or a project to add folders.'); return; }
    var dir = targetDir();
    var name = await S.ui.prompt('New folder', 'Folder name' + (dir ? ' in ' + dir + '/' : ''), '', function(v){ return nameError(dir, v); });
    if (!name) return;
    var p = (dir ? dir + '/' : '') + name;
    try { await ws.mkdir(p); } catch(e) { S.ui.toast('Could not create the folder: ' + e.message, 'err'); return; }
    open[p] = 1; selected = p; renderTree();
  }

  async function renameEntry(path){
    if (ws.single) { S.ui.toast('Rename the file on your computer, then open it again.'); return; }
    var dir = W.parentOf(path);
    var name = await S.ui.prompt('Rename', 'New name', W.baseOf(path), function(v){ return nameError(dir, v, path); });
    if (!name || name === W.baseOf(path)) return;
    moveEntry(path, (dir ? dir + '/' : '') + name);
  }

  /** <summary>Đổi tên/di chuyển, giữ nguyên tab và nội dung chưa lưu.</summary> */
  async function moveEntry(from, to){
    if (to === from || to.indexOf(from + '/') === 0) return;
    if (ws.exists(to)) { S.ui.toast('“' + W.baseOf(to) + '” already exists there.', 'err'); return; }
    var moved;
    try { moved = await ws.rename(from, to); } catch(e) { S.ui.toast('Could not move ' + W.baseOf(from) + ': ' + e.message, 'err'); return; }
    Object.keys(moved).forEach(function(o){
      var n = moved[o], i = tabs.indexOf(o);
      if (!models[o]) return;
      // Model của Monaco gắn với URI cũ: tạo model mới cho đường dẫn mới, chép nội dung chưa lưu
      var old = models[o], text = old.model.getValue(), dirty = isDirty(o), wasActive = active === o;
      if (wasActive) old.view = editor.saveViewState();
      delete models[o];
      var e = modelOf(n);
      if (dirty) e.model.setValue(text);
      e.view = old.view;
      if (wasActive) { active = n; editor.setModel(e.model); if (e.view) editor.restoreViewState(e.view); }
      old.model.dispose();
      if (i >= 0) tabs[i] = n;
    });
    if (open[from]) { delete open[from]; open[to] = 1; }
    selected = to; revealInTree(to);
    renderTabs(); renderTree();
  }

  async function deleteEntry(path){
    var isDir = !!ws.dirs[path];
    if (ws.single) { S.ui.toast('Delete the file on your computer instead.'); return; }
    var ok = await S.ui.confirm('Delete “' + W.baseOf(path) + '”?', isDir ? 'The folder and everything in it will be deleted.' : 'This file will be deleted.' + (ws.mode === 'disk' ? ' This cannot be undone.' : ''), 'Delete');
    if (!ok) return;
    try { await ws.remove(path); } catch(e) { S.ui.toast('Could not delete: ' + e.message, 'err'); return; }
    tabs.filter(function(p){ return p === path || p.indexOf(path + '/') === 0; }).forEach(function(p){
      if (models[p]) models[p].saved = models[p].model.getAlternativeVersionId(); // không hỏi lưu tệp đã xóa
      closeTab(p);
    });
    if (selected === path) selected = null;
    renderTree();
  }

  function copy(text){ if (navigator.clipboard) navigator.clipboard.writeText(text).then(function(){ S.ui.toast('Path copied.'); }); }

  treeEl.addEventListener('click', function(e){
    var r = e.target.closest('.tr-row');
    if (!r) return;
    var p = r.dataset.p;
    selected = p;
    if ('dir' in r.dataset) { open[p] ? delete open[p] : (open[p] = 1); renderTree(); }
    else openFile(p);
  });

  treeEl.addEventListener('contextmenu', function(e){
    if (!ws) return;
    e.preventDefault();
    var r = e.target.closest('.tr-row'), p = r ? r.dataset.p : null;
    selected = p; renderTree();
    var items = [
      { label: 'New script…', icon: 'fa-regular fa-file', kbd: 'Alt+N', run: newFile },
      { label: 'New folder…', icon: 'fa-regular fa-folder', run: newFolder }
    ];
    if (p) items.push('-',
      { label: 'Rename…', icon: 'fa-solid fa-i-cursor', kbd: 'F2', run: function(){ renameEntry(p); } },
      { label: 'Delete', icon: 'fa-regular fa-trash-can', kbd: 'Del', danger: true, run: function(){ deleteEntry(p); } },
      '-',
      { label: 'Copy path', icon: 'fa-regular fa-clipboard', run: function(){ copy(p); } });
    S.ui.menu(e.clientX, e.clientY, items);
  });

  treeEl.addEventListener('keydown', function(e){
    var r = e.target.closest('.tr-row');
    if (!r) return;
    var rows = [].slice.call(treeEl.querySelectorAll('.tr-row')), i = rows.indexOf(r), p = r.dataset.p;
    if (e.key === 'ArrowDown' && rows[i + 1]) { e.preventDefault(); rows[i + 1].focus(); selected = rows[i + 1].dataset.p; }
    else if (e.key === 'ArrowUp' && rows[i - 1]) { e.preventDefault(); rows[i - 1].focus(); selected = rows[i - 1].dataset.p; }
    else if (e.key === 'F2') { e.preventDefault(); renameEntry(p); }
    else if (e.key === 'Delete') { e.preventDefault(); deleteEntry(p); }
    else return;
    treeEl.querySelectorAll('.tr-row.sel').forEach(function(x){ x.classList.remove('sel'); });
    document.activeElement.classList.add('sel');
  });

  // Kéo thả tệp/thư mục vào thư mục khác (thả vào chỗ trống = thư mục gốc)
  var dragPath = null;
  treeEl.addEventListener('dragstart', function(e){ var r = e.target.closest('.tr-row'); if (r && !ws.single) { dragPath = r.dataset.p; e.dataTransfer.effectAllowed = 'move'; } });
  treeEl.addEventListener('dragover', function(e){
    if (!dragPath) return;
    e.preventDefault();
    treeEl.querySelectorAll('.drop').forEach(function(x){ x.classList.remove('drop'); });
    var r = e.target.closest('.tr-row[data-dir]');
    if (r) r.classList.add('drop');
  });
  treeEl.addEventListener('dragleave', function(e){ if (!treeEl.contains(e.relatedTarget)) treeEl.querySelectorAll('.drop').forEach(function(x){ x.classList.remove('drop'); }); });
  treeEl.addEventListener('drop', function(e){
    if (!dragPath) return;
    e.preventDefault();
    var r = e.target.closest('.tr-row'), dir = r ? ('dir' in r.dataset ? r.dataset.p : W.parentOf(r.dataset.p)) : '';
    var from = dragPath; dragPath = null;
    treeEl.querySelectorAll('.drop').forEach(function(x){ x.classList.remove('drop'); });
    if (W.parentOf(from) !== dir) moveEntry(from, (dir ? dir + '/' : '') + W.baseOf(from));
  });
  treeEl.addEventListener('dragend', function(){ dragPath = null; });
  //#endregion

  //#region [Search] Tìm trong dự án
  var findInput = $('findInput'), findResults = $('findResults'), findTimer;

  function runFind(){
    var q = findInput.value;
    if (!ws || q.length < 2) { findResults.innerHTML = ''; return; }
    var low = q.toLowerCase(), html = '', total = 0;
    Object.keys(ws.files).sort(cmp).forEach(function(p){
      var text = models[p] ? models[p].model.getValue() : ws.files[p], hits = '';
      text.split('\n').forEach(function(line, i){
        if (total >= 500 || line.toLowerCase().indexOf(low) < 0) return;
        total++;
        hits += '<button class="fr-hit" data-p="' + esc(p) + '" data-l="' + (i + 1) + '"><b>' + (i + 1) + '</b>' + esc(line.trim().slice(0, 160)) + '</button>';
      });
      if (hits) html += '<div class="fr-file">' + esc(p) + '</div>' + hits;
    });
    findResults.innerHTML = html || '<p class="tr-empty">No results.</p>';
  }
  findInput.addEventListener('input', function(){ clearTimeout(findTimer); findTimer = setTimeout(runFind, 150); });
  findResults.addEventListener('click', function(e){ var h = e.target.closest('.fr-hit'); if (h) openFile(h.dataset.p, +h.dataset.l); });
  //#endregion

  //#region [Views] Explorer / Search, sidebar
  /** <summary>Chuyển view của sidebar. Bấm lại view đang mở thì ẩn sidebar (trừ khi force).</summary> */
  function setView(v, force){
    if (!force && view === v && !sidebar.classList.contains('closed')) { sidebar.classList.add('closed'); markView(null); return; }
    view = v;
    sidebar.classList.remove('closed');
    $('sbTitle').textContent = v === 'search' ? 'Search' : 'Explorer';
    $('sbSearch').hidden = v !== 'search';
    treeEl.hidden = $('sbProject').hidden = v === 'search';
    document.querySelector('.sb-acts').hidden = v === 'search';
    markView(v);
    if (v === 'search') { findInput.focus(); findInput.select(); runFind(); }
  }
  function markView(v){ document.querySelectorAll('.ac-item[data-view]').forEach(function(b){ b.classList.toggle('on', b.dataset.view === v); }); }
  function toggleSidebar(){ var c = sidebar.classList.toggle('closed'); markView(c ? null : view); }

  // Kéo thanh resizer để đổi độ rộng sidebar
  (function(){
    var rz = $('sbResizer'), w = S.prefs.get('sbWidth', 0);
    if (w) sidebar.style.setProperty('--sb-w', w + 'px');
    rz.addEventListener('pointerdown', function(e){
      e.preventDefault(); rz.setPointerCapture(e.pointerId); rz.classList.add('drag');
      var x0 = e.clientX, w0 = sidebar.offsetWidth;
      rz.onpointermove = function(ev){ sidebar.style.setProperty('--sb-w', Math.max(170, w0 + ev.clientX - x0) + 'px'); };
      rz.onpointerup = function(){ rz.onpointermove = rz.onpointerup = null; rz.classList.remove('drag'); S.prefs.set('sbWidth', sidebar.offsetWidth); };
    });
  })();
  //#endregion

  //#region [Menubar]
  function editorAction(id){ return function(){ if (editor && active) { editor.focus(); editor.trigger('menu', id, null); } }; }
  var MENUS = {
    file: function(){ return [
      { label: 'New project…', icon: 'fa-solid fa-cube', run: function(){ leave().then(function(ok){ if (ok) S.actions.newProject(); }); } },
      { label: 'New script…', icon: 'fa-regular fa-file-code', kbd: 'Alt+N', run: newFile },
      '-',
      { label: 'Open project or folder…', icon: 'fa-regular fa-folder-open', run: function(){ leave().then(function(ok){ if (ok) S.actions.openFolder(); }); } },
      { label: 'Open Lua file…', icon: 'fa-solid fa-moon', run: function(){ leave().then(function(ok){ if (ok) S.actions.openFile(); }); } },
      { label: 'Import .mwproj…', icon: 'fa-solid fa-file-import', run: function(){ leave().then(function(ok){ if (ok) S.actions.importProject(); }); } },
      '-',
      { label: 'Save', icon: 'fa-regular fa-floppy-disk', kbd: 'Ctrl+S', run: function(){ save(); } },
      { label: 'Save all', icon: '', kbd: 'Ctrl+Alt+S', run: saveAll },
      { label: 'Export project (.mwproj)', icon: 'fa-solid fa-file-export', run: function(){ if (ws) S.actions.exportProject(ws); } },
      '-',
      { label: 'Close editor', icon: 'fa-solid fa-xmark', kbd: 'Ctrl+W', run: function(){ if (active) closeTab(active); } },
      { label: 'Close project', icon: 'fa-solid fa-house', kbd: 'Ctrl+Shift+H', run: home }
    ]; },
    edit: function(){ return [
      { label: 'Undo', icon: 'fa-solid fa-rotate-left', kbd: 'Ctrl+Z', run: editorAction('undo') },
      { label: 'Redo', icon: 'fa-solid fa-rotate-right', kbd: 'Ctrl+Y', run: editorAction('redo') },
      '-',
      { label: 'Find', icon: 'fa-solid fa-magnifying-glass', kbd: 'Ctrl+F', run: editorAction('actions.find') },
      { label: 'Replace', icon: 'fa-solid fa-right-left', kbd: 'Ctrl+H', run: editorAction('editor.action.startFindReplaceAction') },
      { label: 'Find in project', icon: 'fa-solid fa-folder-tree', kbd: 'Ctrl+Shift+F', run: function(){ setView('search', true); } },
      '-',
      { label: 'Toggle line comment', icon: 'fa-solid fa-hashtag', kbd: 'Ctrl+/', run: editorAction('editor.action.commentLine') },
      { label: 'Command palette', icon: 'fa-solid fa-terminal', kbd: 'F1', run: editorAction('editor.action.quickCommand') }
    ]; },
    view: function(){ return [
      { label: 'Explorer', icon: 'fa-regular fa-copy', kbd: 'Ctrl+Shift+E', run: function(){ setView('explorer', true); } },
      { label: 'Search', icon: 'fa-solid fa-magnifying-glass', kbd: 'Ctrl+Shift+F', run: function(){ setView('search', true); } },
      { label: 'Toggle sidebar', icon: 'fa-solid fa-table-columns', kbd: 'Ctrl+B', run: toggleSidebar },
      '-',
      { label: 'Theme combos…', icon: 'fa-solid fa-swatchbook', run: function(){ S.actions.appearance('combo'); } },
      { label: 'Interface theme…', icon: 'fa-solid fa-display', run: function(){ S.actions.appearance('ui'); } },
      { label: 'Code background…', icon: 'fa-solid fa-fill-drip', run: function(){ S.actions.appearance('bg'); } },
      { label: 'Code colors…', icon: 'fa-solid fa-code', run: function(){ S.actions.appearance('code'); } },
      '-',
      { label: 'Word wrap', icon: 'fa-solid fa-paragraph', kbd: 'Alt+Z', run: toggleWrap },
      { label: 'Minimap', icon: 'fa-regular fa-map', run: toggleMinimap }
    ]; },
    help: function(){ return [
      { label: 'December 2026 Feature Update', icon: 'fa-regular fa-star', run: S.actions.news },
      { label: 'Keyboard shortcuts', icon: 'fa-regular fa-keyboard', run: shortcuts },
      { label: 'Get started', icon: 'fa-solid fa-house', run: home }
    ]; }
  };

  function toggleWrap(){ var v = S.prefs.get('wrap', 'off') === 'off' ? 'on' : 'off'; S.prefs.set('wrap', v); if (editor) editor.updateOptions({ wordWrap: v }); }
  function toggleMinimap(){ var v = !S.prefs.get('minimap', true); S.prefs.set('minimap', v); if (editor) editor.updateOptions({ minimap: { enabled: v } }); }

  function shortcuts(){
    var rows = [['Save', 'Ctrl+S'], ['Save all', 'Ctrl+Alt+S'], ['New script', 'Alt+N'], ['Close editor', 'Ctrl+W'], ['Toggle sidebar', 'Ctrl+B'], ['Explorer', 'Ctrl+Shift+E'], ['Find in project', 'Ctrl+Shift+F'], ['Get started', 'Ctrl+Shift+H'], ['Rename in Explorer', 'F2'], ['Command palette', 'F1']];
    S.ui.dialog({ title: 'Keyboard shortcuts', html: '<ul>' + rows.map(function(r){ return '<li><b>' + r[0] + '</b> <kbd>' + r[1] + '</kbd></li>'; }).join('') + '</ul>' });
  }

  var menubar = $('menubar'), openMenu = null;
  function showMenu(btn){
    menubar.querySelectorAll('.mb-item').forEach(function(b){ b.classList.toggle('on', b === btn); });
    var r = btn.getBoundingClientRect();
    openMenu = btn.dataset.menu;
    S.ui.menu(r.left, r.bottom + 2, MENUS[openMenu](), function(){ btn.classList.remove('on'); openMenu = null; });
  }
  menubar.addEventListener('mousedown', function(e){
    var b = e.target.closest('.mb-item');
    if (!b) return;
    e.stopPropagation();
    if (openMenu === b.dataset.menu) { S.ui.closeMenu(); return; }
    showMenu(b);
  });
  menubar.addEventListener('mouseover', function(e){ var b = e.target.closest('.mb-item'); if (b && openMenu && openMenu !== b.dataset.menu) showMenu(b); });
  menubar.addEventListener('keydown', function(e){ var b = e.target.closest('.mb-item'); if (b && (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown')) { e.preventDefault(); showMenu(b); } });
  //#endregion

  //#region [Commands]
  var CMDS = { appearance: function(){ S.actions.appearance('combo'); }, 'new-file': newFile, 'new-folder': newFolder, 'collapse-all': function(){ open = {}; renderTree(); }, home: home };
  document.getElementById('shell').addEventListener('click', function(e){
    var c = e.target.closest('[data-cmd]'), v = e.target.closest('[data-view]'), a = e.target.closest('[data-act]');
    if (c && CMDS[c.dataset.cmd]) CMDS[c.dataset.cmd]();
    else if (v) setView(v.dataset.view);
    else if (a) S.actions.run(a.dataset.act);
  });

  /** <summary>Phím tắt của khung editor (bắt ở pha capture để chạy trước Monaco).</summary> */
  document.addEventListener('keydown', function(e){
    if (!document.body.classList.contains('on-shell') || !$('dlgWrap').hidden) return;
    var k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey, run = null;
    if (ctrl && !e.shiftKey && !e.altKey && k === 's') run = function(){ save(); };
    else if (ctrl && e.altKey && k === 's') run = saveAll;
    else if (ctrl && !e.shiftKey && k === 'w') run = function(){ if (active) closeTab(active); };
    else if (ctrl && !e.shiftKey && k === 'b') run = toggleSidebar;
    else if (ctrl && e.shiftKey && k === 'e') run = function(){ setView('explorer', true); };
    else if (ctrl && e.shiftKey && k === 'f') run = function(){ setView('search', true); };
    else if (ctrl && e.shiftKey && k === 'h') run = home;
    else if (e.altKey && !ctrl && k === 'n') run = newFile;
    else if (e.altKey && !ctrl && k === 'z') run = toggleWrap;
    if (!run) return;
    e.preventDefault(); e.stopPropagation();
    run();
  }, true);

  // Monaco hủy các tác vụ nền khi model bị dispose và báo lỗi "Canceled": không phải lỗi thật
  addEventListener('unhandledrejection', function(e){ if (e.reason && e.reason.name === 'Canceled') e.preventDefault(); });
  addEventListener('beforeunload', function(e){ if (ws && anyDirty()) { e.preventDefault(); e.returnValue = ''; } });
  //#endregion

  //#region [Open/Close]
  /** <summary>Hỏi lưu các tệp chưa lưu trước khi rời dự án. Trả true nếu được phép rời.</summary> */
  async function leave(){
    var dirty = tabs.filter(isDirty);
    if (dirty.length) {
      var v = await S.ui.dialog({
        title: 'Save changes before closing?',
        html: '<p>' + dirty.length + ' file' + (dirty.length > 1 ? 's have' : ' has') + ' unsaved changes:</p><ul>' + dirty.map(function(p){ return '<li><b>' + esc(p) + '</b></li>'; }).join('') + '</ul>',
        ok: 'Save all', extra: { x: 'discard', label: 'Don\'t save' }
      });
      if (!v) return false;
      if (v !== 'discard') for (var p of dirty) if (!await save(p)) return false;
    }
    tabs.forEach(function(p){ if (models[p]) models[p].model.dispose(); });
    models = {}; tabs = []; active = null; selected = null; open = {};
    if (editor) editor.setModel(null);
    return true;
  }

  /** <summary>Chuyển màn hình ('start' | 'shell'), giữ các lớp khác trên body (Monaco cũng thêm lớp vào body).</summary> */
  function setScreen(name){
    document.body.classList.toggle('on-start', name === 'start');
    document.body.classList.toggle('on-shell', name === 'shell');
  }

  /** <summary>Quay lại màn hình Get started.</summary> */
  async function home(){
    if (!await leave()) return;
    ws = null;
    history.replaceState(null, '', location.pathname);
    setScreen('start');
    document.title = 'Everlyn Studio – Mini World Lua IDE';
    S.recent.refresh();
    S.recent.focusSearch();
  }

  /**
   * <summary>Mở khung editor cho một dự án (null = "Continue without code").</summary>
   * <param name="rec">Bản ghi dự án hoặc null.</param>
   */
  async function openShell(rec){
    if (!await leave()) return;
    ws = rec ? await W(rec) : null;
    var first = rec && rec.openFirst;
    if (rec && first) { delete rec.openFirst; if (ws.mode === 'browser') ws.persist(); else S.store.put(rec); }

    setScreen('shell');
    $('shellTitle').textContent = rec ? rec.name + ' – Everlyn Studio' : 'Everlyn Studio';
    document.title = rec ? rec.name + ' – Everlyn Studio' : 'Everlyn Studio';
    $('sbProject').textContent = rec ? rec.name : 'No folder opened';
    $('stProject').querySelector('span').textContent = rec ? rec.name + (ws.mode === 'browser' ? ' (browser)' : '') : 'No project';
    $('stPos').textContent = '';
    history.replaceState(null, '', rec ? '#p=' + encodeURIComponent(rec.id) : location.pathname);

    // Thư mục cấp đầu mở sẵn cho dễ nhìn
    if (ws) Object.keys(ws.dirs).forEach(function(d){ if (d.indexOf('/') < 0) open[d] = 1; });
    setView('explorer', true);
    renderTabs(); renderTree();
    if (first && ws && first in ws.files) openFile(first);
    else loadMonaco().catch(function(){}); // nạp sẵn để lần mở tệp đầu tiên nhanh hơn
  }

  S.shell = { open: openShell, home: home };
  //#endregion
})(window.Studio = window.Studio || {});
