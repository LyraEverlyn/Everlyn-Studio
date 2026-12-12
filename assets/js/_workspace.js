/**
 * <summary>
 * [Workspace] Hệ thống tệp ảo của dự án đang mở, che giấu nơi lưu thật:
 * - "browser": tệp nằm trong bản ghi dự án ở IndexedDB (dự án tạo mới, tệp/thư mục nhập khi trình duyệt không có File System Access API).
 * - "disk": đọc/ghi thẳng vào thư mục hoặc tệp trên máy qua FileSystemHandle (Chrome, Edge).
 * Đường dẫn luôn dạng 'scripts/main.lua' (dấu /, không có / ở đầu).
 * ws.meta: dữ liệu riêng của Mini World (nhóm/script đang tắt). Dự án trên máy: lưu ở khóa "mw" của .everlyn/project.json;
 * dự án trong trình duyệt: rec.mw. Thư mục .everlyn không hiện trong cây tệp.
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';
  var TEXT_EXT = /\.(lua|txt|json|md|mwproj)$/i, MAX_SIZE = 2 * 1024 * 1024, MAX_FILES = 3000;
  var SKIP_DIR = /^(\.|node_modules$)/;

  //#region [Helpers]
  function parentOf(path){ var i = path.lastIndexOf('/'); return i < 0 ? '' : path.slice(0, i); }
  function baseOf(path){ return path.slice(path.lastIndexOf('/') + 1); }

  /** <summary>Đọc tệp UTF-8, GIỮ ký tự BOM (\uFEFF) ở đầu nếu có, để biết tệp là "UTF-8 with BOM".</summary> */
  async function readText(f){ return new TextDecoder('utf-8', { ignoreBOM: true }).decode(await f.arrayBuffer()); }
  S.readText = readText;

  /** <summary>Đọc đệ quy thư mục trên máy: trả { files: {path: text}, dirs: [path] }.</summary> */
  async function readDir(dir){
    var files = {}, dirs = [], count = 0;
    async function walk(h, prefix){
      for await (var entry of h.values()) {
        var path = prefix + entry.name;
        if (entry.kind === 'directory') {
          if (SKIP_DIR.test(entry.name)) continue;
          dirs.push(path);
          await walk(entry, path + '/');
        } else if (TEXT_EXT.test(entry.name) && count < MAX_FILES) {
          var f = await entry.getFile();
          if (f.size > MAX_SIZE) continue;
          files[path] = await readText(f); count++;
        }
      }
    }
    await walk(dir, '');
    return { files: files, dirs: dirs };
  }

  /** <summary>Lấy handle thư mục theo đường dẫn, tạo nếu create = true.</summary> */
  async function dirHandle(root, path, create){
    var h = root;
    if (!path) return h;
    for (var part of path.split('/')) h = await h.getDirectoryHandle(part, { create: !!create });
    return h;
  }

  /** <summary>Đọc tệp chọn bằng &lt;input type=file&gt; (có webkitRelativePath khi chọn thư mục).</summary> */
  S.readInputFiles = async function(fileList, stripRoot){
    var files = {}, dirs = {};
    for (var f of fileList) {
      var rel = f.webkitRelativePath || f.name;
      if (stripRoot) rel = rel.split('/').slice(1).join('/');
      if (!TEXT_EXT.test(rel) || f.size > MAX_SIZE || rel.split('/').some(function(p){ return SKIP_DIR.test(p); })) continue;
      files[rel] = await readText(f);
      for (var d = parentOf(rel); d; d = parentOf(d)) dirs[d] = 1;
    }
    return { files: files, dirs: Object.keys(dirs) };
  };
  //#endregion

  //#region [Workspace]
  /**
   * <summary>Tạo workspace từ bản ghi dự án và tải nội dung.</summary>
   * <param name="rec">Bản ghi dự án (xem _store.js).</param>
   */
  S.Workspace = async function(rec){
    var ws = { rec: rec, files: {}, dirs: {}, bom: {}, mode: rec.handle ? 'disk' : 'browser' };
    var root = rec.handle;

    if (ws.mode === 'disk' && root.kind === 'directory') {
      var r = await readDir(root);
      ws.files = r.files; r.dirs.forEach(function(d){ ws.dirs[d] = 1; });
    } else if (ws.mode === 'disk') {
      ws.files[root.name] = await readText(await root.getFile());
    } else {
      ws.files = Object.assign({}, rec.files || {});
      (rec.dirs || []).forEach(function(d){ ws.dirs[d] = 1; });
    }

    // ws.files không chứa BOM; tệp có BOM được đánh dấu ở ws.bom và ghi lại BOM khi lưu (thanh dưới editor: "UTF-8 with BOM")
    var BOM = '\uFEFF';
    Object.keys(ws.files).forEach(function(p){ if (ws.files[p].charAt(0) === BOM) { ws.files[p] = ws.files[p].slice(1); ws.bom[p] = 1; } });
    function withBom(p, text){ return ws.bom[p] ? BOM + text : text; }

    // Thư mục cha của mọi tệp (bản ghi cũ hoặc tệp nhập có thể thiếu trong dirs)
    Object.keys(ws.files).forEach(function(p){ for (var d = parentOf(p); d; d = parentOf(d)) ws.dirs[d] = 1; });

    /** <summary>Ghi bản ghi "browser" xuống IndexedDB.</summary> */
    function persist(){
      rec.files = {};
      Object.keys(ws.files).forEach(function(p){ rec.files[p] = withBom(p, ws.files[p]); });
      rec.dirs = Object.keys(ws.dirs);
      rec.mw = metaJSON();
      return S.store.put(rec);
    }
    ws.persist = persist;
    ws.single = ws.mode === 'disk' && root.kind === 'file';

    //#region [Meta] Trạng thái bật/tắt của nhóm và script (checkbox trong Explorer)
    ws.meta = { disabled: {} };
    function metaJSON(){ return { disabled: Object.keys(ws.meta.disabled).sort() }; }
    function loadMeta(m){ ((m && m.disabled) || []).forEach(function(p){ if (typeof p === 'string') ws.meta.disabled[p] = 1; }); }

    if (ws.mode === 'disk' && !ws.single) {
      try {
        var mf = await (await (await root.getDirectoryHandle('.everlyn')).getFileHandle('project.json')).getFile();
        loadMeta((JSON.parse(await mf.text()) || {}).mw);
      } catch(e) {} // chưa có tệp mô tả: mọi thứ đang bật
    } else loadMeta(rec.mw);

    /** <summary>Ghi ws.meta: vào .everlyn/project.json (giữ các khóa khác) hoặc bản ghi trong trình duyệt.</summary> */
    ws.saveMeta = async function(){
      if (ws.single) return;
      if (ws.mode === 'browser') return persist();
      var dir = await root.getDirectoryHandle('.everlyn', { create: true }), m = null;
      try { m = JSON.parse(await (await (await dir.getFileHandle('project.json')).getFile()).text()); } catch(e) {}
      if (!m || typeof m !== 'object') m = { format: 'everlyn-studio-manifest', version: 1, name: rec.name, created: new Date().toISOString() };
      m.mw = metaJSON();
      var w = await (await dir.getFileHandle('project.json', { create: true })).createWritable();
      await w.write(JSON.stringify(m, null, 2)); await w.close();
    };
    ws.metaJSON = metaJSON;

    /** <summary>true khi tệp/thư mục và mọi thư mục cha đều đang bật.</summary> */
    ws.enabled = function(path){
      for (var p = path; p; p = parentOf(p)) if (ws.meta.disabled[p]) return false;
      return true;
    };
    /** <summary>true khi chính mục này bị tắt (không tính thư mục cha).</summary> */
    ws.selfOff = function(path){ return !!ws.meta.disabled[path]; };
    /** <summary>Bật/tắt một nhóm hoặc script rồi lưu.</summary> */
    ws.setEnabled = function(path, on){
      if (on) delete ws.meta.disabled[path]; else ws.meta.disabled[path] = 1;
      return ws.saveMeta();
    };
    /** <summary>Đổi đường dẫn trong meta khi đổi tên/di chuyển/xóa (to = null: xóa). Trả true nếu có thay đổi.</summary> */
    function remapMeta(from, to){
      var d = ws.meta.disabled, changed = false;
      Object.keys(d).forEach(function(p){
        if (p !== from && p.indexOf(from + '/') !== 0) return;
        delete d[p]; changed = true;
        if (to != null) d[to + p.slice(from.length)] = 1;
      });
      return changed;
    }
    //#endregion

    /** <summary>Ghi nội dung một tệp.</summary> */
    ws.write = async function(path, text){
      if (ws.mode === 'browser') { ws.files[path] = text; return persist(); }
      var fh = ws.single ? root : await (await dirHandle(root, parentOf(path), true)).getFileHandle(baseOf(path), { create: true });
      var w = await fh.createWritable();
      await w.write(withBom(path, text)); await w.close();
      ws.files[path] = text;
    };

    /** <summary>Tạo thư mục (kể cả thư mục cha).</summary> */
    ws.mkdir = async function(path){
      if (ws.mode === 'disk') await dirHandle(root, path, true);
      for (var d = path; d; d = parentOf(d)) ws.dirs[d] = 1;
      if (ws.mode === 'browser') return persist();
    };

    /** <summary>Xóa tệp hoặc thư mục (đệ quy).</summary> */
    ws.remove = async function(path){
      var isDir = !!ws.dirs[path];
      if (ws.mode === 'disk') await (await dirHandle(root, parentOf(path))).removeEntry(baseOf(path), { recursive: true });
      Object.keys(ws.files).forEach(function(p){ if (p === path || p.indexOf(path + '/') === 0) { delete ws.files[p]; delete ws.bom[p]; } });
      if (isDir) Object.keys(ws.dirs).forEach(function(d){ if (d === path || d.indexOf(path + '/') === 0) delete ws.dirs[d]; });
      var metaChanged = remapMeta(path, null);
      if (ws.mode === 'browser') return persist();
      if (metaChanged) await ws.saveMeta().catch(function(){});
    };

    /**
     * <summary>Đổi tên/di chuyển tệp hoặc thư mục. Trả bảng {đường dẫn cũ: đường dẫn mới} của các tệp bị ảnh hưởng.</summary>
     */
    ws.rename = async function(from, to){
      var moved = {};
      Object.keys(ws.files).forEach(function(p){ if (p === from || p.indexOf(from + '/') === 0) moved[p] = to + p.slice(from.length); });
      if (ws.mode === 'disk') {
        // Ghi bản mới rồi xóa bản cũ: chạy được trên mọi trình duyệt có File System Access API
        for (var p in moved) { if (ws.bom[p]) ws.bom[moved[p]] = 1; await ws.write(moved[p], ws.files[p]); }
        if (ws.dirs[from]) await ws.mkdir(to);
        await (await dirHandle(root, parentOf(from))).removeEntry(baseOf(from), { recursive: true });
      }
      for (var q in moved) { ws.files[moved[q]] = ws.files[q]; delete ws.files[q]; if (ws.bom[q]) { ws.bom[moved[q]] = 1; delete ws.bom[q]; } }
      if (ws.dirs[from]) Object.keys(ws.dirs).forEach(function(d){
        if (d === from || d.indexOf(from + '/') === 0) { delete ws.dirs[d]; ws.dirs[to + d.slice(from.length)] = 1; }
      });
      for (var d = parentOf(to); d; d = parentOf(d)) ws.dirs[d] = 1;
      var metaChanged = remapMeta(from, to);
      if (ws.mode === 'browser') await persist();
      else if (metaChanged) await ws.saveMeta().catch(function(){});
      return moved;
    };

    ws.exists = function(path){ return path in ws.files || !!ws.dirs[path]; };
    return ws;
  };

  S.Workspace.parentOf = parentOf;
  S.Workspace.baseOf = baseOf;
  //#endregion
})(window.Studio = window.Studio || {});
