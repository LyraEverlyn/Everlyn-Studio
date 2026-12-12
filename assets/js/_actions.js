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
  // Cấu trúc giống Mini World: creative/<Nhóm>/<script> (Creative Tools) và ui/<Tên UI>/<Nhóm>/<script> (Chỉnh sửa UI).
  // Code ở Creative Tools và ở mỗi UI chạy riêng, không thấy biến của nhau (xem _scopes.js).
  var TEMPLATES = {
    starter: {
      label: 'Mini World starter',
      hint: 'Creative Tools with an empty main.lua, and a “Login” UI with an empty login.lua.',
      dirs: ['creative', 'ui'],
      files: { 'creative/Triggers/main.lua': '', 'ui/Login/Triggers/login.lua': '' }
    },
    empty: {
      label: 'Empty project',
      hint: 'Creative Tools with one empty main.lua, and an empty UI Editor.',
      dirs: ['creative', 'ui'],
      files: { 'creative/Triggers/main.lua': '' }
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

  //#region [Home] Thư mục chứa dự án (mặc định Documents › Everlyn Studio)
  // Trình duyệt không cho trang web tự ghi vào Documents: người dùng chọn thư mục một lần (hộp chọn mở sẵn ở Documents),
  // Studio tạo "Everlyn Studio" bên trong rồi nhớ handle trong IndexedDB; dự án mới tạo thẳng vào đó, không hỏi lại.
  // Sau khi mở lại trình duyệt, Chrome/Edge có thể hỏi lại quyền một lần (một cú bấm "Allow").
  var HOME_DIR = 'Everlyn Studio', HOME_ID = '__home__';

  /** <summary>Bản ghi thư mục dự án đã chọn (hoặc null).</summary> */
  async function homeRec(){ var r = await S.store.get(HOME_ID); return r && r.handle ? r : null; }

  /** <summary>Đường dẫn dễ đọc của thư mục dự án, vd "Documents › Everlyn Studio".</summary> */
  function homeLabel(r){ return (r.parent ? r.parent + ' › ' : '') + r.name; }

  /** <summary>Cho người dùng chọn nơi đặt thư mục "Everlyn Studio" (hộp chọn mở ở Documents) và nhớ lại.</summary> */
  async function pickHome(){
    // Chrome/Edge/Brave chặn chọn thẳng Documents ("contains system files"): người dùng tạo/chọn thư mục Everlyn Studio BÊN TRONG Documents
    var go = await S.ui.dialog({
      title: 'Choose your projects folder', ok: 'Choose folder…',
      html: '<p>Your browser does not let websites use the Documents folder itself (it says it “contains system files”), so Studio needs its own folder inside it:</p>' +
        '<ol class="np-steps"><li>The folder picker opens in <b>Documents</b>.</li>' +
        '<li>Click <b>New folder</b> and name it <b>' + HOME_DIR + '</b> (or open it if you already have one).</li>' +
        '<li>Open that folder and click <b>Select folder</b>, then <b>Allow</b> (Edit files).</li></ol>' +
        '<p>New projects are then created inside it without asking again. You can still pick another folder for a single project with the Change… button.</p>'
    });
    if (!go) return null;
    var h;
    try { h = await showDirectoryPicker({ id: 'studio-home', mode: 'readwrite', startIn: 'documents' }); }
    catch(e) { blockedHint(); return null; }
    var rec = { id: HOME_ID, kind: 'home', name: h.name, parent: '', handle: h, openedAt: 0 };
    await S.store.put(rec);
    S.ui.toast('New projects will be saved in “' + h.name + '”.', 'ok');
    return rec;
  }

  /** <summary>Hộp chọn bị hủy hoặc bị chặn (Documents, Desktop, ổ đĩa gốc...): nhắc cách chọn đúng.</summary> */
  function blockedHint(){
    S.ui.toast('No folder was chosen. If the browser says it can’t open a folder (system files), create a folder inside it, like “' + HOME_DIR + '” in Documents, and pick that one.');
  }

  /** <summary>Thư mục dự án dùng được ngay (đã có quyền ghi); chưa chọn hoặc đã mất thì hỏi chọn lại.</summary> */
  async function homeReady(){
    var r = await homeRec();
    if (r) {
      try { if (await ensurePermission(r.handle)) return r; } catch(e) { S.ui.toast('The projects folder “' + homeLabel(r) + '” is no longer available. Choose it again.', 'err'); }
    }
    return pickHome();
  }
  //#endregion

  /**
   * <summary>Tạo thư mục dự án tên name trong thư mục dự án (Documents › Everlyn Studio, hoặc thư mục target chọn riêng), ghi các tệp và tệp mô tả .everlyn/project.json.</summary>
   * <returns>{ dir, location }, hoặc null nếu người dùng hủy / thư mục đã có nội dung.</returns>
   */
  async function writeProjectToDisk(name, files, dirs, mw, target){
    // target: thư mục người dùng chọn riêng cho dự án này trong hộp tạo dự án ({ handle, name, parent })
    var home = target;
    if (home) { try { if (!await ensurePermission(home.handle)) home = null; } catch(e) { home = null; } }
    else home = await homeReady();
    if (!home) return null;
    var parent = home.handle;
    var dir = await parent.getDirectoryHandle(name, { create: true });
    if (!(await dir.keys().next()).done) {
      S.ui.toast('“' + homeLabel(home) + ' › ' + name + '” already exists and is not empty. Pick another name.', 'err');
      return null;
    }
    async function sub(path){ var h = dir; if (path) for (var part of path.split('/')) h = await h.getDirectoryHandle(part, { create: true }); return h; }
    for (var d of dirs || []) await sub(d);
    for (var p in files) {
      var i = p.lastIndexOf('/'), fh = await (await sub(i < 0 ? '' : p.slice(0, i))).getFileHandle(p.slice(i + 1), { create: true });
      var w = await fh.createWritable(); await w.write(files[p]); await w.close();
    }
    var mf = await (await dir.getDirectoryHandle(MANIFEST_DIR, { create: true })).getFileHandle(MANIFEST, { create: true });
    var mwr = await mf.createWritable();
    var man = { format: 'everlyn-studio-manifest', version: 1, name: name, created: new Date().toISOString() };
    if (mw) man.mw = mw; // nhóm/script đang tắt
    await mwr.write(JSON.stringify(man, null, 2));
    await mwr.close();
    return { dir: dir, location: 'This computer › ' + homeLabel(home) + ' › ' + name };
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
  /**
   * <summary>Thông báo khi trình duyệt không có File System Access API (không ghi được ra máy): dự án nằm trong trình duyệt.
   * Brave tắt API này mặc định: chỉ cách bật cờ brave://flags/#file-system-access-api.</summary>
   */
  function noFsNotice(){
    var brave = !!navigator.brave;
    return '<label class="field-lab">Will be saved in</label>' +
      '<div class="np-path warn"><i class="fa-solid fa-triangle-exclamation"></i><code>This browser only</code></div>' +
      '<p class="field-hint">' + (brave
        ? 'Brave turns off saving to your computer by default. To save projects in Documents › ' + HOME_DIR + ', open <b>brave://flags/#file-system-access-api</b>, set it to <b>Enabled</b>, then restart Brave.'
        : 'This browser cannot save to your computer. Use Chrome or Edge to save projects in Documents › ' + HOME_DIR + '.') +
      ' Until then the project is kept inside the browser; back it up with File › Export project.</p>';
  }

  /** <summary>Hộp thoại tạo dự án Mini World mới. Có File System Access API thì lưu thành thư mục trên máy.</summary> */
  function newProject(){
    var html =
      '<label class="field-lab" for="npName">Project name</label>' +
      '<div class="field"><input id="npName" value="My Mini World map" spellcheck="false" maxlength="80"></div>' +
      '<p class="field-err" id="npErr" hidden></p>' +
      (hasFS ? '<label class="field-lab">Will be saved in</label>' +
        '<div class="np-path"><i class="fa-solid fa-folder-open"></i><code id="npPath"></code><button type="button" class="btn btn-sm" id="npLocBtn"><i class="fa-regular fa-folder"></i> Change…</button></div>' +
        '<p class="field-hint" id="npHint"></p>' +
        '<label class="np-def" id="npDefWrap" hidden><input type="checkbox" id="npDef"> Use this folder for new projects from now on</label>'
             : noFsNotice()) +
      '<label class="field-lab">Template</label>' +
      '<div class="choice">' + Object.keys(TEMPLATES).map(function(k, i){
        return '<label><input type="radio" name="npTpl" value="' + k + '"' + (i ? '' : ' checked') + '><span><b>' + esc(TEMPLATES[k].label) + '</b><small>' + esc(TEMPLATES[k].hint) + '</small></span></label>';
      }).join('') + '</div>';

    // Nơi lưu của lần tạo này: thư mục chọn riêng (picked) hoặc thư mục mặc định (home, Documents › Everlyn Studio)
    var home = null, picked = null;

    /** <summary>Hiện đường dẫn đầy đủ sẽ lưu, cập nhật theo tên đang gõ; Change… chọn thư mục khác cho dự án này.</summary> */
    function showLoc(d){
      var path = d.querySelector('#npPath'), hint = d.querySelector('#npHint'), name = d.querySelector('#npName');
      if (!path) return;
      function draw(){
        var base = picked ? homeLabel(picked) : home ? homeLabel(home) : 'Documents › ' + HOME_DIR;
        path.textContent = base + ' › ' + (name.value.trim() || '…');
        hint.textContent = picked ? 'A new folder with the project name is created inside “' + picked.name + '”. Browsers only show the folder name, not the full disk path.'
          : home ? 'Your default projects folder. Click Change… to save this project somewhere else.'
          : 'First time: when you click Create, you create or pick the “' + HOME_DIR + '” folder inside Documents once. New projects then go there automatically.';
        d.querySelector('#npDefWrap').hidden = !picked;
      }
      name.addEventListener('input', draw);
      homeRec().then(function(r){ home = r; draw(); });
      draw();
      d.querySelector('#npLocBtn').onclick = async function(){
        var start = picked ? picked.handle : home ? home.handle : 'documents', h;
        try { h = await showDirectoryPicker({ id: 'studio-parent', mode: 'readwrite', startIn: start }); } catch(e) { blockedHint(); return; }
        picked = { handle: h, name: h.name, parent: '' };
        draw();
      };
    }

    return S.ui.dialog({
      title: 'Create a new project', ok: 'Create', html: html, onOpen: showLoc,
      onOk: function(d){
        var name = d.querySelector('#npName').value.trim(), e = d.querySelector('#npErr');
        if (badName(name)) { e.textContent = name ? 'A folder name cannot contain \\ / : * ? " < > | or end with a dot.' : 'Please enter a project name.'; e.hidden = false; return false; }
        var def = d.querySelector('#npDef');
        return { name: name, tpl: d.querySelector('[name=npTpl]:checked').value, def: !!(def && def.checked) };
      }
    }).then(async function(v){
      if (!v) return;
      var files = TEMPLATES[v.tpl].files, dirs = {};
      (TEMPLATES[v.tpl].dirs || []).forEach(function(d){ dirs[d] = 1; });
      Object.keys(files).forEach(function(p){ for (var d = S.Workspace.parentOf(p); d; d = S.Workspace.parentOf(d)) dirs[d] = 1; });
      var first = Object.keys(files)[0];
      if (hasFS) {
        var r;
        if (picked && v.def) await S.store.put({ id: HOME_ID, kind: 'home', name: picked.name, parent: '', handle: picked.handle, openedAt: 0 });
        try { r = await writeProjectToDisk(v.name, files, Object.keys(dirs), null, picked); } catch(e) { S.ui.toast('Could not create the project: ' + e.message, 'err'); return; }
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
      try { h = await showSaveFilePicker({ id: 'studio-file', startIn: 'documents', suggestedName: 'script.lua', types: [{ description: 'Lua script', accept: { 'text/plain': ['.lua'] } }] }); } catch(e) { return; }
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
      try { r = await writeProjectToDisk(name, data.files, dirs, data.mw); } catch(e) { S.ui.toast('Could not import: ' + e.message, 'err'); return; }
      if (!r) return;
      return launch({ id: S.store.uid(), kind: 'project', name: name, location: r.location, note: 'Imported from ' + fl[0].name, handle: r.dir });
    }
    return launch({
      id: S.store.uid(), kind: 'project', name: name, location: 'Browser › Projects › ' + name, note: 'Imported from ' + fl[0].name,
      files: data.files, dirs: dirs, mw: data.mw
    });
  }

  /** <summary>Mở dự án hoặc thư mục trên máy. Có .everlyn/project.json thì hiện là dự án. Không có File System Access API thì nhập một bản sao.</summary> */
  async function openFolder(){
    if (hasFS) {
      var h;
      try { h = await showDirectoryPicker({ id: 'studio-folder', mode: 'readwrite', startIn: 'documents' }); } catch(e) { return; }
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
      try { hs = await showOpenFilePicker({ id: 'studio-file', startIn: 'documents', types: [{ description: 'Lua scripts', accept: { 'text/plain': ['.lua', '.txt'] } }] }); } catch(e) { return; }
      var h = hs[0];
      var rec = await findByHandle(h) || { id: S.store.uid(), kind: 'file', name: h.name, location: 'This computer › ' + h.name, handle: h };
      rec.openFirst = h.name;
      if (!await ensurePermission(h)) { S.ui.toast('Without write permission the file cannot be saved.', 'err'); return; }
      return launch(rec);
    }
    var fl = await pickInput(filePicker, '.lua,.txt');
    if (!fl || !fl.length) return;
    var files = {};
    files[fl[0].name] = await S.readText(fl[0]);
    return launch({ id: S.store.uid(), kind: 'file', name: fl[0].name, location: 'Browser copy › ' + fl[0].name, note: 'changes stay in this browser', files: files, openFirst: fl[0].name });
  }

  /** <summary>Xuất dự án đang mở thành tệp .mwproj để sao lưu hoặc chuyển máy.</summary> */
  function exportProject(ws){
    var files = {};
    Object.keys(ws.files).forEach(function(p){ files[p] = (ws.bom[p] ? '\uFEFF' : '') + ws.files[p]; }); // giữ BOM
    var data = { format: PROJECT_FORMAT, version: 1, name: ws.rec.name, files: files, dirs: Object.keys(ws.dirs), mw: ws.metaJSON() };
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = ws.rec.name.replace(/[\\/:*?"<>|]+/g, '_') + '.mwproj';
    a.click();
    setTimeout(function(){ URL.revokeObjectURL(a.href); }, 1000);
  }
  //#endregion

  //#region [Appearance] Hộp Themes: chọn cả bộ theo Combo, hoặc chọn lẻ từng lớp
  /** <summary>Đoạn code mẫu tô màu: c = [chữ, từ khóa, chuỗi, số, chú thích] trên nền bg.</summary> */
  function codeSample(bg, c){
    return '<span class="th-code" style="background:' + bg + ';color:' + c[0] + '">' +
      '<span style="color:' + c[4] + '">-- greet</span>' +
      '<span><em style="color:' + c[1] + '">local</em> hp = <em style="color:' + c[3] + '">100</em></span>' +
      '<span>Chat:send(<em style="color:' + c[2] + '">"Hi"</em>)</span></span>';
  }

  /** <summary>Một thẻ chọn. on: đang chọn; warn: ghi chú nhỏ (vd hợp nền sáng).</summary> */
  function themeCard(kind, id, on, preview, name, note, warn){
    return '<button class="th-card' + (on ? ' on' : '') + (warn ? ' off-tone' : '') + '" data-kind="' + kind + '" data-id="' + id + '" aria-pressed="' + on + '">' +
      preview + '<b>' + esc(name) + '</b>' + (note ? '<small>' + esc(note) + '</small>' : '') + (warn ? '<small class="th-warn">' + esc(warn) + '</small>' : '') + '</button>';
  }

  /**
   * <summary>Hộp Themes. 4 tab: Combos (cả bộ), Interface, Background, Code colors (từng lớp riêng).</summary>
   * <param name="tab">'combo' | 'ui' | 'bg' | 'code' – tab mở sẵn.</param>
   */
  function appearance(tab){
    var T = S.theme, L = T.layers;
    tab = ['combo', 'ui', 'bg', 'code'].indexOf(tab) >= 0 ? tab : 'combo';
    var TABS = [['combo', 'fa-solid fa-swatchbook', 'Combos'], ['ui', 'fa-solid fa-display', 'Interface'], ['bg', 'fa-solid fa-fill-drip', 'Background'], ['code', 'fa-solid fa-code', 'Code colors']];
    var HINT = {
      combo: 'Pick a whole set at once: interface, code background and code colors. You can still change any part afterwards.',
      ui: 'Background, panels, cards and buttons of the whole app.',
      bg: 'Only the background of the code area.',
      code: 'Only the text colors of your code: keywords, strings, numbers, comments.'
    };

    /** <summary>Vẽ lại nội dung tab (thẻ xem trước phụ thuộc lựa chọn hiện tại).</summary> */
    function pane(t){
      var ui = T.current('ui'), bg = T.find('bg', T.current('bg')), code = T.find('code', T.current('code'));
      var cards = '';
      if (t === 'combo') {
        var cur = T.currentCombo();
        cards = T.combos.map(function(c){
          var u = T.find('ui', c.ui), b = T.find('bg', c.bg), k = T.find('code', c.code);
          return themeCard('combo', c.id, c.id === cur,
            '<span class="th-sw slim">' + u.sw.map(function(x){ return '<i style="background:' + x + '"></i>'; }).join('') + '</span>' + codeSample(b.c, k.pv),
            c.name, u.name + ' · ' + b.name + ' · ' + k.name);
        }).join('');
        if (!cur) cards = '<p class="th-custom"><i class="fa-solid fa-sliders"></i> Custom mix: ' + esc(T.find('ui', ui).name + ' · ' + bg.name + ' · ' + code.name) + '</p>' + cards;
      } else if (t === 'ui') {
        cards = L.ui.items.map(function(u){
          return themeCard('ui', u.id, u.id === ui, '<span class="th-sw">' + u.sw.map(function(x){ return '<i style="background:' + x + '"></i>'; }).join('') + '</span>', u.name, u.note);
        }).join('');
      } else if (t === 'bg') {
        cards = L.bg.items.map(function(b){
          return themeCard('bg', b.id, b.id === bg.id, codeSample(b.c, code.pv), b.name, b.tone === 'dark' ? 'Dark' : 'Light',
            b.tone !== code.tone ? 'Your code colors are made for ' + code.tone + ' backgrounds' : '');
        }).join('');
      } else {
        cards = L.code.items.map(function(k){
          return themeCard('code', k.id, k.id === code.id, codeSample(bg.c, k.pv), k.name, 'For ' + k.tone + ' backgrounds',
            k.tone !== bg.tone ? 'Hard to read on your ' + bg.tone + ' background' : '');
        }).join('');
      }
      return '<p>' + HINT[t] + '</p><div class="th-grid">' + cards + '</div>';
    }

    S.ui.dialog({
      title: 'Themes', wide: true,
      html: '<div class="th-tabs" role="tablist">' + TABS.map(function(x){ return '<button role="tab" data-tab="' + x[0] + '"><i class="' + x[1] + '"></i> ' + x[2] + '</button>'; }).join('') + '</div><div class="th-pane" id="thPane"></div>',
      onOpen: function(d){
        var paneEl = d.querySelector('#thPane');
        function show(t){
          tab = t;
          d.querySelectorAll('[data-tab]').forEach(function(b){ b.classList.toggle('on', b.dataset.tab === t); b.setAttribute('aria-selected', b.dataset.tab === t); });
          paneEl.innerHTML = pane(t);
        }
        show(tab);
        d.addEventListener('click', function(e){
          var tb = e.target.closest('[data-tab]');
          if (tb) { show(tb.dataset.tab); return; }
          var c = e.target.closest('.th-card');
          if (!c) return;
          if (c.dataset.kind === 'combo') T.setCombo(c.dataset.id); else T.set(c.dataset.kind, c.dataset.id);
          show(tab);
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
        '<li><b>Split editors</b>: split right or down (Ctrl+\\), drag tabs between groups or to an edge, pin and preview tabs. Your layout comes back next time.</li>' +
        '<li><b>Editor settings</b> (Ctrl+,): 10 bundled code fonts or your own, font size steps, Ctrl + mouse wheel zoom, minimap on or off.</li>' +
        '</ul><p>Coming next: Mini World API completion, go to definition, find references, unused variable warnings and type tracking.</p>'
    });
  }
  //#endregion

  S.actions = {
    hasFS: hasFS, openRecent: openRecent, newProject: newProject, newScript: newScript,
    importProject: importProject, openFolder: openFolder, openFile: openFile, exportProject: exportProject, news: news, appearance: appearance,
    /** <summary>Chạy hành động theo tên (data-act trong HTML).</summary> */
    run: function(name){
      var map = { 'new-project': newProject, 'new-script': newScript, 'import-project': importProject, 'open-folder': openFolder, 'open-file': openFile, appearance: function(){ appearance('combo'); } };
      if (map[name]) map[name]();
    }
  };
})(window.Studio = window.Studio || {});
