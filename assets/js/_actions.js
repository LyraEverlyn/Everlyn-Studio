/**
 * <summary>
 * [Actions] Các hành động tạo/mở ở màn hình Get started (cũng dùng lại trong menu File của khung editor):
 * tạo dự án Mini World, tạo script Lua, mở dự án (.mwproj), mở thư mục, mở tệp Lua, mở lại một mục gần đây.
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

  //#region [Create]
  /** <summary>Hộp thoại tạo dự án Mini World mới (lưu trong trình duyệt).</summary> */
  function newProject(){
    var html =
      '<p>Projects are stored in this browser. Export them anytime from File › Export project.</p>' +
      '<label class="field-lab" for="npName">Project name</label>' +
      '<div class="field"><input id="npName" value="My Mini World map" spellcheck="false" maxlength="80"></div>' +
      '<p class="field-err" id="npErr" hidden></p>' +
      '<label class="field-lab">Template</label>' +
      '<div class="choice">' + Object.keys(TEMPLATES).map(function(k, i){
        return '<label><input type="radio" name="npTpl" value="' + k + '"' + (i ? '' : ' checked') + '><span><b>' + esc(TEMPLATES[k].label) + '</b><small>' + esc(TEMPLATES[k].hint) + '</small></span></label>';
      }).join('') + '</div>';

    return S.ui.dialog({
      title: 'Create a new project', ok: 'Create', html: html,
      onOk: function(d){
        var name = d.querySelector('#npName').value.trim();
        if (!name) { var e = d.querySelector('#npErr'); e.textContent = 'Please enter a project name.'; e.hidden = false; return false; }
        return { name: name, tpl: d.querySelector('[name=npTpl]:checked').value };
      }
    }).then(function(v){
      if (!v) return;
      var files = TEMPLATES[v.tpl].files, dirs = {};
      Object.keys(files).forEach(function(p){ var d = S.Workspace.parentOf(p); if (d) dirs[d] = 1; });
      return launch({
        id: S.store.uid(), kind: 'project', name: v.name, location: 'Browser › Projects › ' + v.name,
        files: Object.assign({}, files), dirs: Object.keys(dirs), openFirst: Object.keys(files)[0]
      });
    });
  }

  /** <summary>Tạo một script Lua trống (dự án một tệp, lưu trong trình duyệt).</summary> */
  async function newScript(){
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

  /** <summary>Mở một tệp dự án .mwproj (JSON) và nhập vào trình duyệt.</summary> */
  async function openProject(){
    var fl = await pickInput(filePicker, '.mwproj,.json');
    if (!fl || !fl.length) return;
    var data;
    try { data = JSON.parse(await fl[0].text()); } catch(e) { data = null; }
    if (!data || data.format !== PROJECT_FORMAT || typeof data.files !== 'object') {
      S.ui.toast('“' + fl[0].name + '” is not an Everlyn Studio project file.', 'err');
      return;
    }
    var name = String(data.name || fl[0].name.replace(/\.(mwproj|json)$/i, ''));
    return launch({
      id: S.store.uid(), kind: 'project', name: name, location: 'Browser › Projects › ' + name, note: 'Imported from ' + fl[0].name,
      files: data.files, dirs: Array.isArray(data.dirs) ? data.dirs : []
    });
  }

  /** <summary>Mở thư mục trên máy. Có File System Access API thì sửa trực tiếp, không thì nhập một bản sao.</summary> */
  async function openFolder(){
    if (hasFS) {
      var h;
      try { h = await showDirectoryPicker({ id: 'studio-folder', mode: 'readwrite' }); } catch(e) { return; }
      var rec = await findByHandle(h) || { id: S.store.uid(), kind: 'folder', name: h.name, location: 'This computer › ' + h.name, handle: h };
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
    openProject: openProject, openFolder: openFolder, openFile: openFile, exportProject: exportProject, news: news,
    /** <summary>Chạy hành động theo tên (data-act trong HTML).</summary> */
    run: function(name){
      var map = { 'new-project': newProject, 'new-script': newScript, 'open-project': openProject, 'open-folder': openFolder, 'open-file': openFile };
      if (map[name]) map[name]();
    }
  };
})(window.Studio = window.Studio || {});
