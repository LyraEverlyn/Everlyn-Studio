/**
 * <summary>
 * [Workspace] Hệ thống tệp ảo của dự án đang mở, che giấu nơi lưu thật:
 * - "browser": tệp nằm trong bản ghi dự án ở IndexedDB (dự án tạo mới, tệp/thư mục nhập khi trình duyệt không có File System Access API).
 * - "disk": đọc/ghi thẳng vào thư mục hoặc tệp trên máy qua FileSystemHandle (Chrome, Edge).
 * Đường dẫn luôn dạng 'scripts/main.lua' (dấu /, không có / ở đầu).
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
          files[path] = await f.text(); count++;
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
      files[rel] = await f.text();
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
    var ws = { rec: rec, files: {}, dirs: {}, mode: rec.handle ? 'disk' : 'browser' };
    var root = rec.handle;

    if (ws.mode === 'disk' && root.kind === 'directory') {
      var r = await readDir(root);
      ws.files = r.files; r.dirs.forEach(function(d){ ws.dirs[d] = 1; });
    } else if (ws.mode === 'disk') {
      ws.files[root.name] = await (await root.getFile()).text();
    } else {
      ws.files = Object.assign({}, rec.files || {});
      (rec.dirs || []).forEach(function(d){ ws.dirs[d] = 1; });
    }

    /** <summary>Ghi bản ghi "browser" xuống IndexedDB.</summary> */
    function persist(){
      rec.files = Object.assign({}, ws.files);
      rec.dirs = Object.keys(ws.dirs);
      return S.store.put(rec);
    }
    ws.persist = persist;
    ws.single = ws.mode === 'disk' && root.kind === 'file';

    /** <summary>Ghi nội dung một tệp.</summary> */
    ws.write = async function(path, text){
      if (ws.mode === 'browser') { ws.files[path] = text; return persist(); }
      var fh = ws.single ? root : await (await dirHandle(root, parentOf(path), true)).getFileHandle(baseOf(path), { create: true });
      var w = await fh.createWritable();
      await w.write(text); await w.close();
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
      Object.keys(ws.files).forEach(function(p){ if (p === path || p.indexOf(path + '/') === 0) delete ws.files[p]; });
      if (isDir) Object.keys(ws.dirs).forEach(function(d){ if (d === path || d.indexOf(path + '/') === 0) delete ws.dirs[d]; });
      if (ws.mode === 'browser') return persist();
    };

    /**
     * <summary>Đổi tên/di chuyển tệp hoặc thư mục. Trả bảng {đường dẫn cũ: đường dẫn mới} của các tệp bị ảnh hưởng.</summary>
     */
    ws.rename = async function(from, to){
      var moved = {};
      Object.keys(ws.files).forEach(function(p){ if (p === from || p.indexOf(from + '/') === 0) moved[p] = to + p.slice(from.length); });
      if (ws.mode === 'disk') {
        // Ghi bản mới rồi xóa bản cũ: chạy được trên mọi trình duyệt có File System Access API
        for (var p in moved) await ws.write(moved[p], ws.files[p]);
        if (ws.dirs[from]) await ws.mkdir(to);
        await (await dirHandle(root, parentOf(from))).removeEntry(baseOf(from), { recursive: true });
      }
      for (var q in moved) { ws.files[moved[q]] = ws.files[q]; delete ws.files[q]; }
      if (ws.dirs[from]) Object.keys(ws.dirs).forEach(function(d){
        if (d === from || d.indexOf(from + '/') === 0) { delete ws.dirs[d]; ws.dirs[to + d.slice(from.length)] = 1; }
      });
      for (var d = parentOf(to); d; d = parentOf(d)) ws.dirs[d] = 1;
      if (ws.mode === 'browser') await persist();
      return moved;
    };

    ws.exists = function(path){ return path in ws.files || !!ws.dirs[path]; };
    return ws;
  };

  S.Workspace.parentOf = parentOf;
  S.Workspace.baseOf = baseOf;
  //#endregion
})(window.Studio = window.Studio || {});
