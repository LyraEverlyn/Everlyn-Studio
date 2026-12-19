/**
 * <summary>
 * [Shell] Khung editor kiểu VS Code: thanh menu, thanh activity, Explorer (cây tệp, kéo thả, menu chuột phải),
 * tìm trong dự án, phím tắt. Nhóm editor, tab và Monaco nằm ở EditorView.js (S.editors);
 * cài đặt font, cỡ chữ, zoom, minimap ở SettingsView.js (S.settings).
 * Explorer theo cấu trúc Mini World: Công cụ sáng tạo / Chỉnh sửa UI › UI / nhóm / script, có checkbox bật/tắt; phạm vi code ở ScopeService.js.
 * Phiên làm việc: thư mục đang mở rộng, mục đang chọn, view sidebar, ô tìm kiếm được lưu theo dự án (S.prefs 'session.&lt;id&gt;'),
 * dự án đang mở lưu ở 'lastProject' để lần sau vào trang mở lại (index.js). Chỉ lưu đường dẫn/trạng thái, không lưu code.
 * Tham chiếu (SymbolService.js), lỗi và cảnh báo (DiagnosticService.js), panel Problems (ProblemsView.js) nằm ở tệp riêng.
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';
  var esc = S.ui.esc, t = S.i18n.t, tn = S.i18n.tn, W = S.Workspace, E = S.editors;
  var $ = function(id){ return document.getElementById(id); };
  var treeEl = $('tree'), sidebar = $('sidebar');

  // Trạng thái của dự án đang mở
  var ws = null, selected = null, open = {}; // open: thư mục đang mở rộng trong cây
  var view = 'explorer';
  var sessKey = null; // 'session.<id>' của dự án đang mở

  //#region [Editors] Nối S.editors với cây tệp và thanh trạng thái
  E.hooks.active = function(path){
    scopeStatus(path);
    if (S.problems) S.problems.render(); // panel Problems: tệp đang mở lên đầu
    if (!path) return;
    selected = path; revealInTree(path); renderTree();
  };
  E.hooks.dirty = function(path, d){ treeEl.querySelectorAll('.tr-row').forEach(function(r){ if (r.dataset.p === path) r.classList.toggle('dirty', d); }); };
  // Ln/Ch và zoom nằm ở thanh dưới của từng nhóm editor (EditorBarView.js)
  E.hooks.reveal = function(p){ setView('explorer', true); revealInTree(p); selected = p; renderTree(); };
  $('stFont').onclick = S.settings.open;
  // Chuông: nhật ký thông báo; chấm vàng = có thông báo chưa xem
  $('stLog').onclick = function(){ S.ui.toggleLog($('stLog')); };
  S.ui.log.on(function(){ $('stLog').querySelector('.st-dot').hidden = !S.ui.log.unseen(); });
  E.hooks.saveState = function(){ saveStatus(); };
  //#endregion

  //#region [Disk] Trạng thái lưu trên thanh dưới, quyền truy cập, đồng bộ với thay đổi trên ổ đĩa
  // Code chỉ nằm trên máy: thanh dưới luôn cho biết đã lưu chưa, đang lưu, lưu lỗi (bấm để xem cách khắc phục),
  // mất quyền (bấm để cho phép lại), tự lưu đang bật hay tắt. Khi quay lại tab/cửa sổ, Studio đọc lại thư mục
  // để thấy tệp được sửa / thêm / xóa bởi chương trình khác.
  var stSave = $('stSave'), access = 'granted', syncing = null, lastSync = 0;
  var AUTO_LAB = { off: 'Auto save: off', delay: 'Auto save: after 1 s', focus: 'Auto save: on focus change' };

  /** <summary>Vẽ lại ô trạng thái lưu.</summary> */
  function saveStatus(){
    if (!ws) { stSave.hidden = true; return; }
    var st = E.saveState(), auto = S.settings.get('autoSave'), ic, txt, cls = '', tip;
    if (access !== 'granted') { ic = 'fa-solid fa-lock'; txt = t('No access – click to allow'); cls = 'warn'; tip = t('The browser no longer lets Everlyn Studio edit this folder. Click to allow it again.'); }
    else if (st.failed.length) { ic = 'fa-solid fa-circle-exclamation'; txt = t('{0}: not saved – how to fix', st.failed.length > 1 ? tn(st.failed.length, '{0} file', '{0} files') : W.baseOf(st.failed[0])); cls = 'err'; tip = t('Click to see why and how to fix it.'); }
    else if (st.saving) { ic = 'fa-solid fa-circle-notch fa-spin'; txt = t('Saving…'); tip = t('Writing to your computer'); }
    else if (st.dirty) { ic = 'fa-solid fa-circle'; txt = t('{0} unsaved', st.dirty); cls = 'dirty'; tip = t('Ctrl+S saves the current file, Ctrl+Alt+S saves all.') + ' ' + t(AUTO_LAB[auto]) + '.'; }
    else { ic = 'fa-solid fa-check'; txt = t('Saved'); tip = t('Every change is saved on your computer.') + ' ' + t(AUTO_LAB[auto]) + '.'; }
    if (st.gone.length && access === 'granted') tip += ' ' + tn(st.gone.length, '{0} open file was deleted on disk.', '{0} open files were deleted on disk.');
    stSave.hidden = false;
    stSave.className = 'st-btn st-save ' + cls;
    stSave.innerHTML = '<i class="' + ic + '"></i> ' + esc(txt) + (auto !== 'off' && !cls ? ' <span class="st-auto">AUTO</span>' : '');
    stSave.title = tip + ' ' + t('(click for options)');
  }

  stSave.onclick = async function(){
    if (!ws) return;
    if (access !== 'granted') { await askAccess(); return; }
    var st = E.saveState();
    if (st.failed.length) { E.fixFirst(); return; }
    var r = stSave.getBoundingClientRect(), auto = S.settings.get('autoSave');
    S.ui.menu(r.left, r.top - 8, [
      { label: 'Save all', icon: 'fa-regular fa-floppy-disk', kbd: 'Ctrl+Alt+S', run: E.saveAll },
      { label: 'Reload from disk', icon: 'fa-solid fa-rotate', run: function(){ syncDisk(true); } },
      '-',
      { label: 'Auto save: off', icon: auto === 'off' ? 'fa-solid fa-check' : '', run: function(){ S.settings.set('autoSave', 'off'); } },
      { label: 'Auto save after 1 second', icon: auto === 'delay' ? 'fa-solid fa-check' : '', run: function(){ S.settings.set('autoSave', 'delay'); } },
      { label: 'Auto save when leaving the editor', icon: auto === 'focus' ? 'fa-solid fa-check' : '', run: function(){ S.settings.set('autoSave', 'focus'); } }
    ]);
  };
  S.settings.on(function(k){ if (k === 'autoSave') saveStatus(); });

  /** <summary>Xin lại quyền sửa thư mục (cần cú bấm của người dùng), rồi đọc lại thay đổi.</summary> */
  async function askAccess(){
    var st = await ws.permission(true);
    access = st;
    saveStatus();
    if (st === 'granted') { S.ui.toast('Access allowed. You can save again.', 'ok'); syncDisk(true); }
    else S.disk.fixDialog(Object.assign(new Error('Permission was not granted.'), { name: 'NotAllowedError' }), { op: 'save', name: ws.rec.name, project: !ws.single, actions: ['allow'] })
      .then(function(a){ if (a === 'allow') askAccess(); });
  }

  /**
   * <summary>Đọc lại thư mục dự án và áp thay đổi từ bên ngoài (Mini World, editor khác, đồng bộ đám mây...).</summary>
   * <param name="loud">true: báo cả khi không có gì thay đổi (lệnh "Reload from disk").</param>
   */
  function syncDisk(loud){
    if (!ws || syncing) return syncing;
    var w = ws;
    syncing = (async function(){
      access = await w.permission(false).catch(function(){ return 'prompt'; });
      if (access !== 'granted') { saveStatus(); return; }
      var r;
      try { r = await w.rescan(); }
      catch(e) {
        if (ws !== w) return;
        if (e.name === 'NotFoundError') { // thư mục dự án bị di chuyển / xóa / ổ đĩa rút ra
          S.disk.fixDialog(e, { op: 'read', name: w.rec.name, project: !w.single, actions: ['retry'] }).then(function(a){ if (a === 'retry') syncDisk(true); });
        } else if (loud) S.disk.fixDialog(e, { op: 'read', name: w.rec.name, project: !w.single, actions: [] });
        return;
      }
      lastSync = Date.now();
      if (ws !== w) return;
      var any = r.changed.length || r.added.length || r.removed.length || r.dirsChanged;
      if (!any) { if (loud) S.ui.toast('Everything matches the files on disk.'); saveStatus(); return; }
      var d = E.diskChanged(r);
      S.scopes.attach(ws); // phân tích lại code (gợi ý, tham chiếu, Problems)
      renderTree(); scopeStatus(E.active());
      var msg = [];
      if (d.reloaded.length) msg.push(tn(d.reloaded.length, '{0} open file was updated from disk', '{0} open files were updated from disk'));
      if (d.kept.length) msg.push(t('{0} changed on disk while you have unsaved edits: saving will let you compare', d.kept.map(W.baseOf).join(', ')));
      if (d.gone.length) msg.push(t('{0} was deleted on disk: Ctrl+S creates it again', d.gone.map(W.baseOf).join(', ')));
      if (r.added.length && !msg.length) msg.push(tn(r.added.length, '{0} new file found', '{0} new files found'));
      if (msg.length) S.ui.toast(msg.join('. ') + '.', d.kept.length || d.gone.length ? 'err' : '');
      saveStatus();
    })().finally(function(){ syncing = null; });
    return syncing;
  }

  // Quay lại cửa sổ/tab: kiểm tra quyền + thay đổi trên đĩa (tối đa mỗi 1,5 giây); khi đang mở thì quét nhẹ mỗi 10 giây
  function syncSoon(){ if (ws && S.settings.get('autoRescan') !== false && !document.hidden && Date.now() - lastSync > 1500) syncDisk(false); }
  addEventListener('focus', syncSoon);
  document.addEventListener('visibilitychange', syncSoon);
  setInterval(function(){ if (ws && S.settings.get('autoRescan') !== false && !document.hidden && document.hasFocus() && Object.keys(ws.files).length <= 400) syncDisk(false); }, 10000);
  //#endregion

  //#region [Tree] Explorer theo cấu trúc Mini World
  // Hai mục gốc cố định: "Công cụ sáng tạo" (creative/<Nhóm>/<script>) và "Chỉnh sửa UI" (ui/<Tên UI>/<Nhóm>/<script>).
  // Tệp nằm ngoài hai thư mục đó (dự án cũ) hiện trong mục "Other files" như cây thư mục thường.
  // Nhóm và script có checkbox bật/tắt (lưu trong ws.meta). Code giữa các phạm vi không thấy nhau: xem ScopeService.js.
  var SC = S.scopes, LABEL = SC.LABEL, OTHER = '::other', DEFAULT_GROUP = 'Triggers';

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

  function isDir(p){ return p === 'creative' || p === 'ui' || p === OTHER || !!ws.dirs[p]; }

  /**
   * <summary>Loại của một mục trong cây.</summary>
   * <returns>'sec' (mục gốc) | 'ui' (một giao diện) | 'grp' (nhóm) | 'scr' (script) | 'dir' | 'file' (mục "Other files")</returns>
   */
  function kindOf(p){
    var dir = isDir(p), parts = p.split('/');
    if (ws.single) return dir ? 'dir' : 'file';
    if (p === 'creative' || p === 'ui' || p === OTHER) return 'sec';
    if (parts[0] === 'creative') return dir ? 'grp' : 'scr';
    if (parts[0] === 'ui') return parts.length === 2 && dir ? 'ui' : dir ? 'grp' : 'scr';
    return dir ? 'dir' : 'file';
  }

  /** <summary>Tên dễ đọc của một thư mục, vd "Chỉnh sửa UI › Đăng nhập › Bộ kích hoạt".</summary> */
  function niceDir(dir){
    if (!dir) return LABEL.other;
    var parts = dir.split('/');
    if (parts[0] === 'creative' || parts[0] === 'ui') parts[0] = LABEL[parts[0]];
    return parts.join(' › ');
  }

  /** <summary>HTML của một dòng trong cây.</summary> */
  function rowHtml(p, depth, label){
    var k = kindOf(p), dir = isDir(p), isOpen = !!open[p], name = label || W.baseOf(p);
    var cls = 'tr-row k-' + k + (dir && !isOpen ? ' shut' : '') + (selected === p ? ' sel' : '') + (!dir && E.isDirty(p) ? ' dirty' : '');
    var chk = '', ic = '', add = '';
    if (k === 'grp' || k === 'scr' || (k === 'ui' && ws.selfOff(p))) { // UI không có checkbox (như trong game), trừ khi đã bị tắt từ trước
      var self = !ws.selfOff(p);
      if (!self) cls += ' off'; else if (!ws.enabled(p)) cls += ' off-in';
      chk = '<span class="tr-chk' + (self ? ' on' : '') + '" role="checkbox" aria-checked="' + self + '" title="' + esc(t(self ? 'Enabled. Click to disable (disabled code does not run in the game)' : 'Disabled. Click to enable')) + '"><i class="fa-solid fa-check"></i></span>';
    } else if (k === 'dir') ic = '<i class="ic dir fa-regular fa-folder' + (isOpen ? '-open' : '') + '"></i>';
    else if (k === 'file') { var fi = S.ui.fileIcon(p); ic = '<i class="ic ' + fi.cls + ' ' + fi.ic + '"></i>'; }
    if (k === 'scr' && !/\.lua$/i.test(p)) { var f2 = S.ui.fileIcon(p); ic = '<i class="ic ' + f2.cls + ' ' + f2.ic + '"></i>'; }
    if (p === 'creative') add = '<span class="tr-add" data-add="group" title="' + esc(t('New group')) + '"><i class="fa-solid fa-plus"></i></span>';
    else if (p === 'ui') add = '<span class="tr-add" data-add="ui" title="' + esc(t('New UI')) + '"><i class="fa-solid fa-plus"></i></span>';
    else if (k === 'ui') add = '<span class="tr-add" data-add="group" title="' + esc(t('New group in {0}', name)) + '"><i class="fa-solid fa-plus"></i></span>';
    else if (k === 'grp') add = '<span class="tr-add" data-add="script" title="' + esc(t('New script in {0}', name)) + '"><i class="fa-solid fa-plus"></i></span>';
    return '<button class="' + cls + '" role="treeitem"' + (dir ? ' aria-expanded="' + isOpen + '" data-dir' : '') + (k === 'sec' ? '' : ' draggable="true"') +
      ' data-p="' + esc(p) + '" style="--d:' + depth + '">' + (dir ? '<i class="chev fa-solid fa-chevron-down"></i>' : '<i class="chev"></i>') +
      chk + ic + '<span class="nm">' + esc(name) + '</span>' + add + '</button>';
  }

  function renderTree(){
    if (S.diagnostics) S.diagnostics.schedule(); // tệp thêm/xóa/đổi tên, bật/tắt script: chẩn đoán lại
    if (!ws) {
      treeEl.innerHTML = '<div class="tr-empty">' + esc(t('You have not yet opened a folder.')) + '<br>' +
        '<button class="btn btn-primary" data-act="open-folder">' + esc(t('Open folder')) + '</button> <button class="btn" data-act="new-project">' + esc(t('New project')) + '</button></div>';
      return;
    }
    var html = '', tree = buildTree();
    function walk(node, depth){
      Object.keys(node.dirs).sort(cmp).forEach(function(name){
        var d = node.dirs[name];
        html += rowHtml(d.path, depth);
        if (open[d.path]) walk(d, depth + 1);
      });
      node.files.sort(function(a, b){ return cmp(W.baseOf(a), W.baseOf(b)); }).forEach(function(p){ html += rowHtml(p, depth); });
    }
    if (ws.single) { walk(tree, 0); treeEl.innerHTML = html; saveUi(); return; }

    [['creative', 'No groups yet. Add one with +.'], ['ui', 'No UI yet. Add one with +.']].forEach(function(s){
      var node = tree.dirs[s[0]];
      html += rowHtml(s[0], 0, LABEL[s[0]]);
      if (!open[s[0]]) return;
      if (node && (Object.keys(node.dirs).length || node.files.length)) walk(node, 1);
      else html += '<div class="tr-hint" style="--d:1">' + esc(t(s[1])) + '</div>';
    });
    // Tệp ngoài creative/ và ui/ (dự án tạo trước khi có cấu trúc Mini World)
    var rest = { dirs: {}, files: tree.files };
    Object.keys(tree.dirs).forEach(function(n){ if (n !== 'creative' && n !== 'ui') rest.dirs[n] = tree.dirs[n]; });
    if (rest.files.length || Object.keys(rest.dirs).length) {
      html += rowHtml(OTHER, 0, LABEL.other);
      if (open[OTHER]) walk(rest, 1);
    }
    treeEl.innerHTML = html;
    saveUi();
  }

  function cmp(a, b){ return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }); }

  /** <summary>Mở rộng các thư mục cha (và mục gốc) để thấy tệp.</summary> */
  function revealInTree(path){
    for (var d = W.parentOf(path); d; d = W.parentOf(d)) open[d] = 1;
    var top = path.split('/')[0];
    open[top === 'creative' || top === 'ui' ? top : OTHER] = 1;
  }

  /** <summary>Mở sẵn mọi mục gốc, UI và nhóm khi mở dự án.</summary> */
  function openDefaults(){
    open = {}; open.creative = open.ui = open[OTHER] = 1;
    Object.keys(ws.dirs).forEach(function(d){ var t = d.split('/')[0]; if (t === 'creative' || t === 'ui' || d.indexOf('/') < 0) open[d] = 1; });
  }

  /** <summary>Thư mục đích khi tạo mới ở mục "Other files": thư mục đang chọn, hoặc thư mục chứa tệp đang chọn.</summary> */
  function targetDir(){
    if (!selected || selected === OTHER) return '';
    return ws.dirs[selected] ? selected : W.parentOf(selected);
  }

  /** <summary>Thư mục sẽ chứa script mới, theo mục đang chọn. null = chưa xác định (dùng nhóm mặc định của Công cụ sáng tạo).</summary> */
  function scriptDir(){
    if (!selected) return null;
    if (selected === OTHER) return '';
    var dir = isDir(selected) ? selected : W.parentOf(selected), k = dir ? kindOf(dir) : 'dir';
    if (k === 'grp' || k === 'dir') return dir;
    if (dir === 'creative') return 'creative/' + DEFAULT_GROUP;
    if (k === 'ui') return dir + '/' + DEFAULT_GROUP;
    return null;
  }

  /** <summary>Kiểm tra tên tệp/thư mục hợp lệ và không trùng. flat = không cho dấu / (tên nhóm, UI, script trong nhóm).</summary> */
  function nameError(dir, name, self, flat){
    if (!name) return t('Please enter a name.');
    if (flat && name.indexOf('/') >= 0) return t('The name cannot contain /.');
    if (/[\\:*?"<>|]/.test(name) || /^\/|\/$|\/\//.test(name) || name.split('/').some(function(p){ return p === '.' || p === '..' || /^\./.test(p); })) return t('This name is not valid.');
    var p = (dir ? dir + '/' : '') + name;
    if (p !== self && ws.exists(p)) return t('A file or folder “{0}” already exists here.', name);
    return '';
  }

  async function newFile(dirArg){
    if (!ws) return S.actions.newScript();
    if (ws.single) { S.ui.toast('A single opened file has no folder. Open a folder to add scripts.'); return; }
    var dir = typeof dirArg === 'string' ? dirArg : scriptDir();
    if (dir == null) dir = 'creative/' + DEFAULT_GROUP;
    var flat = dir.split('/')[0] === 'creative' || dir.split('/')[0] === 'ui';
    var name = await S.ui.prompt('New script', t('File name in {0}', niceDir(dir)), 'script.lua', function(v){
      if (v && !/\.[a-z0-9]+$/i.test(v)) v += '.lua';
      return nameError(dir, v, null, flat);
    });
    if (!name) return;
    if (!/\.[a-z0-9]+$/i.test(name)) name += '.lua';
    var p = (dir ? dir + '/' : '') + name;
    try {
      if (W.parentOf(p)) await ws.mkdir(W.parentOf(p));
      await ws.write(p, '');
    } catch(e) { S.ui.toast(t('Could not create {0}: {1}', name, e.message), 'err'); return; }
    revealInTree(p); E.open(p);
  }

  /** <summary>Tạo thư mục; parent là creative, ui/&lt;UI&gt; (nhóm) hoặc thư mục ở "Other files".</summary> */
  async function makeDir(parent, title, label, def){
    var name = await S.ui.prompt(title, label, def && !ws.exists(parent + '/' + def) ? def : '', function(v){ return nameError(parent, v, null, true); });
    if (!name) return null;
    var p = (parent ? parent + '/' : '') + name;
    try { await ws.mkdir(p); } catch(e) { S.ui.toast(t('Could not create “{0}”: {1}', name, e.message), 'err'); return null; }
    revealInTree(p + '/x'); open[p] = 1; selected = p; renderTree();
    return p;
  }

  /** <summary>Thêm nhóm (như "Bộ kích hoạt") vào Công cụ sáng tạo hoặc vào một UI.</summary> */
  function newGroup(parent){ return makeDir(parent, 'New group', t('Group name in {0}', niceDir(parent)), DEFAULT_GROUP); }

  /** <summary>Thêm một UI (giao diện) vào Chỉnh sửa UI, kèm nhóm mặc định. Code của mỗi UI chạy riêng.</summary> */
  async function newUI(){
    var p = await makeDir('ui', 'New UI', 'UI name (code of each UI runs on its own and cannot see other UIs)', '');
    if (!p) return;
    try { await ws.mkdir(p + '/' + DEFAULT_GROUP); } catch(e) {}
    open[p + '/' + DEFAULT_GROUP] = 1; renderTree();
  }

  /** <summary>Nút thư mục trên đầu Explorer: tạo nhóm / UI / thư mục tùy mục đang chọn.</summary> */
  function newFolder(){
    if (!ws || ws.single) { S.ui.toast('Open a folder or a project to add groups.'); return; }
    var p = selected || '', top = p.split('/')[0];
    if (p === OTHER || (p && top !== 'creative' && top !== 'ui')) {
      var dir = targetDir();
      return makeDir(dir, 'New folder', t('Folder name in {0}', niceDir(dir)), '');
    }
    if (p === 'ui') return newUI();
    if (top === 'ui') return newGroup(p.split('/').slice(0, 2).join('/'));
    return newGroup('creative');
  }

  async function renameEntry(path){
    if (ws.single) { S.ui.toast('Rename the file on your computer, then open it again.'); return; }
    if (kindOf(path) === 'sec') return;
    var dir = W.parentOf(path), k = kindOf(path);
    var name = await S.ui.prompt('Rename', 'New name', W.baseOf(path), function(v){ return nameError(dir, v, path, k !== 'dir' && k !== 'file'); });
    if (!name || name === W.baseOf(path)) return;
    moveEntry(path, (dir ? dir + '/' : '') + name);
  }

  /** <summary>Đổi tên/di chuyển, giữ nguyên tab và nội dung chưa lưu. Báo khi script đổi sang phạm vi khác.</summary> */
  async function moveEntry(from, to){
    if (to === from || to.indexOf(from + '/') === 0) return;
    if (ws.exists(to)) { S.ui.toast(t('“{0}” already exists there.', W.baseOf(to)), 'err'); return; }
    var moved;
    try { moved = await ws.rename(from, to); } catch(e) { S.ui.toast(t('Could not move {0}: {1}', W.baseOf(from), e.message), 'err'); return; }
    E.renamed(moved);
    if (open[from]) { delete open[from]; open[to] = 1; }
    selected = to; revealInTree(to);
    renderTree(); scopeStatus(E.active());
    var a = SC.scopeOf(from), b = SC.scopeOf(to);
    if (a.id !== b.id && Object.keys(moved).some(function(p){ return /\.lua$/i.test(p); }))
      S.ui.toast(t('Moved to {0}. This code now runs there and no longer sees {1}.', b.label, a.label));
  }

  async function deleteEntry(path){
    if (ws.single) { S.ui.toast('Delete the file on your computer instead.'); return; }
    if (kindOf(path) === 'sec') return;
    var dir = isDir(path);
    var ok = await S.ui.confirm(t('Delete “{0}”?', W.baseOf(path)), dir ? 'The folder and everything in it will be deleted from your computer. This cannot be undone.' : 'This file will be deleted from your computer. This cannot be undone.', 'Delete');
    if (!ok) return;
    try { await ws.remove(path); } catch(e) { S.ui.toast(t('Could not delete: {0}', e.message), 'err'); return; }
    E.openPaths().filter(function(p){ return p === path || p.indexOf(path + '/') === 0; }).forEach(function(p){ E.closePath(p, true); }); // không hỏi lưu tệp đã xóa
    if (selected === path) selected = null;
    renderTree();
  }

  /** <summary>Bật/tắt nhóm hoặc script (checkbox). Code bị tắt không chạy trong game và không được gợi ý ở tệp khác.</summary> */
  async function toggleEntry(path){
    try { await ws.setEnabled(path, ws.selfOff(path)); } catch(e) { S.ui.toast(t('Could not save the setting: {0}', e.message), 'err'); }
    renderTree(); scopeStatus(E.active());
  }

  function copy(text){ if (navigator.clipboard) navigator.clipboard.writeText(text).then(function(){ S.ui.toast('Path copied.'); }); }

  /** <summary>Chạy nút + trên một dòng.</summary> */
  function addFrom(p, what){
    selected = p;
    if (what === 'ui') return newUI();
    if (what === 'group') return newGroup(p);
    if (what === 'script') return newFile(p);
  }

  treeEl.addEventListener('click', function(e){
    var r = e.target.closest('.tr-row');
    if (!r) return;
    var p = r.dataset.p, chk = e.target.closest('.tr-chk'), add = e.target.closest('.tr-add');
    selected = p;
    if (chk) { toggleEntry(p); return; }
    if (add) { addFrom(p, add.dataset.add); return; }
    if ('dir' in r.dataset) { open[p] ? delete open[p] : (open[p] = 1); renderTree(); }
    else E.open(p, { preview: e.detail < 2 });
  });
  // Nhấp đôi: mở hẳn (không phải tab xem trước)
  treeEl.addEventListener('dblclick', function(e){ var r = e.target.closest('.tr-row'); if (r && !('dir' in r.dataset) && !e.target.closest('.tr-chk')) E.open(r.dataset.p); });

  treeEl.addEventListener('contextmenu', function(e){
    if (!ws) return;
    e.preventDefault();
    var r = e.target.closest('.tr-row'), p = r ? r.dataset.p : null, k = p ? kindOf(p) : null, items = [];
    selected = p; renderTree();
    var top = p ? p.split('/')[0] : '';
    if (ws.single) items.push({ label: 'Open a folder to add scripts', icon: 'fa-regular fa-folder-open', run: function(){ S.actions.openFolder(); } });
    else if (p === 'ui') items.push({ label: 'New UI…', icon: 'fa-regular fa-window-maximize', run: newUI });
    else if (p === 'creative') items.push({ label: 'New group…', icon: 'fa-regular fa-folder', run: function(){ newGroup('creative'); } }, { label: 'New script…', icon: 'fa-regular fa-file', kbd: 'Alt+N', run: newFile });
    else if (k === 'ui') items.push({ label: 'New group…', icon: 'fa-regular fa-folder', run: function(){ newGroup(p); } }, { label: 'New script…', icon: 'fa-regular fa-file', kbd: 'Alt+N', run: newFile });
    else if (top === 'creative' || top === 'ui') items.push({ label: 'New script…', icon: 'fa-regular fa-file', kbd: 'Alt+N', run: newFile });
    else items.push({ label: 'New script…', icon: 'fa-regular fa-file', kbd: 'Alt+N', run: newFile }, { label: 'New folder…', icon: 'fa-regular fa-folder', run: newFolder });
    if (k === 'grp' || k === 'scr') items.push('-', { label: ws.selfOff(p) ? 'Enable' : 'Disable', icon: ws.selfOff(p) ? 'fa-regular fa-square-check' : 'fa-regular fa-square', run: function(){ toggleEntry(p); } });
    // Dự án cũ: đưa mục ở "Other files" vào Công cụ sáng tạo
    if ((k === 'dir' || k === 'file') && p.indexOf('/') < 0) items.push({ label: t('Move into {0}', LABEL.creative), icon: 'fa-solid fa-wand-magic-sparkles', run: function(){
      moveEntry(p, k === 'dir' ? 'creative/' + p : 'creative/' + DEFAULT_GROUP + '/' + p);
    } });
    if (p && k !== 'sec') {
      if (!isDir(p)) items.push('-', { label: 'Open to the side', icon: 'fa-solid fa-table-columns', run: function(){ openSide(p); } });
      items.push('-',
        { label: 'Rename…', icon: 'fa-solid fa-i-cursor', kbd: 'F2', run: function(){ renameEntry(p); } },
        { label: 'Delete', icon: 'fa-regular fa-trash-can', kbd: 'Del', danger: true, run: function(){ deleteEntry(p); } },
        '-',
        { label: 'Copy path', icon: 'fa-regular fa-clipboard', run: function(){ copy(p); } });
    }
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
    else if (e.key === ' ' && (kindOf(p) === 'grp' || kindOf(p) === 'scr')) { e.preventDefault(); toggleEntry(p); return; }
    else return;
    treeEl.querySelectorAll('.tr-row.sel').forEach(function(x){ x.classList.remove('sel'); });
    document.activeElement.classList.add('sel');
  });

  /**
   * <summary>Có được thả from vào thư mục dir không. Giữ đúng cấu trúc Mini World:
   * UI chỉ nằm trong Chỉnh sửa UI; trong ui/ chỉ có UI; script nằm trong nhóm (hoặc ở "Other files").</summary>
   */
  function canDrop(from, dir){
    var fk = kindOf(from), dk = dir ? kindOf(dir) : 'root';
    if (fk === 'sec') return false;
    if (fk === 'ui') return dir === 'ui';
    if (dir === 'ui') return false;
    if (fk === 'scr' || fk === 'file') return dk === 'grp' || dk === 'dir' || dk === 'root';
    return dk !== 'scr' && dk !== 'file';
  }

  /** <summary>Thư mục đích khi thả lên một dòng (thả lên tệp = thư mục chứa nó).</summary> */
  function dropDir(r){
    if (!r) return '';
    var p = r.dataset.p;
    if (p === OTHER) return '';
    return 'dir' in r.dataset ? p : W.parentOf(p);
  }

  // Kéo thả tệp/thư mục vào thư mục khác (thả vào chỗ trống = "Other files")
  var dragPath = null;
  treeEl.addEventListener('dragstart', function(e){
    var r = e.target.closest('.tr-row');
    if (!r) return;
    if (!('dir' in r.dataset)) E.dragFile = r.dataset.p; // thả vào vùng editor để mở (mép = chia màn hình)
    if (!ws.single) dragPath = r.dataset.p;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('application/x-everlyn-file', r.dataset.p);
  });
  treeEl.addEventListener('dragover', function(e){
    if (!dragPath) return;
    treeEl.querySelectorAll('.drop').forEach(function(x){ x.classList.remove('drop'); });
    var r = e.target.closest('.tr-row'), dir = dropDir(r);
    if (!canDrop(dragPath, dir)) { e.dataTransfer.dropEffect = 'none'; return; }
    e.preventDefault();
    var row = r && treeEl.querySelector('.tr-row[data-p="' + CSS.escape(dir || OTHER) + '"]');
    if (row) row.classList.add('drop');
  });
  treeEl.addEventListener('dragleave', function(e){ if (!treeEl.contains(e.relatedTarget)) treeEl.querySelectorAll('.drop').forEach(function(x){ x.classList.remove('drop'); }); });
  treeEl.addEventListener('drop', function(e){
    if (!dragPath) return;
    e.preventDefault();
    var dir = dropDir(e.target.closest('.tr-row')), from = dragPath; dragPath = null;
    treeEl.querySelectorAll('.drop').forEach(function(x){ x.classList.remove('drop'); });
    if (canDrop(from, dir) && W.parentOf(from) !== dir) moveEntry(from, (dir ? dir + '/' : '') + W.baseOf(from));
  });
  treeEl.addEventListener('dragend', function(){ dragPath = null; E.dragFile = null; });

  /** <summary>Thanh trạng thái: phạm vi code của tệp đang mở (và cảnh báo khi tệp đang tắt).</summary> */
  function scopeStatus(path){
    var el = $('stScope');
    if (!ws || ws.single || !path || !(path in ws.files)) { el.hidden = true; return; }
    var sc = SC.scopeOf(path), on = ws.enabled(path);
    el.hidden = false;
    el.classList.toggle('off', !on);
    el.innerHTML = '<i class="fa-solid ' + (sc.kind === 'ui' ? 'fa-window-maximize' : sc.kind === 'creative' ? 'fa-wand-magic-sparkles' : 'fa-folder') + '"></i> ' + esc(sc.label) + (on ? '' : ' · ' + esc(t('disabled')));
    el.title = on ? t('Code here only sees code in {0}.', sc.label) : t('This script is disabled and does not run in the game.');
  }
  //#endregion

  //#region [Search] Tìm trong dự án
  var findInput = $('findInput'), findResults = $('findResults'), findTimer;

  function runFind(){
    var q = findInput.value;
    if (!ws || q.length < 2) { findResults.innerHTML = ''; return; }
    var low = q.toLowerCase(), html = '', total = 0;
    Object.keys(ws.files).sort(cmp).forEach(function(p){
      var text = E.textOf(p), hits = '';
      if (text == null) text = ws.files[p];
      text.split('\n').forEach(function(line, i){
        if (total >= 500 || line.toLowerCase().indexOf(low) < 0) return;
        total++;
        hits += '<button class="fr-hit" data-p="' + esc(p) + '" data-l="' + (i + 1) + '"><b>' + (i + 1) + '</b>' + esc(line.trim().slice(0, 160)) + '</button>';
      });
      if (hits) html += '<div class="fr-file">' + esc(p) + '</div>' + hits;
    });
    findResults.innerHTML = html || '<p class="tr-empty">' + esc(t('No results.')) + '</p>';
  }
  findInput.addEventListener('input', function(){ clearTimeout(findTimer); findTimer = setTimeout(runFind, 150); saveUi(); });
  findResults.addEventListener('click', function(e){ var h = e.target.closest('.fr-hit'); if (h) E.open(h.dataset.p, { line: +h.dataset.l }); });
  //#endregion

  //#region [Views] Explorer / Search, sidebar
  /** <summary>Chuyển view của sidebar. Bấm lại view đang mở thì ẩn sidebar (trừ khi force).</summary> */
  function setView(v, force){
    if (!force && view === v && !sidebar.classList.contains('closed')) { sidebar.classList.add('closed'); markView(null); saveUi(); return; }
    view = v;
    sidebar.classList.remove('closed');
    $('sbTitle').textContent = t(v === 'search' ? 'Search' : 'Explorer');
    $('sbSearch').hidden = v !== 'search';
    treeEl.hidden = $('sbProject').hidden = v === 'search';
    document.querySelector('.sb-acts').hidden = v === 'search';
    markView(v);
    if (v === 'search') { findInput.focus(); findInput.select(); runFind(); }
    saveUi();
  }
  function markView(v){ document.querySelectorAll('.ac-item[data-view]').forEach(function(b){ b.classList.toggle('on', b.dataset.view === v); }); }
  function toggleSidebar(){ var c = sidebar.classList.toggle('closed'); markView(c ? null : view); saveUi(); }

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
  function editorAction(id){ return function(){ E.trigger(id); }; }
  /** <summary>Mở tệp ở nhóm bên phải (tạo nhóm mới nếu chưa có).</summary> */
  function openSide(p){ E.open(p).then(function(){ E.split('right'); }); }
  var MENUS = {
    file: function(){ return [
      { label: 'New project…', icon: 'fa-solid fa-cube', run: function(){ leave().then(function(ok){ if (ok) S.actions.newProject(); }); } },
      { label: 'New script…', icon: 'fa-regular fa-file-code', kbd: 'Alt+N', run: newFile },
      '-',
      { label: 'Open project or folder…', icon: 'fa-regular fa-folder-open', run: function(){ leave().then(function(ok){ if (ok) S.actions.openFolder(); }); } },
      { label: 'Open Lua file…', icon: 'fa-solid fa-moon', run: function(){ leave().then(function(ok){ if (ok) S.actions.openFile(); }); } },
      { label: 'Import .mwproj…', icon: 'fa-solid fa-file-import', run: function(){ leave().then(function(ok){ if (ok) S.actions.importProject(); }); } },
      '-',
      { label: 'Save', icon: 'fa-regular fa-floppy-disk', kbd: 'Ctrl+S', run: function(){ E.save(); } },
      { label: 'Save all', icon: '', kbd: 'Ctrl+Alt+S', run: E.saveAll },
      { label: 'Export project (.mwproj)', icon: 'fa-solid fa-file-export', run: function(){ if (ws) S.actions.exportProject(ws); } },
      '-',
      { label: 'Close editor', icon: 'fa-solid fa-xmark', kbd: 'Ctrl+W / Alt+W', run: E.closeActive },
      { label: 'Reopen closed editor', icon: 'fa-solid fa-rotate-left', kbd: 'Alt+Shift+T', run: E.reopen },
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
      { label: 'Go to definition', icon: 'fa-solid fa-arrow-right-to-bracket', kbd: 'F12', run: editorAction('editor.action.revealDefinition') },
      { label: 'Peek references', icon: 'fa-solid fa-list-ul', kbd: 'Shift+F12', run: editorAction('editor.action.referenceSearch.trigger') },
      { label: 'Rename symbol', icon: 'fa-solid fa-i-cursor', kbd: 'F2', run: editorAction('editor.action.rename') },
      { label: 'Quick fix', icon: 'fa-regular fa-lightbulb', kbd: 'Ctrl+.', run: editorAction('editor.action.quickFix') },
      '-',
      { label: 'Register event…', icon: 'fa-solid fa-bolt', kbd: S.settings.get('eventKey'), run: function(){ S.mwEvents.form(); } },
      { label: 'Insert ID…', icon: 'fa-solid fa-hashtag', kbd: S.settings.get('idKey'), run: function(){ S.mwIds.form(); } },
      { label: 'Toggle line comment', icon: 'fa-solid fa-hashtag', kbd: 'Ctrl+/', run: editorAction('editor.action.commentLine') },
      { label: 'Command palette', icon: 'fa-solid fa-terminal', kbd: 'F1', run: editorAction('editor.action.quickCommand') }
    ]; },
    view: function(){ return [
      { label: 'Explorer', icon: 'fa-regular fa-copy', kbd: 'Ctrl+Shift+E', run: function(){ setView('explorer', true); } },
      { label: 'Search', icon: 'fa-solid fa-magnifying-glass', kbd: 'Ctrl+Shift+F', run: function(){ setView('search', true); } },
      { label: 'Toggle sidebar', icon: 'fa-solid fa-table-columns', kbd: 'Ctrl+B', run: toggleSidebar },
      { label: 'Problems', icon: 'fa-solid fa-triangle-exclamation', kbd: 'Ctrl+Shift+M', run: function(){ S.problems.toggle(); } },
      '-',
      { label: 'Theme combos…', icon: 'fa-solid fa-swatchbook', run: function(){ S.actions.appearance('combo'); } },
      { label: 'Interface theme…', icon: 'fa-solid fa-display', run: function(){ S.actions.appearance('ui'); } },
      { label: 'Code background…', icon: 'fa-solid fa-fill-drip', run: function(){ S.actions.appearance('bg'); } },
      { label: 'Code colors…', icon: 'fa-solid fa-code', run: function(){ S.actions.appearance('code'); } },
      { label: 'Syntax colors…', icon: 'fa-solid fa-palette', run: function(){ S.actions.appearance('syntax'); } },
      '-',
      { label: 'Split editor right', icon: 'fa-solid fa-table-columns', kbd: 'Ctrl+\\', run: function(){ E.split('right'); } },
      { label: 'Split editor down', icon: 'fa-solid fa-table-columns fa-rotate-90', run: function(){ E.split('down'); } },
      { label: 'Move editor to next group', icon: 'fa-solid fa-angles-right', kbd: 'Ctrl+Alt+→', run: function(){ E.moveActive(1); } },
      { label: 'Move editor to previous group', icon: 'fa-solid fa-angles-left', kbd: 'Ctrl+Alt+←', run: function(){ E.moveActive(-1); } },
      { label: 'Close group', icon: 'fa-regular fa-square-minus', run: E.closeGroup },
      { label: 'Maximize group', icon: 'fa-solid fa-up-right-and-down-left-from-center', run: E.toggleMax },
      { label: 'Even group sizes', icon: 'fa-solid fa-grip-lines-vertical', run: E.even },
      { label: 'Flip layout', icon: 'fa-solid fa-arrows-rotate', kbd: 'Alt+Shift+0', run: E.flip },
      '-',
      { label: 'Zoom in', icon: 'fa-solid fa-magnifying-glass-plus', kbd: 'Ctrl+=', run: function(){ S.settings.zoom(1); } },
      { label: 'Zoom out', icon: 'fa-solid fa-magnifying-glass-minus', kbd: 'Ctrl+-', run: function(){ S.settings.zoom(-1); } },
      { label: 'Reset zoom', icon: '', kbd: 'Ctrl+0', run: function(){ S.settings.zoom(0); } },
      { label: 'Fold all', icon: 'fa-solid fa-compress', kbd: 'Ctrl+K Ctrl+0', run: editorAction('editor.foldAll') },
      { label: 'Unfold all', icon: 'fa-solid fa-expand', kbd: 'Ctrl+K Ctrl+J', run: editorAction('editor.unfoldAll') },
      { label: 'Fold all regions', icon: 'fa-solid fa-layer-group', kbd: 'Ctrl+K Ctrl+8', run: editorAction('editor.foldAllMarkerRegions') },
      { label: 'Fold all doc comments', icon: 'fa-regular fa-comment-dots', kbd: 'Ctrl+K Ctrl+/', run: editorAction('editor.foldAllBlockComments') },
      '-',
      { label: 'Word wrap', icon: S.settings.get('wrap') === 'on' ? 'fa-solid fa-check' : 'fa-solid fa-paragraph', kbd: 'Alt+Z', run: toggleWrap },
      { label: 'Minimap', icon: S.settings.get('minimap') ? 'fa-solid fa-check' : 'fa-regular fa-map', run: toggleMinimap },
      { label: 'Editor settings…', icon: 'fa-solid fa-gear', kbd: 'Ctrl+,', run: S.settings.open },
      { label: 'Features on / off…', icon: 'fa-solid fa-toggle-on', run: function(){ S.settings.open('features'); } },
      { label: 'Export settings…', icon: 'fa-solid fa-file-export', run: function(){ S.settings.exportAll(); } },
      { label: 'Import settings…', icon: 'fa-solid fa-file-import', run: function(){ S.settings.importAll(); } }
    ]; },
    api: function(){
      function ref(t){ return function(){ S.mwRef.open(t); }; }
      return [
        { label: 'API reference…', icon: 'fa-solid fa-book-open', kbd: S.settings.get('apiKey'), run: function(){ S.mwRef.open(); } },
        '-',
        { label: 'Modules and functions', icon: 'fa-solid fa-cubes', run: ref('mod') },
        { label: 'Events', icon: 'fa-solid fa-bolt', run: ref('ev') },
        { label: 'Enums and constants', icon: 'fa-solid fa-list-ol', run: ref('enum') },
        { label: 'Globals', icon: 'fa-solid fa-globe', run: ref('glob') },
        { label: 'Trigger (internal)', icon: 'fa-solid fa-gears', run: ref('trig') },
        { label: 'Lua library', icon: 'fa-solid fa-moon', run: ref('lua') },
        '-',
        { label: 'Blocks', icon: 'fa-solid fa-cube', run: ref('block') },
        { label: 'Items', icon: 'fa-solid fa-gem', run: ref('item') },
        { label: 'Creatures', icon: 'fa-solid fa-paw', run: ref('creature') },
        { label: 'Enchantments', icon: 'fa-solid fa-wand-magic-sparkles', run: ref('enchant') },
        { label: 'Skins', icon: 'fa-solid fa-shirt', run: ref('skin') },
        { label: 'Color codes', icon: 'fa-solid fa-palette', run: ref('color') },
        '-',
        { label: 'Register event…', icon: 'fa-solid fa-bolt', kbd: S.settings.get('eventKey'), run: function(){ S.mwEvents.form(); } },
        { label: 'Insert ID…', icon: 'fa-solid fa-hashtag', kbd: S.settings.get('idKey'), run: function(){ S.mwIds.form(); } }
      ];
    },
    tools: function(){ return [
      { label: 'Image to pixel art…', icon: 'fa-regular fa-image', kbd: S.settings.get('pixelKey'), run: function(){ S.pixelArt.open(); } }
    ].concat(S.tools.menuItems(), ['-', { label: 'Tool manager…', icon: 'fa-solid fa-toolbox', run: function(){ S.toolManager.open(); } }]); },
    help: function(){ return [
      { label: "What's new", icon: 'fa-regular fa-star', run: S.actions.news },
      { label: 'Keyboard shortcuts', icon: 'fa-regular fa-keyboard', run: shortcuts },
      { label: 'Get started', icon: 'fa-solid fa-house', run: home }
    ]; }
  };

  function toggleWrap(){ S.settings.set('wrap', S.settings.get('wrap') === 'on' ? 'off' : 'on'); }
  function toggleMinimap(){ S.settings.set('minimap', !S.settings.get('minimap')); }

  function shortcuts(){
    var rows = [['Save', 'Ctrl+S'], ['Save all', 'Ctrl+Alt+S'], ['New script', 'Alt+N'], ['Close editor', 'Ctrl+W or Alt+W'], ['Reopen closed editor', 'Alt+Shift+T'], ['Split editor right', 'Ctrl+\\'], ['Focus editor group 1, 2, 3…', 'Ctrl+1, 2, 3…'], ['Move editor to next / previous group', 'Ctrl+Alt+→ / ←'], ['Next / previous tab', 'Alt+PageDown / PageUp'], ['Zoom in / out / reset', 'Ctrl+= / Ctrl+- / Ctrl+0'], ['Zoom with the mouse', 'Ctrl+wheel'], ['Editor settings', 'Ctrl+,'], ['Toggle sidebar', 'Ctrl+B'], ['Explorer', 'Ctrl+Shift+E'], ['Find in project', 'Ctrl+Shift+F'], ['Problems panel', 'Ctrl+Shift+M'], ['Next / previous problem', 'F8 / Shift+F8'], ['Go to definition', 'F12'], ['Peek references', 'Shift+F12'], ['Rename symbol', 'F2'], ['Quick fix', 'Ctrl+.'], ['Register a Mini World event', S.settings.get('eventKey') + ' (' + t('change in Editor settings') + ')'], ['Insert a Mini World ID (block, item, creature, enchantment, skin)', S.settings.get('idKey') + ' (' + t('change in Editor settings') + ')'], ['API reference: look up and insert', S.settings.get('apiKey') + ' (' + t('change in Editor settings') + ')'], ['Image to pixel art', S.settings.get('pixelKey') + ' (' + t('change in Editor settings') + ')'], ['Fold / unfold block', 'Ctrl+Shift+[ / ]'], ['Fold all / unfold all', 'Ctrl+K Ctrl+0 / Ctrl+K Ctrl+J'], ['Get started', 'Ctrl+Shift+H'], ['Rename in Explorer', 'F2'], ['Command palette', 'F1']];
    S.ui.dialog({ title: 'Keyboard shortcuts', html: '<ul>' + rows.map(function(r){ return '<li><b>' + esc(t(r[0])) + '</b> <kbd>' + esc(t(r[1])) + '</kbd></li>'; }).join('') + '</ul>' });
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
  var CMDS = { tools: function(){ S.toolManager.open(); }, appearance: function(){ S.actions.appearance('combo'); }, settings: S.settings.open, 'new-file': function(){ newFile(); }, 'new-folder': newFolder, 'collapse-all': function(){ open = {}; renderTree(); }, home: home,
    account: function(){ S.toolOptions.accountMenu(document.querySelector('.ac-account')); } };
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
    if (S.settings.isKey(e, 'eventKey')) run = function(){ S.mwEvents.form(); }; // phím tắt tự đặt, mặc định Ctrl+Alt+E
    else if (S.settings.isKey(e, 'idKey')) run = function(){ S.mwIds.form(); }; // mặc định Ctrl+Alt+I
    else if (S.settings.isKey(e, 'apiKey')) run = function(){ S.mwRef.open(); }; // mặc định Ctrl+Alt+R
    else if (S.settings.isKey(e, 'pixelKey')) run = function(){ S.pixelArt.open(); }; // mặc định Ctrl+Alt+P
    else if (ctrl && !e.shiftKey && !e.altKey && k === 's') run = function(){ E.save(); };
    else if (ctrl && e.altKey && k === 's') run = E.saveAll;
    else if ((ctrl && !e.shiftKey && k === 'w') || (e.altKey && !ctrl && !e.shiftKey && k === 'w')) run = E.closeActive;
    else if (e.altKey && e.shiftKey && !ctrl && k === 't') run = E.reopen;
    else if (ctrl && !e.altKey && (k === '\\' || e.code === 'Backslash')) run = function(){ E.split('right'); };
    else if (ctrl && !e.altKey && !e.shiftKey && /^Digit[1-9]$/.test(e.code)) run = function(){ E.focusNth(+e.code.slice(5)); };
    else if (ctrl && e.altKey && k === 'arrowright') run = function(){ E.moveActive(1); };
    else if (ctrl && e.altKey && k === 'arrowleft') run = function(){ E.moveActive(-1); };
    else if (e.altKey && !ctrl && k === 'pagedown') run = function(){ E.cycleTab(1); };
    else if (e.altKey && !ctrl && k === 'pageup') run = function(){ E.cycleTab(-1); };
    else if (e.altKey && e.shiftKey && !ctrl && e.code === 'Digit0') run = E.flip;
    else if (ctrl && !e.altKey && (k === '=' || k === '+' || e.code === 'NumpadAdd')) run = function(){ S.settings.zoom(1); };
    else if (ctrl && !e.altKey && (k === '-' || e.code === 'NumpadSubtract')) run = function(){ S.settings.zoom(-1); };
    else if (ctrl && !e.altKey && !e.shiftKey && (e.code === 'Digit0' || e.code === 'Numpad0')) run = function(){ S.settings.zoom(0); };
    else if (ctrl && !e.altKey && k === ',') run = S.settings.open;
    else if (ctrl && !e.shiftKey && k === 'b') run = toggleSidebar;
    else if (ctrl && e.shiftKey && k === 'e') run = function(){ setView('explorer', true); };
    else if (ctrl && e.shiftKey && k === 'f') run = function(){ setView('search', true); };
    else if (ctrl && e.shiftKey && k === 'm') run = function(){ S.problems.toggle(); };
    else if (ctrl && e.shiftKey && k === 'h') run = home;
    else if (e.altKey && !ctrl && k === 'n') run = newFile;
    else if (e.altKey && !ctrl && k === 'z') run = toggleWrap;
    if (!run) return;
    e.preventDefault(); e.stopPropagation();
    run();
  }, true);

  // Monaco hủy các tác vụ nền khi model bị dispose và báo lỗi "Canceled": không phải lỗi thật
  addEventListener('unhandledrejection', function(e){ if (e.reason && e.reason.name === 'Canceled') e.preventDefault(); });
  addEventListener('beforeunload', function(e){ if (ws && E.anyDirty()) { e.preventDefault(); e.returnValue = ''; } });
  //#endregion

  //#region [Session] Lưu / mở lại trạng thái Explorer, sidebar, tìm kiếm của từng dự án
  var uiTimer = null;
  /** <summary>Ghi trạng thái giao diện của dự án đang mở (hẹn 300 ms).</summary> */
  function saveUi(){
    if (!sessKey) return;
    clearTimeout(uiTimer);
    uiTimer = setTimeout(flushUi, 300);
  }
  function flushUi(){
    clearTimeout(uiTimer);
    if (!sessKey || !ws) return;
    S.prefs.set(sessKey, { open: Object.keys(open), sel: selected, view: view, closed: sidebar.classList.contains('closed') || undefined,
      find: findInput.value || undefined, scroll: treeEl.scrollTop || undefined });
  }
  treeEl.addEventListener('scroll', saveUi, { passive: true });
  addEventListener('pagehide', flushUi);

  /** <summary>Áp trạng thái đã lưu (bỏ thư mục/tệp không còn). Trả true nếu có dữ liệu để áp.</summary> */
  function restoreUi(d){
    if (!d || typeof d !== 'object' || !ws) return false;
    if (Array.isArray(d.open)) { open = {}; d.open.forEach(function(p){ if (typeof p === 'string' && isDir(p)) open[p] = 1; }); }
    if (typeof d.sel === 'string' && (d.sel in ws.files || isDir(d.sel))) selected = d.sel;
    findInput.value = typeof d.find === 'string' ? d.find : '';
    setView(d.view === 'search' ? 'search' : 'explorer', true);
    if (d.closed) { sidebar.classList.add('closed'); markView(null); }
    renderTree();
    if (d.scroll) requestAnimationFrame(function(){ treeEl.scrollTop = d.scroll; });
    return true;
  }
  //#endregion

  //#region [Open/Close]
  /** <summary>Hỏi lưu các tệp chưa lưu trước khi rời dự án. Trả true nếu được phép rời.</summary> */
  async function leave(){
    if (!await E.leave()) return false;
    flushUi(); sessKey = null;
    selected = null; open = {};
    E.attach(null, null);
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
    S.prefs.set('lastProject', null); // người dùng tự về Get started: lần sau không tự mở lại dự án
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
    try { ws = rec ? await W(rec) : null; }
    catch(e) { // không đọc được (mất quyền, thư mục bị di chuyển...): về Get started, StartActionsView.js hiện cách khắc phục
      ws = null; S.scopes.attach(null);
      history.replaceState(null, '', location.pathname);
      setScreen('start');
      throw e;
    }
    var first = rec && rec.openFirst;
    if (rec && first) { delete rec.openFirst; S.store.put(rec); }
    access = 'granted'; lastSync = Date.now();

    setScreen('shell');
    $('shellTitle').textContent = rec ? rec.name + ' – Everlyn Studio' : 'Everlyn Studio';
    document.title = rec ? rec.name + ' – Everlyn Studio' : 'Everlyn Studio';
    $('sbProject').textContent = rec ? rec.name : t('No folder opened');
    $('stProject').querySelector('span').textContent = rec ? rec.name : t('No project');
    $('stProject').title = rec ? rec.location : '';
    saveStatus();
    history.replaceState(null, '', rec ? '#p=' + encodeURIComponent(rec.id) : location.pathname);

    S.recent.hideResume();
    S.prefs.set('lastProject', rec ? rec.id : null); // lần sau vào trang: mở lại dự án này (index.js)

    // Mục gốc, UI và nhóm mở sẵn cho dễ nhìn; có phiên lưu trước thì mở lại đúng như lúc rời đi
    S.scopes.attach(ws);
    if (ws) openDefaults();
    scopeStatus(null);
    findInput.value = ''; findResults.innerHTML = '';
    var past = rec && ws && S.settings.get('restoreSession') ? S.prefs.get('session.' + rec.id, null) : null;
    if (!restoreUi(past)) { setView('explorer', true); renderTree(); }
    sessKey = rec && ws ? 'session.' + rec.id : null;
    flushUi();
    E.attach(ws, rec && rec.id); // mở lại nhóm + tab lần trước của dự án
    if (first && ws && first in ws.files) E.open(first);
    else E.load().catch(function(){}); // nạp sẵn để lần mở tệp đầu tiên nhanh hơn
  }

  // Đổi ngôn ngữ giao diện: vẽ lại phần do JS dựng (cây, thanh trạng thái, tiêu đề sidebar)
  S.i18n.on(function(){
    $('sbTitle').textContent = t(view === 'search' ? 'Search' : 'Explorer');
    if (!ws) { $('sbProject').textContent = t('No folder opened'); $('stProject').querySelector('span').textContent = t('No project'); }
    renderTree(); saveStatus(); scopeStatus(E.active());
    if (view === 'search' && findInput.value) runFind();
  });

  S.shell = { open: openShell, home: home, refresh: function(){ if (ws) renderTree(); } };
  //#endregion
})(window.Studio = window.Studio || {});
