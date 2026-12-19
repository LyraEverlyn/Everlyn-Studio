/**
 * <summary>
 * [Actions] Các hành động tạo/mở ở màn hình Get started (cũng dùng lại trong menu File của khung editor):
 * tạo dự án Mini World và script Lua (CHỈ lưu trên máy người dùng qua File System Access API; trình duyệt không hỗ trợ thì chặn và hướng dẫn cách bật),
 * mở dự án/thư mục, mở tệp Lua, nhập/xuất .mwproj, mở lại một mục gần đây (xin lại quyền, tìm lại thư mục bị di chuyển),
 * chuyển dự án cũ còn lưu trong trình duyệt ra ổ đĩa, chọn theme giao diện và theme code (hộp Themes).
 * Mọi hành động kết thúc bằng S.shell.open(bản ghi dự án).
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';
  var esc = S.ui.esc, t = S.i18n.t, tn = S.i18n.tn;
  var hasFS = S.disk.supported;
  var PROJECT_FORMAT = 'everlyn-studio-project';

  //#region [Templates] Mẫu dự án mới
  // Cấu trúc giống Mini World: creative/<Nhóm>/<script> (Creative Tools) và ui/<Tên UI>/<Nhóm>/<script> (Chỉnh sửa UI).
  // Code ở Creative Tools và ở mỗi UI chạy riêng, không thấy biến của nhau (xem ScopeService.js).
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
   * <summary>Lưu bản ghi (cập nhật thời điểm mở) rồi mở khung editor. Lỗi (mất quyền, thư mục bị di chuyển/xóa…)
   * thì hiện nguyên nhân + cách khắc phục và cho thử lại, tìm lại thư mục hoặc gỡ khỏi danh sách.</summary>
   * <param name="rec">Bản ghi dự án.</param>
   */
  async function launch(rec){
    rec.openedAt = Date.now();
    try {
      await S.store.put(rec);
      await S.shell.open(rec);
    } catch(e) {
      console.error(e);
      if (S.recent) S.recent.refresh();
      return recover(rec, e);
    }
  }

  /** <summary>Hộp thoại khắc phục khi không mở được một mục; chạy hành động người dùng chọn.</summary> */
  async function recover(rec, err){
    if (err && err.name === 'BrowserStoredError') return migrate(rec);
    var a = await S.disk.fixDialog(err, { op: 'open', name: rec.name, project: rec.kind !== 'file',
      actions: err && err.name === 'NotAllowedError' ? ['allow', 'remove'] : ['retry', 'locate', 'remove'] });
    if (a === 'allow' || a === 'retry') return openRecent(rec);
    if (a === 'locate') return locate(rec);
    if (a === 'remove') { await S.store.del(rec.id); S.recent.refresh(); S.ui.toast(t('Removed “{0}” from the list. Nothing on your computer was deleted.', rec.name)); }
  }

  /** <summary>Chọn lại thư mục/tệp đã bị di chuyển hoặc đổi tên, rồi gắn vào mục cũ (giữ ghim, bố cục tab).</summary> */
  async function locate(rec){
    var h;
    try {
      if (rec.kind === 'file') h = (await showOpenFilePicker({ id: 'studio-file', startIn: 'documents', types: [{ description: 'Lua scripts', accept: { 'text/plain': ['.lua', '.txt'] } }] }))[0];
      else h = await pickDir({ id: 'studio-folder', mode: 'readwrite', startIn: 'documents' });
    } catch(e) { return; }
    if (!h) return;
    var dup = await findByHandle(h);
    if (dup && dup.id !== rec.id) { await S.store.del(rec.id); return openRecent(dup); }
    rec.handle = h;
    rec.location = 'This computer › ' + h.name;
    if (rec.kind === 'file') { rec.name = h.name; rec.openFirst = h.name; }
    return openRecent(rec);
  }

  /** <summary>Tìm bản ghi đã có cùng handle (tránh trùng trong danh sách gần đây).</summary> */
  async function findByHandle(h){
    var list = await S.store.all();
    for (var p of list) if (p.handle && p.handle.kind === h.kind && await p.handle.isSameEntry(h).catch(function(){ return false; })) return p;
    return null;
  }

  /** <summary>Xin quyền đọc/ghi cho handle đã lưu (trình duyệt hỏi người dùng nếu cần). Trả true khi có quyền.</summary> */
  async function ensurePermission(h){ return await S.disk.permission(h, true) === 'granted'; }

  /** <summary>Mở lại một mục trong danh sách gần đây.</summary> */
  async function openRecent(rec){
    if (!rec) return;
    if (!rec.handle) {
      if (rec.files) return migrate(rec); // dự án cũ còn nằm trong trình duyệt: chuyển ra ổ đĩa trước
      return S.ui.dialog({ title: t('Can’t reopen “{0}”', rec.name), html: '<p>' + t('This browser did not keep access to it. Open it again with <b>Open a project or folder</b> or <b>Open a Lua file</b>, then remove this entry.') + '</p>' });
    }
    if (!hasFS) return S.disk.blocked();
    var st;
    try { st = await S.disk.permission(rec.handle, true); } catch(e) { return recover(rec, e); }
    if (st !== 'granted') { var ne = new Error('Permission was not granted.'); ne.name = 'NotAllowedError'; return recover(rec, ne); }
    return launch(rec);
  }
  //#endregion

  //#region [Migrate] Dự án cũ còn lưu trong trình duyệt (bản trước của Studio) → thư mục trên máy
  /** <summary>Số script .lua của bản ghi cũ.</summary> */
  function luaCount(rec){ return Object.keys(rec.files || {}).filter(function(f){ return /\.lua$/i.test(f); }).length; }

  /**
   * <summary>Hộp thoại chuyển một dự án cũ (code nằm trong IndexedDB) ra ổ đĩa. Chỉ xóa bản trong trình duyệt
   * SAU KHI đã ghi xong ra máy. Trình duyệt không ghi được ra máy thì vẫn tải được bản sao lưu .mwproj.</summary>
   */
  async function migrate(rec){
    var n = Object.keys(rec.files || {}).length;
    var a = await S.ui.dialog({
      title: t('Move “{0}” to your computer', rec.name), wide: true,
      html: '<div class="dk-cause"><i class="fa-solid fa-box-archive"></i><p>' + esc(rec.kind === 'file'
            ? tn(n, 'An older version of Everlyn Studio kept this script ({0} file) inside the browser.', 'An older version of Everlyn Studio kept this script ({0} files) inside the browser.')
            : tn(n, 'An older version of Everlyn Studio kept this project ({0} file) inside the browser.', 'An older version of Everlyn Studio kept this project ({0} files) inside the browser.')) + ' ' +
          esc(t('Code is now saved only as real files on your computer, because the browser can delete its data at any time (clearing history, low disk space, private mode).')) + '</p></div>' +
        (hasFS
          ? '<p>' + (rec.kind === 'file' ? t('<b>Save to my computer</b> writes it as a .lua file you choose and then opens it. The browser copy is removed only after every file was written.')
              : t('<b>Save to my computer</b> writes it as a folder in your projects folder (Documents › {0}) and then opens it. The browser copy is removed only after every file was written.', HOME_DIR)) + '</p>'
          : S.disk.blockedHtml() + '<p>' + t('Until then, <b>Download backup</b> saves a .mwproj file you can import later in Chrome, Edge or Opera.') + '</p>') +
        '<div class="dk-acts">' + (hasFS ? '<button class="btn btn-primary" data-x="disk"><i class="fa-solid fa-hard-drive"></i> ' + esc(t('Save to my computer')) + '</button>' : '') +
        '<button class="btn' + (hasFS ? '' : ' btn-primary') + '" data-x="backup"><i class="fa-solid fa-file-export"></i> ' + esc(t('Download backup (.mwproj)')) + '</button></div>'
    });
    if (a === 'backup') { exportData(rec.name, rec.files || {}, rec.dirs || [], rec.mw); return; }
    if (a !== 'disk') return;
    var moved;
    try { moved = await migrateToDisk(rec); } catch(e) { console.error(e); return S.disk.fixDialog(e, { op: 'create', name: rec.name, project: rec.kind !== 'file', actions: ['retry'] }).then(function(x){ if (x === 'retry') return migrate(rec); }); }
    if (!moved) return;
    await S.store.put(moved); // ghi đè bản ghi cũ: nội dung code không còn trong trình duyệt
    S.ui.toast(t('“{0}” is now saved on your computer.', rec.name), 'ok');
    return launch(moved);
  }

  /** <summary>Ghi dự án cũ ra ổ đĩa. Trả bản ghi mới (có handle, không còn files) hoặc null nếu người dùng hủy.</summary> */
  async function migrateToDisk(rec){
    var base = { id: rec.id, kind: rec.kind, name: rec.name, pinned: rec.pinned, openedAt: rec.openedAt, note: 'Moved from the browser' };
    if (rec.kind === 'file') {
      var name = Object.keys(rec.files)[0] || rec.name, h;
      try { h = await showSaveFilePicker({ id: 'studio-file', startIn: 'documents', suggestedName: S.Workspace.baseOf(name), types: [{ description: 'Lua script', accept: { 'text/plain': ['.lua'] } }] }); } catch(e) { return null; }
      await S.disk.write(h, rec.files[name] || '');
      return Object.assign(base, { name: h.name, location: 'This computer › ' + h.name, handle: h, openFirst: h.name });
    }
    var r = await writeProjectToDisk(rec.name, rec.files || {}, rec.dirs || [], rec.mw, null, true);
    if (!r) return null;
    return Object.assign(base, { kind: 'project', name: r.name, location: r.location, handle: r.dir });
  }

  /** <summary>Các dự án cũ còn lưu trong trình duyệt (để Get started nhắc chuyển ra máy).</summary> */
  async function browserStored(){ return (await S.store.all()).filter(function(p){ return !p.handle && p.files; }); }

  /** <summary>Chuyển lần lượt mọi dự án cũ ra ổ đĩa (nút trên Get started).</summary> */
  async function migrateAll(){
    var list = await browserStored(), done = 0;
    if (!list.length) return;
    if (!hasFS) { if (list.length === 1) return migrate(list[0]); for (var b of list) exportData(b.name, b.files || {}, b.dirs || [], b.mw); S.ui.toast(t('Downloaded {0} backups (.mwproj).', list.length), 'ok'); return; }
    for (var rec of list) {
      var moved;
      try { moved = await migrateToDisk(rec); } catch(e) { console.error(e); await S.disk.fixDialog(e, { op: 'create', name: rec.name, project: true, actions: [] }); break; }
      if (!moved) break;
      await S.store.put(moved); done++;
    }
    S.recent.refresh();
    if (done) S.ui.toast(t('Moved {0} of {1} to your computer.', done, list.length), 'ok');
  }
  //#endregion

  //#region [Disk] Ghi dự án ra thư mục trên máy
  var MANIFEST_DIR = '.everlyn', MANIFEST = 'project.json';

  /** <summary>Kiểm tra tên thư mục/tệp hợp lệ trên Windows/macOS/Linux.</summary> */
  function badName(n){ return !n || /[\\/:*?"<>|]/.test(n) || /^\.+$/.test(n) || /[. ]$/.test(n); }

  //#region [Home] Thư mục chứa dự án (mặc định Documents › Everlyn Studio)
  // Người dùng chọn nơi lưu bất kỳ (như Visual Studio) lần đầu bấm Create hoặc bằng Change…; handle được nhớ trong IndexedDB,
  // dự án mới tạo thẳng vào đó, không hỏi lại. Không bắt buộc có thư mục "Everlyn Studio".
  // Sau khi mở lại trình duyệt, Chrome/Edge có thể hỏi lại quyền một lần (một cú bấm "Allow").
  var HOME_DIR = 'Everlyn Studio', HOME_ID = '__home__';

  /** <summary>Bản ghi thư mục dự án đã chọn (hoặc null).</summary> */
  async function homeRec(){ var r = await S.store.get(HOME_ID); return r && r.handle ? r : null; }

  /** <summary>Đường dẫn dễ đọc của thư mục dự án, vd "Documents › Everlyn Studio".</summary> */
  function homeLabel(r){ return (r.parent ? r.parent + ' › ' : '') + r.name; }

  /**
   * <summary>Mở hộp chọn thư mục. Hủy → null, không báo gì. Lỗi khác (vd thư mục mở sẵn không còn) → thử lại không kèm id/startIn,
   * vẫn lỗi thì báo kèm thông báo gốc của trình duyệt.</summary>
   */
  async function pickDir(opt){
    try { return await showDirectoryPicker(opt); }
    catch(e) {
      if (e && e.name === 'AbortError') return null;
      try { return await showDirectoryPicker({ mode: 'readwrite' }); }
      catch(e2) {
        if (e2 && e2.name !== 'AbortError') S.ui.toast(t('Could not open the folder picker: {0}', (e2.name || '') + ' ' + (e2.message || '')), 'err');
        return null;
      }
    }
  }

  /** <summary>App cài trên máy (Electron): { version, projectsDir } — thư mục dự án mặc định app đã tạo sẵn. Trình duyệt: null.</summary> */
  var DESK = window.everlynDesktop && window.everlynDesktop.projectsDir ? window.everlynDesktop : null;

  /**
   * <summary>Chọn nơi lưu dự án (thư mục bất kỳ, như Visual Studio) và nhớ làm nơi lưu mặc định.
   * App cài trên máy: thư mục C:\Users\<tên>\Everlyn Studio đã có sẵn và hộp chọn mở thẳng ở đó, chỉ cần bấm Select Folder.</summary>
   */
  async function pickHome(){
    if (DESK && !await S.ui.dialog({
      title: 'Confirm your projects folder', ok: 'Continue',
      html: '<p>' + t('Everlyn Studio made a folder for your projects:') + '</p><p><code>' + esc(DESK.projectsDir) + '</code></p>' +
        '<p>' + t('The next window opens in it. Just click <b>Select Folder</b> once so Studio may use it. You can pick another folder there too.') + '</p>'
    })) return null;
    // App: không truyền id để hộp chọn luôn mở ở thư mục dự án (startIn 'documents' = thư mục đó)
    var h = await pickDir(DESK ? { mode: 'readwrite', startIn: 'documents' } : { id: 'studio-home', mode: 'readwrite', startIn: 'documents' });
    if (!h) return null;
    var rec = { id: HOME_ID, kind: 'home', name: h.name, parent: '', handle: h, openedAt: 0 };
    await S.store.put(rec);
    S.ui.toast(t('New projects will be saved in “{0}”.', h.name), 'ok');
    return rec;
  }

  /** <summary>Thư mục còn tồn tại không. Handle cũ vẫn "granted" dù thư mục đã bị xóa/đổi tên/di chuyển; chỉ khi đọc mới ra NotFoundError.</summary> */
  async function exists(h){
    try { await h.keys().next(); return true; }
    catch(e) { if (e && e.name === 'NotFoundError') return false; throw e; }
  }

  /** <summary>Thư mục dự án dùng được ngay (đã có quyền ghi và còn tồn tại); chưa chọn hoặc đã mất thì hỏi chọn lại.</summary> */
  async function homeReady(){
    var r = await homeRec();
    if (r) {
      try { if (await ensurePermission(r.handle) && await exists(r.handle)) return r; } catch(e) {}
      S.ui.toast(t('The projects folder “{0}” is no longer available. Choose it again.', homeLabel(r)), 'err');
    }
    return pickHome();
  }
  //#endregion

  /**
   * <summary>Tạo thư mục dự án tên name trong thư mục dự án (Documents › Everlyn Studio, hoặc thư mục target chọn riêng), ghi các tệp và tệp mô tả .everlyn/project.json.</summary>
   * <returns>{ dir, location }, hoặc null nếu người dùng hủy / thư mục đã có nội dung.</returns>
   */
  async function writeProjectToDisk(name, files, dirs, mw, target, unique){
    // target: thư mục người dùng chọn riêng cho dự án này trong hộp tạo dự án ({ handle, name, parent })
    var home = target;
    if (home) {
      try { if (!await ensurePermission(home.handle)) home = null; } catch(e) { home = null; }
      if (home && !await exists(home.handle)) { S.ui.toast(t('The folder “{0}” no longer exists. Create the project again and choose another folder.', home.name), 'err'); return null; }
    }
    else home = await homeReady();
    if (!home) return null;
    var parent = home.handle, dir, base = name;
    try {
      for (var k = 2; ; k++) {
        dir = await parent.getDirectoryHandle(name, { create: true });
        if ((await dir.keys().next()).done) break;
        if (!unique) { S.ui.toast(t('“{0}” already exists and is not empty. Pick another name.', homeLabel(home) + ' › ' + name), 'err'); return null; }
        name = base + ' (' + k + ')'; // chuyển dự án cũ: thêm số thay vì ghi đè thư mục đã có
      }
      async function sub(path){ var h = dir; if (path) for (var part of path.split('/')) h = await h.getDirectoryHandle(part, { create: true }); return h; }
      for (var d of dirs || []) await sub(d);
      for (var p in files) {
        var i = p.lastIndexOf('/'), fh = await (await sub(i < 0 ? '' : p.slice(0, i))).getFileHandle(p.slice(i + 1), { create: true });
        await S.disk.write(fh, String(files[p] == null ? '' : files[p]));
      }
      var mf = await (await dir.getDirectoryHandle(MANIFEST_DIR, { create: true })).getFileHandle(MANIFEST, { create: true });
      var man = { format: 'everlyn-studio-manifest', version: 1, name: name, created: new Date().toISOString() };
      if (mw) man.mw = mw; // nhóm/script đang tắt
      await S.disk.write(mf, JSON.stringify(man, null, 2));
    } catch(e) {
      // Thư mục cha vẫn còn mà không tạo được: trên Windows gần như chắc chắn là Controlled folder access chặn app
      if (e && S.disk.isWindows && (e.name === 'NotFoundError' || e.name === 'NoModificationAllowedError')) { try { if (await exists(parent)) e.osBlocked = true; } catch(x) {} }
      throw e;
    }
    return { dir: dir, name: name, location: 'This computer › ' + homeLabel(home) + ' › ' + name };
  }

  /**
   * <summary>writeProjectToDisk kèm hộp lỗi. Windows chặn ghi (Controlled folder access) → nút Chọn thư mục khác (tạo lại ở đó,
   * nhớ làm nơi lưu mặc định) hoặc Mở Windows Security.</summary>
   */
  async function writeWithFix(name, files, dirs, mw, target, unique){
    for (;;) {
      try { return await writeProjectToDisk(name, files, dirs, mw, target, unique); }
      catch(e) {
        var act = await S.disk.fixDialog(e, { op: 'create', name: name, project: true, actions: e.osBlocked ? undefined : [] });
        if (act === 'winsec') { S.disk.openWinSecurity(); return null; }
        if (act !== 'pickOther') return null;
        var h = await pickDir({ id: 'studio-parent', mode: 'readwrite' });
        if (!h) return null;
        target = { handle: h, name: h.name, parent: '' };
        await S.store.put({ id: HOME_ID, kind: 'home', name: h.name, parent: '', handle: h, openedAt: 0 });
      }
    }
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
  /** <summary>Hộp thoại tạo dự án Mini World mới: một thư mục trên máy (trình duyệt không hỗ trợ thì chặn và hướng dẫn).</summary> */
  function newProject(){
    if (!hasFS) return S.disk.blocked();
    var html =
      '<label class="field-lab" for="npName">' + esc(t('Project name')) + '</label>' +
      '<div class="field"><input id="npName" value="' + esc(t('My Mini World map')) + '" spellcheck="false" maxlength="80"></div>' +
      '<p class="field-err" id="npErr" hidden></p>' +
      ('<label class="field-lab">' + esc(t('Will be saved in')) + '</label>' +
        '<div class="np-path"><i class="fa-solid fa-folder-open"></i><code id="npPath"></code><button type="button" class="btn btn-sm" id="npLocBtn"><i class="fa-regular fa-folder"></i> ' + esc(t('Change…')) + '</button></div>' +
        '<p class="field-hint" id="npHint"></p>' +
        '<label class="np-def" id="npDefWrap" hidden><input type="checkbox" id="npDef" checked> ' + esc(t('Use this folder for new projects from now on')) + '</label>') +
      '<label class="field-lab">' + esc(t('Template')) + '</label>' +
      '<div class="choice">' + Object.keys(TEMPLATES).map(function(k, i){
        return '<label><input type="radio" name="npTpl" value="' + k + '"' + (i ? '' : ' checked') + '><span><b>' + esc(t(TEMPLATES[k].label)) + '</b><small>' + esc(t(TEMPLATES[k].hint)) + '</small></span></label>';
      }).join('') + '</div>';

    // Nơi lưu của lần tạo này: thư mục chọn riêng (picked) hoặc thư mục mặc định (home, Documents › Everlyn Studio)
    var home = null, picked = null;

    /** <summary>Hiện đường dẫn đầy đủ sẽ lưu, cập nhật theo tên đang gõ; Change… chọn thư mục khác cho dự án này.</summary> */
    function showLoc(d){
      var path = d.querySelector('#npPath'), hint = d.querySelector('#npHint'), name = d.querySelector('#npName');
      if (!path) return;
      function draw(){
        var base = picked ? homeLabel(picked) : home ? homeLabel(home) : DESK ? DESK.projectsDir : t('(choose a folder)');
        path.textContent = base + ' › ' + (name.value.trim() || '…');
        hint.textContent = picked ? t('A new folder with the project name is created inside “{0}”. Browsers only show the folder name, not the full disk path.', picked.name)
          : home ? t('Your default projects folder. Click Change… to save this project somewhere else.')
          : DESK ? t('First time only: after Create, click Select Folder once to confirm this folder.')
          : t('When you click Create, choose any folder to save in. Studio remembers it for next time.');
        d.querySelector('#npDefWrap').hidden = !picked;
      }
      name.addEventListener('input', draw);
      homeRec().then(function(r){ home = r; draw(); });
      draw();
      d.querySelector('#npLocBtn').onclick = async function(){
        var start = picked ? picked.handle : home ? home.handle : 'documents', h;
        h = await pickDir({ id: 'studio-parent', mode: 'readwrite', startIn: start });
        if (!h) return;
        picked = { handle: h, name: h.name, parent: '' };
        draw();
      };
    }

    return S.ui.dialog({
      title: 'Create a new project', ok: 'Create', html: html, onOpen: showLoc,
      onOk: function(d){
        var name = d.querySelector('#npName').value.trim(), e = d.querySelector('#npErr');
        if (badName(name)) { e.textContent = t(name ? 'A folder name cannot contain \\ / : * ? " < > | or end with a dot.' : 'Please enter a project name.'); e.hidden = false; return false; }
        var def = d.querySelector('#npDef');
        return { name: name, tpl: d.querySelector('[name=npTpl]:checked').value, def: !!(def && def.checked) };
      }
    }).then(async function(v){
      if (!v) return;
      var files = TEMPLATES[v.tpl].files, dirs = {};
      (TEMPLATES[v.tpl].dirs || []).forEach(function(d){ dirs[d] = 1; });
      Object.keys(files).forEach(function(p){ for (var d = S.Workspace.parentOf(p); d; d = S.Workspace.parentOf(d)) dirs[d] = 1; });
      var first = Object.keys(files)[0], r;
      if (picked && v.def) await S.store.put({ id: HOME_ID, kind: 'home', name: picked.name, parent: '', handle: picked.handle, openedAt: 0 });
      r = await writeWithFix(v.name, files, Object.keys(dirs), null, picked);
      if (!r) return;
      return launch({ id: S.store.uid(), kind: 'project', name: v.name, location: r.location, handle: r.dir, openFirst: first });
    });
  }

  /** <summary>Tạo một script Lua trống: lưu thành tệp trên máy.</summary> */
  async function newScript(){
    if (!hasFS) return S.disk.blocked();
    var h;
    try { h = await showSaveFilePicker({ id: 'studio-file', startIn: 'documents', suggestedName: 'script.lua', types: [{ description: 'Lua script', accept: { 'text/plain': ['.lua'] } }] }); } catch(e) { return; }
    try { await S.disk.write(h, ''); } catch(e) { S.disk.fixDialog(e, { op: 'create', name: h.name, actions: [] }); return; }
    var rec = await findByHandle(h) || { id: S.store.uid(), kind: 'file', name: h.name, location: 'This computer › ' + h.name, handle: h };
    rec.openFirst = h.name;
    return launch(rec);
  }
  //#endregion

  //#region [Open]
  var filePicker = document.getElementById('filePicker');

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
    if (!hasFS) return S.disk.blocked();
    var fl = await pickInput(filePicker, '.mwproj,.json');
    if (!fl || !fl.length) return;
    var data;
    try { data = JSON.parse(await fl[0].text()); } catch(e) { data = null; }
    if (!data || data.format !== PROJECT_FORMAT || typeof data.files !== 'object') {
      S.ui.toast(t('“{0}” is not an Everlyn Studio project file.', fl[0].name), 'err');
      return;
    }
    var name = String(data.name || fl[0].name.replace(/\.(mwproj|json)$/i, '')).replace(/[\\/:*?"<>|]/g, '_');
    var dirs = Array.isArray(data.dirs) ? data.dirs : [];
    var r;
    r = await writeWithFix(name, data.files, dirs, data.mw, null, true);
    if (!r) return;
    return launch({ id: S.store.uid(), kind: 'project', name: r.name, location: r.location, note: 'Imported from ' + fl[0].name, handle: r.dir });
  }

  /** <summary>Mở dự án hoặc thư mục trên máy. Có .everlyn/project.json thì hiện là dự án.</summary> */
  async function openFolder(){
    if (!hasFS) return S.disk.blocked();
    var h;
    h = await pickDir({ id: 'studio-folder', mode: 'readwrite', startIn: 'documents' });
    if (!h) return;
    var m = await readManifest(h);
    var rec = await findByHandle(h) || { id: S.store.uid(), kind: m ? 'project' : 'folder', name: m && m.name || h.name, location: 'This computer › ' + h.name, handle: h };
    return launch(rec);
  }

  /** <summary>Mở một tệp Lua trên máy.</summary> */
  async function openFile(){
    if (!hasFS) return S.disk.blocked();
    var hs;
    try { hs = await showOpenFilePicker({ id: 'studio-file', startIn: 'documents', types: [{ description: 'Lua scripts', accept: { 'text/plain': ['.lua', '.txt'] } }] }); } catch(e) { return; }
    var h = hs[0];
    var rec = await findByHandle(h) || { id: S.store.uid(), kind: 'file', name: h.name, location: 'This computer › ' + h.name, handle: h };
    rec.openFirst = h.name;
    if (!await ensurePermission(h)) { var ne = new Error('Permission was not granted.'); ne.name = 'NotAllowedError'; return recover(rec, ne); }
    return launch(rec);
  }

  /** <summary>Xuất dự án đang mở thành tệp .mwproj để sao lưu hoặc chuyển máy.</summary> */
  function exportProject(ws){
    var files = {};
    Object.keys(ws.files).forEach(function(p){
      var txt = S.editors.textOf(p); // gồm cả nội dung chưa lưu đang mở trong editor
      files[p] = (ws.bom[p] ? '\uFEFF' : '') + (txt == null ? ws.files[p] : txt); // giữ BOM
    });
    exportData(ws.rec.name, files, Object.keys(ws.dirs), ws.metaJSON());
  }

  /** <summary>Tải về tệp .mwproj từ dữ liệu dự án.</summary> */
  function exportData(name, files, dirs, mw){
    var data = { format: PROJECT_FORMAT, version: 1, name: name, files: files, dirs: dirs, mw: mw || { disabled: [] } };
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = name.replace(/[\\/:*?"<>|]+/g, '_') + '.mwproj';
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
   * <summary>Hộp Themes. 5 tab: Combos (cả bộ), Interface, Background, Code colors (từng lớp riêng), Syntax colors (tự chỉnh từng loại chữ, SyntaxColorsView.js).</summary>
   * <param name="tab">'combo' | 'ui' | 'bg' | 'code' | 'syntax' – tab mở sẵn.</param>
   */
  function appearance(tab){
    var T = S.theme, L = T.layers;
    tab = ['combo', 'ui', 'bg', 'code', 'syntax'].indexOf(tab) >= 0 ? tab : 'combo';
    var TABS = [['combo', 'fa-solid fa-swatchbook', 'Combos'], ['ui', 'fa-solid fa-display', 'Interface'], ['bg', 'fa-solid fa-fill-drip', 'Background'], ['code', 'fa-solid fa-code', 'Code colors'], ['syntax', 'fa-solid fa-palette', 'Syntax colors']];
    var HINT = {
      combo: 'Pick a whole set at once: interface, code background and code colors. You can still change any part afterwards.',
      ui: 'Background, panels, cards and buttons of the whole app.',
      bg: 'Only the background of the code area.',
      code: 'Only the text colors of your code: keywords, strings, numbers, comments.'
    };

    /** <summary>Vẽ lại nội dung tab (thẻ xem trước phụ thuộc lựa chọn hiện tại).</summary> */
    function pane(tb){
      if (tb === 'syntax') return S.syntax.paneHtml();
      var ui = T.current('ui'), bg = T.find('bg', T.current('bg')), code = T.find('code', T.current('code'));
      var cards = '';
      if (tb === 'combo') {
        var cur = T.currentCombo();
        cards = T.combos.map(function(c){
          var u = T.find('ui', c.ui), b = T.find('bg', c.bg), k = T.find('code', c.code);
          return themeCard('combo', c.id, c.id === cur,
            '<span class="th-sw slim">' + u.sw.map(function(x){ return '<i style="background:' + x + '"></i>'; }).join('') + '</span>' + codeSample(b.c, k.pv),
            t(c.name), t(u.name) + ' · ' + t(b.name) + ' · ' + t(k.name));
        }).join('');
        if (!cur) cards = '<p class="th-custom"><i class="fa-solid fa-sliders"></i> ' + esc(t('Custom mix:') + ' ' + t(T.find('ui', ui).name) + ' · ' + t(bg.name) + ' · ' + t(code.name)) + '</p>' + cards;
      } else if (tb === 'ui') {
        cards = L.ui.items.map(function(u){
          return themeCard('ui', u.id, u.id === ui, '<span class="th-sw">' + u.sw.map(function(x){ return '<i style="background:' + x + '"></i>'; }).join('') + '</span>', t(u.name), t(u.note));
        }).join('');
      } else if (tb === 'bg') {
        cards = L.bg.items.map(function(b){
          return themeCard('bg', b.id, b.id === bg.id, codeSample(b.c, code.pv), t(b.name), t(b.tone === 'dark' ? 'Dark' : 'Light'),
            b.tone !== code.tone ? t(code.tone === 'dark' ? 'Your code colors are made for dark backgrounds' : 'Your code colors are made for light backgrounds') : '');
        }).join('');
      } else {
        cards = L.code.items.map(function(k){
          return themeCard('code', k.id, k.id === code.id, codeSample(bg.c, k.pv), t(k.name), t(k.tone === 'dark' ? 'For dark backgrounds' : 'For light backgrounds'),
            k.tone !== bg.tone ? t(bg.tone === 'dark' ? 'Hard to read on your dark background' : 'Hard to read on your light background') : '');
        }).join('');
      }
      return '<p>' + esc(t(HINT[tb])) + '</p><div class="th-grid">' + cards + '</div>';
    }

    S.ui.settingsDialog({
      title: 'Themes', tab: tab, render: pane,
      tabs: TABS.map(function(x){ return { id: x[0], icon: x[1], name: x[2] }; }),
      onShow: function(id){ tab = id; },
      onOpen: function(d, api){
        // Tab Syntax colors: tự xử lý chọn màu / kiểu chữ / xuất nhập
        S.syntax.bindPane(api.pane, api.draw);
        d.addEventListener('click', function(e){
          var c = e.target.closest('.th-card');
          if (!c || !api.pane.contains(c)) return;
          if (c.dataset.kind === 'combo') T.setCombo(c.dataset.id); else T.set(c.dataset.kind, c.dataset.id);
          api.draw();
        });
      }
    });
  }
  //#endregion

  //#region [News]
  // Hộp "What's new": mục mới của bản này ở đầu, rồi mọi thứ Studio đang có theo nhóm. Mỗi bản phát hành: sửa NEW_ITEMS
  // (và APP_VERSION trong AppLoader.js). Chuỗi có <b> là HTML tin cậy của chính Studio, bản dịch ở data/i18n/ViData.js.
  // Mẫu B (người dùng chọn 18/12): mục mới = [icon, tên, tóm tắt]; nhóm = [icon, tên, tóm tắt một dòng, [chi tiết mở bằng Xem thêm]]
  var NEW_ITEMS = [
    ['fa-solid fa-toolbox', 'Tool manager', 'browse, install and update tools from the toolbox button'],
    ['fa-solid fa-circle-user', 'Google sign-in', 'optional, at the bottom of the activity bar'],
    ['fa-solid fa-wand-magic-sparkles', 'Format menu', 'Beautify, Minify and Reformat in the top bar'],
    ['fa-solid fa-moon', 'New loading screen', 'app icon and signature']
  ];
  var ALL_ITEMS = [
    ['fa-solid fa-wand-magic-sparkles', 'Code smarts', 'API suggestions, go to definition, rename', [
      '<b>Mini World API suggestions</b> with docs in English or Vietnamese, hovers and function signatures.',
      '<b>Go to definition, find references, rename</b> (F2) and reference counts above functions.'
    ]],
    ['fa-solid fa-triangle-exclamation', 'Problems', 'warnings, problem icons, quick fixes', [
      '<b>Warnings</b> for unused variables and functions, wrong types, unknown fields and unknown events.',
      '<b>Problem icons</b> beside line numbers, the Problems panel (Ctrl+Shift+M), quick fixes and the .everlynignore file.'
    ]],
    ['fa-solid fa-cube', 'Mini World tools', 'events, IDs, API reference, color codes', [
      '<b>Register event</b> (Ctrl+Alt+E), <b>Insert ID</b> for blocks, items, creatures, enchants and skins (Ctrl+Alt+I) and the <b>API reference</b> (Ctrl+Alt+R).',
      '<b>Color codes</b> with a color picker and the <b>Format</b> menu to beautify, minify and reformat code.'
    ]],
    ['fa-solid fa-toolbox', 'Tools', 'tool manager, Google sign-in', [
      '<b>Tool manager</b> (toolbox button): browse, install and update tools, each with its own Overview and README.',
      '<b>Google sign-in</b> is optional and only used for tools.'
    ]],
    ['fa-solid fa-code', 'Editor', 'split editors, smart Enter', [
      '<b>Split editors</b> (Ctrl+\\), smart Enter that adds end and commas, indent guides and operator symbols.',
      '<b>Your session comes back</b>: tabs, cursor, scroll and folded code. Auto save is optional.'
    ]],
    ['fa-solid fa-palette', 'Look and language', 'themes, syntax colors, English/Vietnamese', [
      '<b>Themes</b>: pick a combo or mix the interface, code background and code colors, then fine-tune syntax colors.',
      '<b>English and Vietnamese</b> interface, and a <b>Windows app</b> that updates itself.'
    ]],
    ['fa-regular fa-folder-open', 'Projects', 'real folders on your computer, .mwproj', [
      '<b>Real folders</b> and .lua files on your computer (code is never kept inside the browser), import and export .mwproj.'
    ]]
  ];
  /** <summary>Hộp thoại "What's new" của phiên bản hiện tại (S.version, đặt trong AppLoader.js): mỗi nhóm một dòng, "Xem thêm" mở chi tiết nhóm đó.</summary> */
  function news(){
    var more = '<span>' + esc(t('Show more')) + '</span> <i class="fa-solid fa-chevron-down"></i>';
    S.ui.dialog({
      title: t('What\'s new in Everlyn Studio {0}', S.version || ''), wide: true,
      html: '<div class="nw">' +
        '<section class="nw-new"><h4><i class="fa-solid fa-star"></i> ' + esc(t('New in {0}', S.version || '')) + '</h4>' +
          NEW_ITEMS.map(function(x){ return '<div class="nw-row"><i class="nw-ic ' + x[0] + '"></i><span><b>' + esc(t(x[1])) + '</b> <small>· ' + esc(t(x[2])) + '</small></span></div>'; }).join('') + '</section>' +
        '<h4 class="nw-all">' + esc(t('Studio has')) + '</h4>' +
        ALL_ITEMS.map(function(g, i){
          return '<div class="nw-grp"><div class="nw-row"><span class="nw-name"><i class="' + g[0] + '"></i><span><b>' + esc(t(g[1])) + '</b> <small>· ' + esc(t(g[2])) + '</small></span></span>' +
            '<button class="nw-more" data-nw="' + i + '" aria-expanded="false">' + more + '</button></div>' +
            '<ul class="nw-det" hidden>' + g[3].map(function(x){ return '<li>' + t(x) + '</li>'; }).join('') + '</ul></div>';
        }).join('') + '</div>',
      onOpen: function(d){
        d.querySelector('.nw').addEventListener('click', function(e){
          var b = e.target.closest('[data-nw]');
          if (!b) return;
          var det = b.closest('.nw-grp').querySelector('.nw-det'), open = det.hidden;
          det.hidden = !open;
          b.setAttribute('aria-expanded', open);
          b.classList.toggle('on', open);
          b.querySelector('span').textContent = t(open ? 'Show less' : 'Show more');
        });
      }
    });
  }
  /** <summary>Số phiên bản ở góc Get started; trong app Windows thì ghi thêm bản của app nếu khác.</summary> */
  function showVersion(){
    var el = document.getElementById('stVer');
    if (!el || !S.version) return;
    var d = window.everlynDesktop, app = d && d.version && d.version !== S.version ? d.version : '';
    el.innerHTML = '<i class="fa-solid fa-moon"></i> v' + esc(S.version) + (app ? ' <small>· ' + esc(t('app {0}', app)) + '</small>' : '');
    el.hidden = false;
  }
  //#endregion

  S.actions = {
    hasFS: hasFS, openRecent: openRecent, migrate: migrate, migrateAll: migrateAll, browserStored: browserStored, luaCount: luaCount, newProject: newProject, newScript: newScript,
    importProject: importProject, openFolder: openFolder, openFile: openFile, exportProject: exportProject, news: news, showVersion: showVersion, appearance: appearance,
    /** <summary>Chạy hành động theo tên (data-act trong HTML).</summary> */
    run: function(name){
      var map = { 'new-project': newProject, 'new-script': newScript, 'import-project': importProject, 'open-folder': openFolder, 'open-file': openFile, appearance: function(){ appearance('combo'); } };
      if (map[name]) map[name]();
    }
  };
})(window.Studio = window.Studio || {});
