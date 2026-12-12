/**
 * <summary>
 * [Actions] Các hành động tạo/mở ở màn hình Get started (cũng dùng lại trong menu File của khung editor):
 * tạo dự án Mini World và script Lua (lưu trên máy người dùng qua File System Access API, trình duyệt không hỗ trợ thì lưu trong trình duyệt),
 * mở dự án/thư mục, mở tệp Lua, nhập/xuất .mwproj, mở lại một mục gần đây, chọn theme giao diện và theme code (hộp Themes).
 * Mọi hành động kết thúc bằng S.shell.open(bản ghi dự án).
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';
  var esc = S.ui.esc;
  var hasFS = 'showDirectoryPicker' in window;
  var PROJECT_FORMAT = 'everlyn-studio-project';

  //#region [Templates] Mẫu dự án mới
  var TEMPLATES = {
    starter: {
      label: 'Mini World starter',
      hint: 'A main script that greets players when they join, plus a config table.',
      files: {
        'scripts/main.lua':
          '-- main.lua: chạy khi bản đồ bắt đầu\n' +
          '-- Tra API trong Mini World Data/mini-world-api.json (modules, events, enums)\n\n' +
          '--- Gửi lời chào khi một người chơi vào phòng.\n' +
          '--- @param e table Tham số sự kiện Game.AnyPlayer.EnterGame (eventobjid = uin người chơi)\n' +
          'local function onEnterGame(e)\n' +
          '    Chat:sendSystemMsg(Config.welcome, e.eventobjid)\n' +
          'end\n\n' +
          'ScriptSupportEvent:registerEvent("Game.AnyPlayer.EnterGame", onEnterGame)\n',
        'scripts/config.lua':
          '-- config.lua: hằng số dùng chung cho mọi script\n' +
          'Config = {\n' +
          '    welcome = "Welcome to the map!",\n' +
          '}\n'
      }
    },
    empty: {
      label: 'Empty project',
      hint: 'A single empty main.lua.',
      files: { 'main.lua': '' }
    }
  };
  //#endregion

  //#region [Record]
  /**
   * <summary>Lưu bản ghi (cập nhật thời điểm mở) rồi mở khung editor.</summary>
   * <param name="rec">Bản ghi dự án.</param>
   */
  function launch(rec){
    rec.openedAt = Date.now();
    return S.store.put(rec).then(function(){ return S.shell.open(rec); }).catch(function(e){
      console.error(e);
      S.ui.toast('Could not open “' + rec.name + '”: ' + (e && e.message || e), 'err');
    });
  }

  /** <summary>Tìm bản ghi đã có cùng handle (tránh trùng trong danh sách gần đây).</summary> */
  async function findByHandle(h){
    var list = await S.store.all();
    for (var p of list) if (p.handle && p.handle.kind === h.kind && await p.handle.isSameEntry(h)) return p;
    return null;
  }

  /** <summary>Xin quyền đọc/ghi cho handle đã lưu (trình duyệt hỏi người dùng nếu cần).</summary> */
  async function ensurePermission(h){
    var opt = { mode: 'readwrite' };
    if (!h.queryPermission) return true;
    if (await h.queryPermission(opt) === 'granted') return true;
    return await h.requestPermission(opt) === 'granted';
  }

  /** <summary>Mở lại một mục trong danh sách gần đây.</summary> */
  async function openRecent(rec){
    if (!rec) return;
    if (rec.handle) {
      try {
        if (!await ensurePermission(rec.handle)) { S.ui.toast('Permission to access “' + rec.name + '” was not granted.', 'err'); return; }
      } catch(e) {
        S.ui.toast('“' + rec.name + '” is no longer available on this computer. Remove it from the list or open it again.', 'err');
        return;
      }
    } else if ((rec.kind === 'folder' || rec.kind === 'file') && !rec.files) {
      S.ui.toast('This browser cannot reopen “' + rec.name + '”. Open it again from the computer.', 'err');
      return;
    }
    return launch(rec);
  }
  //#endregion

  //#region [Disk] Ghi dự án ra thư mục trên máy
  var MANIFEST_DIR = '.everlyn', MANIFEST = 'project.json';

  /** <summary>Kiểm tra tên thư mục/tệp hợp lệ trên Windows/macOS/Linux.</summary> */
  function badName(n){ return !n || /[\\/:*?"<>|]/.test(n) || /^\.+$/.test(n) || /[. ]$/.test(n); }

  /**
   * <summary>Hỏi thư mục cha, tạo thư mục dự án tên name trong đó, ghi các tệp và tệp mô tả .everlyn/project.json.</summary>
   * <returns>Handle thư mục dự án, hoặc null nếu người dùng hủy / thư mục đã có nội dung.</returns>
   */
  async function writeProjectToDisk(name, files, dirs){
    var parent;
    S.ui.toast('Choose where to save “' + name + '”. A folder with that name will be created inside.');
    try { parent = await showDirectoryPicker({ id: 'studio-parent', mode: 'readwrite' }); } catch(e) { return null; }
    var dir = await parent.getDirectoryHandle(name, { create: true });
    if (!(await dir.keys().next()).done) {
      S.ui.toast('“' + parent.name + '/' + name + '” already exists and is not empty. Pick another name or place.', 'err');
      return null;
    }
    async function sub(path){ var h = dir; if (path) for (var part of path.split('/')) h = await h.getDirectoryHandle(part, { create: true }); return h; }
    for (var d of dirs || []) await sub(d);
    for (var p in files) {
      var i = p.lastIndexOf('/'), fh = await (await sub(i < 0 ? '' : p.slice(0, i))).getFileHandle(p.slice(i + 1), { create: true });
      var w = await fh.createWritable(); await w.write(files[p]); await w.close();
    }
    var mf = await (await dir.getDirectoryHandle(MANIFEST_DIR, { create: true })).getFileHandle(MANIFEST, { create: true });
    var mw = await mf.createWritable();
    await mw.write(JSON.stringify({ format: 'everlyn-studio-manifest', version: 1, name: name, created: new Date().toISOString() }, null, 2));
    await mw.close();
    return { dir: dir, location: 'This computer › ' + (parent.name ? parent.name + ' › ' : '') + name };
  }

  /** <summary>Đọc tên dự án trong .everlyn/project.json nếu thư mục là dự án Everlyn Studio.</summary> */
  async function readManifest(dir){
    try {
      var f = await (await (await dir.getDirectoryHandle(MANIFEST_DIR)).getFileHandle(MANIFEST)).getFile();
      var m = JSON.parse(await f.text());
      return m && m.format === 'everlyn-studio-manifest' ? m : null;
    } catch(e) { return null; }
  }
  //#endregion

  //#region [Create]
  /** <summary>Hộp thoại tạo dự án Mini World mới. Có File System Access API thì lưu thành thư mục trên máy.</summary> */
  function newProject(){
    var html =
      '<p>' + (hasFS ? 'The project is saved as a folder on this computer. Next you will choose where to put it.'
                     : 'This browser cannot write to your computer, so the project is kept in the browser. Export it anytime from File › Export project.') + '</p>' +
      '<label class="field-lab" for="npName">Project name</label>' +
      '<div class="field"><input id="npName" value="My Mini World map" spellcheck="false" maxlength="80"></div>' +
      '<p class="field-err" id="npErr" hidden></p>' +
      '<label class="field-lab">Template</label>' +
      '<div class="choice">' + Object.keys(TEMPLATES).map(function(k, i){
        return '<label><input type="radio" name="npTpl" value="' + k + '"' + (i ? '' : ' checked') + '><span><b>' + esc(TEMPLATES[k].label) + '</b><small>' + esc(TEMPLATES[k].hint) + '</small></span></label>';
      }).join('') + '</div>';

    return S.ui.dialog({
      title: 'Create a new project', ok: hasFS ? 'Choose location…' : 'Create', html: html,
      onOk: function(d){
        var name = d.querySelector('#npName').value.trim(), e = d.querySelector('#npErr');
        if (badName(name)) { e.textContent = name ? 'A folder name cannot contain \\ / : * ? " < > | or end with a dot.' : 'Please enter a project name.'; e.hidden = false; return false; }
        return { name: name, tpl: d.querySelector('[name=npTpl]:checked').value };
      }
    }).then(async function(v){
      if (!v) return;
      var files = TEMPLATES[v.tpl].files, dirs = {};
      Object.keys(files).forEach(function(p){ var d = S.Workspace.parentOf(p); if (d) dirs[d] = 1; });
      var first = Object.keys(files)[0];
      if (hasFS) {
        var r;
        try { r = await writeProjectToDisk(v.name, files, Object.keys(dirs)); } catch(e) { S.ui.toast('Could not create the project: ' + e.message, 'err'); return; }
        if (!r) return;
        return launch({ id: S.store.uid(), kind: 'project', name: v.name, location: r.location, handle: r.dir, openFirst: first });
      }
      return launch({
        id: S.store.uid(), kind: 'project', name: v.name, location: 'Browser › Projects › ' + v.name,
        files: Object.assign({}, files), dirs: Object.keys(dirs), openFirst: first
      });
    });
  }

  /** <summary>Tạo một script Lua trống: lưu thành tệp trên máy (hoặc trong trình duyệt nếu không hỗ trợ).</summary> */
  async function newScript(){
    if ('showSaveFilePicker' in window) {
      var h;
      try { h = await showSaveFilePicker({ id: 'studio-file', suggestedName: 'script.lua', types: [{ description: 'Lua script', accept: { 'text/plain': ['.lua'] } }] }); } catch(e) { return; }
      try { var w = await h.createWritable(); await w.write(''); await w.close(); } catch(e) { S.ui.toast('Could not create ' + h.name + ': ' + e.message, 'err'); return; }
      var rec = await findByHandle(h) || { id: S.store.uid(), kind: 'file', name: h.name, location: 'This computer › ' + h.name, handle: h };
      rec.openFirst = h.name;
      return launch(rec);
    }
    var list = await S.store.all(), n = 1;
    while (list.some(function(p){ return p.name === 'Untitled-' + n + '.lua'; })) n++;
    var name = 'Untitled-' + n + '.lua', files = {};
    files[name] = '';
    return launch({ id: S.store.uid(), kind: 'file', name: name, location: 'Browser › Scripts', files: files, openFirst: name });
  }
  //#endregion

  //#region [Open]
  var filePicker = document.getElementById('filePicker'), dirPicker = document.getElementById('dirPicker');

  /** <summary>Mở hộp chọn tệp kiểu cũ, trả FileList (rỗng nếu hủy).</summary> */
  function pickInput(input, accept){
    return new Promise(function(res){
      input.value = '';
      if (accept) input.accept = accept;
      input.onchange = function(){ res(input.files); };
      input.click();
    });
  }

  /** <summary>Nhập tệp .mwproj (bản xuất của Everlyn Studio): giải ra một thư mục trên máy.</summary> */
  async function importProject(){
    var fl = await pickInput(filePicker, '.mwproj,.json');
    if (!fl || !fl.length) return;
    var data;
    try { data = JSON.parse(await fl[0].text()); } catch(e) { data = null; }
    if (!data || data.format !== PROJECT_FORMAT || typeof data.files !== 'object') {
      S.ui.toast('“' + fl[0].name + '” is not an Everlyn Studio project file.', 'err');
      return;
    }
    var name = String(data.name || fl[0].name.replace(/\.(mwproj|json)$/i, '')).replace(/[\\/:*?"<>|]/g, '_');
    var dirs = Array.isArray(data.dirs) ? data.dirs : [];
    if (hasFS) {
      var r;
      try { r = await writeProjectToDisk(name, data.files, dirs); } catch(e) { S.ui.toast('Could not import: ' + e.message, 'err'); return; }
      if (!r) return;
      return launch({ id: S.store.uid(), kind: 'project', name: name, location: r.location, note: 'Imported from ' + fl[0].name, handle: r.dir });
    }
    return launch({
      id: S.store.uid(), kind: 'project', name: name, location: 'Browser › Projects › ' + name, note: 'Imported from ' + fl[0].name,
      files: data.files, dirs: dirs
    });
  }

  /** <summary>Mở dự án hoặc thư mục trên máy. Có .everlyn/project.json thì hiện là dự án. Không có File System Access API thì nhập một bản sao.</summary> */
  async function openFolder(){
    if (hasFS) {
      var h;
      try { h = await showDirectoryPicker({ id: 'studio-folder', mode: 'readwrite' }); } catch(e) { return; }
      var m = await readManifest(h);
      var rec = await findByHandle(h) || { id: S.store.uid(), kind: m ? 'project' : 'folder', name: m && m.name || h.name, location: 'This computer › ' + h.name, handle: h };
      return launch(rec);
    }
    var fl = await pickInput(dirPicker);
    if (!fl || !fl.length) return;
    var root = (fl[0].webkitRelativePath || '').split('/')[0] || 'Folder';
    var r = await S.readInputFiles(fl, true);
    if (!Object.keys(r.files).length) { S.ui.toast('No .lua, .txt or .json files were found in “' + root + '”.', 'err'); return; }
    return launch({
      id: S.store.uid(), kind: 'folder', name: root, location: 'Browser copy › ' + root, note: 'changes stay in this browser',
      files: r.files, dirs: r.dirs
    });
  }

  /** <summary>Mở một tệp Lua trên máy.</summary> */
  async function openFile(){
    if ('showOpenFilePicker' in window) {
      var hs;
      try { hs = await showOpenFilePicker({ id: 'studio-file', types: [{ description: 'Lua scripts', accept: { 'text/plain': ['.lua', '.txt'] } }] }); } catch(e) { return; }
      var h = hs[0];
      var rec = await findByHandle(h) || { id: S.store.uid(), kind: 'file', name: h.name, location: 'This computer › ' + h.name, handle: h };
      rec.openFirst = h.name;
      if (!await ensurePermission(h)) { S.ui.toast('Without write permission the file cannot be saved.', 'err'); return; }
      return launch(rec);
    }
    var fl = await pickInput(filePicker, '.lua,.txt');
    if (!fl || !fl.length) return;
    var files = {};
    files[fl[0].name] = await fl[0].text();
    return launch({ id: S.store.uid(), kind: 'file', name: fl[0].name, location: 'Browser copy › ' + fl[0].name, note: 'changes stay in this browser', files: files, openFirst: fl[0].name });
  }

  /** <summary>Xuất dự án đang mở thành tệp .mwproj để sao lưu hoặc chuyển máy.</summary> */
  function exportProject(ws){
    var data = { format: PROJECT_FORMAT, version: 1, name: ws.rec.name, files: ws.files, dirs: Object.keys(ws.dirs) };
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = ws.rec.name.replace(/[\\/:*?"<>|]+/g, '_') + '.mwproj';
    a.click();
    setTimeout(function(){ URL.revokeObjectURL(a.href); }, 1000);
  }
  //#endregion

  //#region [Appearance] Theme giao diện và theme code: hai mục riêng, chọn độc lập
  /**
   * <summary>Hộp thoại Themes có 2 tab: Interface (nền, khung, thẻ) và Code (nền + màu cú pháp vùng code).</summary>
   * <param name="tab">'ui' | 'code' – tab mở sẵn.</param>
   */
  function appearance(tab){
    tab = tab === 'code' ? 'code' : 'ui';
    var cur = { ui: S.theme.current('ui'), code: S.theme.current('code') };
    var uiCards = S.theme.ui.map(function(t){
      return '<button class="th-card' + (t.id === cur.ui ? ' on' : '') + '" data-id="' + t.id + '" aria-pressed="' + (t.id === cur.ui) + '"><span class="th-sw">' +
        t.sw.map(function(c){ return '<i style="background:' + c + '"></i>'; }).join('') + '</span><b>' + esc(t.name) + '</b><small>' + esc(t.note) + '</small></button>';
    }).join('');
    var codeCards = S.theme.code.map(function(t){
      var c = t.pv;
      return '<button class="th-card' + (t.id === cur.code ? ' on' : '') + '" data-id="' + t.id + '" aria-pressed="' + (t.id === cur.code) + '">' +
        '<span class="th-code" style="background:' + c[0] + ';color:' + c[1] + '">' +
          '<span style="color:' + c[5] + '">-- greet</span>' +
          '<span><em style="color:' + c[2] + '">local</em> hp = <em style="color:' + c[4] + '">100</em></span>' +
          '<span>Chat:send(<em style="color:' + c[3] + '">"Hi"</em>)</span>' +
        '</span><b>' + esc(t.name) + '</b><small>' + esc(t.note) + '</small></button>';
    }).join('');

    S.ui.dialog({
      title: 'Themes', wide: true,
      html: '<div class="th-tabs" role="tablist">' +
              '<button role="tab" data-tab="ui"><i class="fa-solid fa-display"></i> Interface</button>' +
              '<button role="tab" data-tab="code"><i class="fa-solid fa-code"></i> Code</button>' +
            '</div>' +
            '<div class="th-pane" data-pane="ui"><p>Background, panels, cards and buttons of the whole app.</p><div class="th-grid" data-kind="ui">' + uiCards + '</div></div>' +
            '<div class="th-pane" data-pane="code"><p>Only the code area: its background and syntax colors. Works with any interface theme.</p><div class="th-grid" data-kind="code">' + codeCards + '</div></div>',
      onOpen: function(d){
        function show(t){
          d.querySelectorAll('[data-tab]').forEach(function(b){ b.classList.toggle('on', b.dataset.tab === t); b.setAttribute('aria-selected', b.dataset.tab === t); });
          d.querySelectorAll('[data-pane]').forEach(function(p){ p.hidden = p.dataset.pane !== t; });
        }
        show(tab);
        d.addEventListener('click', function(e){
          var tb = e.target.closest('[data-tab]');
          if (tb) { show(tb.dataset.tab); return; }
          var c = e.target.closest('.th-card');
          if (!c) return;
          var g = c.parentNode;
          S.theme.set(g.dataset.kind, c.dataset.id);
          g.querySelectorAll('.th-card').forEach(function(x){ x.classList.toggle('on', x === c); x.setAttribute('aria-pressed', x === c); });
        });
      }
    });
  }
  //#endregion

  //#region [News]
  /** <summary>Hộp thoại "December 2026 Feature Update".</summary> */
  function news(){
    S.ui.dialog({
      title: 'December 2026 Feature Update',
      html: '<p>The first build of Everlyn Studio, a Lua IDE made only for Mini World.</p><ul>' +
        '<li><b>Get started</b>: recent projects grouped by date, search (Alt+S), pin and remove.</li>' +
        '<li><b>Projects</b>: create in the browser, open a folder or a .lua file on this computer, import and export .mwproj.</li>' +
        '<li><b>Editor</b>: Monaco with Lua highlighting, tabs, explorer, search in project, Ctrl+S to save.</li>' +
        '</ul><p>Coming next: split editors, Mini World API completion, go to definition, find references, unused variable warnings and type tracking.</p>'
    });
  }
  //#endregion

  S.actions = {
    hasFS: hasFS, openRecent: openRecent, newProject: newProject, newScript: newScript,
    importProject: importProject, openFolder: openFolder, openFile: openFile, exportProject: exportProject, news: news, appearance: appearance,
    /** <summary>Chạy hành động theo tên (data-act trong HTML).</summary> */
    run: function(name){
      var map = { 'new-project': newProject, 'new-script': newScript, 'import-project': importProject, 'open-folder': openFolder, 'open-file': openFile, appearance: function(){ appearance('ui'); } };
      if (map[name]) map[name]();
    }
  };
})(window.Studio = window.Studio || {});
