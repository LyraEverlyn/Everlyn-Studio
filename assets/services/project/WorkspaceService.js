/**
 * <summary>
 * [Workspace] Dự án đang mở: đọc/ghi thẳng vào thư mục hoặc tệp trên máy qua FileSystemHandle (Chrome, Edge, Opera).
 * Code KHÔNG được lưu trong trình duyệt: ws.files chỉ là bản sao trong bộ nhớ của lần đọc gần nhất (để phân tích code).
 * - ws.stat: { path: { mod, size } } thời điểm sửa của tệp lúc đọc/ghi gần nhất → phát hiện tệp bị sửa ở ngoài trước khi ghi đè.
 * - ws.rescan(): đọc lại thư mục, trả các tệp bị sửa / thêm / xóa ở ngoài.
 * Đường dẫn luôn dạng 'scripts/main.lua' (dấu /, không có / ở đầu).
 * ws.meta: dữ liệu riêng của Mini World (nhóm/script đang tắt), lưu ở khóa "mw" của .everlyn/project.json.
 * Thư mục .everlyn không hiện trong cây tệp.
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';
  var TEXT_EXT = /\.(lua|txt|json|md|mwproj)$/i, MAX_SIZE = 2 * 1024 * 1024, MAX_FILES = 3000;
  var SKIP_DIR = /^(\.|node_modules$)/;
  var DOT_FILES = { '.everlynignore': 1 }; // tệp không có đuôi vẫn đọc (danh sách tên toàn cục bỏ qua, DiagnosticService.js)

  //#region [Helpers]
  function parentOf(path){ var i = path.lastIndexOf('/'); return i < 0 ? '' : path.slice(0, i); }
  function baseOf(path){ return path.slice(path.lastIndexOf('/') + 1); }

  /** <summary>Đọc tệp UTF-8, GIỮ ký tự BOM (\uFEFF) ở đầu nếu có, để biết tệp là "UTF-8 with BOM".</summary> */
  async function readText(f){ return new TextDecoder('utf-8', { ignoreBOM: true }).decode(await f.arrayBuffer()); }
  S.readText = readText;

  /**
   * <summary>Đọc đệ quy thư mục trên máy: trả { files: {path: text}, dirs: [path], stat: {path: {mod, size}} }.</summary>
   * <param name="known">Tùy chọn { files, stat } của lần đọc trước: tệp chưa đổi (cùng mod + size) không đọc lại.</param>
   */
  async function readDir(dir, known){
    var files = {}, dirs = [], stat = {}, count = 0;
    async function walk(h, prefix){
      for await (var entry of h.values()) {
        var path = prefix + entry.name;
        if (entry.kind === 'directory') {
          if (SKIP_DIR.test(entry.name)) continue;
          dirs.push(path);
          await walk(entry, path + '/');
        } else if ((TEXT_EXT.test(entry.name) || DOT_FILES[entry.name]) && count < MAX_FILES) {
          var f = await entry.getFile();
          if (f.size > MAX_SIZE) continue;
          var k = known && known.stat[path];
          stat[path] = { mod: f.lastModified, size: f.size };
          files[path] = k && k.mod === f.lastModified && k.size === f.size && path in known.files ? null : await readText(f); count++;
        }
      }
    }
    await walk(dir, '');
    return { files: files, dirs: dirs, stat: stat };
  }

  /** <summary>Lấy handle thư mục theo đường dẫn, tạo nếu create = true.</summary> */
  async function dirHandle(root, path, create){
    var h = root;
    if (!path) return h;
    for (var part of path.split('/')) h = await h.getDirectoryHandle(part, { create: !!create });
    return h;
  }

  //#endregion

  //#region [Workspace]
  var BOM = '﻿';
  function stripBom(t){ return t.charAt(0) === BOM ? t.slice(1) : t; }

  /**
   * <summary>Tạo workspace từ bản ghi dự án (phải có handle trên máy) và đọc nội dung.</summary>
   * <param name="rec">Bản ghi dự án (xem StoreService.js).</param>
   */
  S.Workspace = async function(rec){
    if (!rec.handle) { var be = new Error('“' + rec.name + '” is stored in the browser, not on this computer.'); be.name = 'BrowserStoredError'; throw be; }
    var root = rec.handle;
    var ws = { rec: rec, root: root, files: {}, dirs: {}, bom: {}, stat: {}, mode: 'disk', single: root.kind === 'file' };

    /** <summary>Đưa nội dung đọc từ ổ đĩa vào bộ nhớ (tách BOM, nhớ tệp có BOM để ghi lại đúng như cũ).</summary> */
    function take(p, text){
      if (text.charAt(0) === BOM) { ws.bom[p] = 1; text = text.slice(1); } else delete ws.bom[p];
      ws.files[p] = text;
    }
    function withBom(p, text){ return ws.bom[p] ? BOM + text : text; }

    if (ws.single) {
      var f0 = await root.getFile();
      take(root.name, await readText(f0)); ws.stat[root.name] = { mod: f0.lastModified, size: f0.size };
    } else {
      var r = await readDir(root);
      Object.keys(r.files).forEach(function(p){ take(p, r.files[p]); });
      ws.stat = r.stat;
      r.dirs.forEach(function(d){ ws.dirs[d] = 1; });
    }
    // Thư mục cha của mọi tệp
    Object.keys(ws.files).forEach(function(p){ for (var d = parentOf(p); d; d = parentOf(d)) ws.dirs[d] = 1; });

    /** <summary>Handle của tệp (create: tạo tệp và thư mục cha nếu chưa có).</summary> */
    async function fileHandle(path, create){
      return ws.single ? root : (await dirHandle(root, parentOf(path), create)).getFileHandle(baseOf(path), { create: !!create });
    }

    //#region [Meta] Trạng thái bật/tắt của nhóm và script (checkbox trong Explorer)
    ws.meta = { disabled: {} };
    function metaJSON(){ return { disabled: Object.keys(ws.meta.disabled).sort() }; }
    function loadMeta(m){ ((m && m.disabled) || []).forEach(function(p){ if (typeof p === 'string') ws.meta.disabled[p] = 1; }); }

    if (!ws.single) {
      try {
        var mf = await (await (await root.getDirectoryHandle('.everlyn')).getFileHandle('project.json')).getFile();
        loadMeta((JSON.parse(await mf.text()) || {}).mw);
      } catch(e) {} // chưa có tệp mô tả: mọi thứ đang bật
    }

    /** <summary>Ghi ws.meta vào .everlyn/project.json (giữ các khóa khác).</summary> */
    ws.saveMeta = async function(){
      if (ws.single) return;
      var dir = await root.getDirectoryHandle('.everlyn', { create: true }), m = null;
      try { m = JSON.parse(await (await (await dir.getFileHandle('project.json')).getFile()).text()); } catch(e) {}
      if (!m || typeof m !== 'object') m = { format: 'everlyn-studio-manifest', version: 1, name: rec.name, created: new Date().toISOString() };
      m.mw = metaJSON();
      await S.disk.write(await dir.getFileHandle('project.json', { create: true }), JSON.stringify(m, null, 2));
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

    //#region [Read/Write]
    /** <summary>Quyền đọc-ghi thư mục/tệp gốc: 'granted' | 'prompt' | 'denied'. ask = true: xin lại (cần cú bấm của người dùng).</summary> */
    ws.permission = function(ask){ return S.disk.permission(root, ask); };

    /**
     * <summary>Ghi nội dung một tệp xuống ổ đĩa.</summary>
     * <param name="o">{ force: ghi đè kể cả khi tệp đã bị sửa ở ngoài }</param>
     * Ném ConflictError (kèm diskText) khi tệp trên đĩa đã khác lần đọc/ghi trước và khác nội dung Studio biết.
     */
    ws.write = async function(path, text, o){
      o = o || {};
      var known = ws.stat[path], fh;
      if (known && !o.force) {
        // Tệp đã bị xóa/di chuyển ở ngoài: NotFoundError (người dùng chọn "Try again" sẽ tạo lại bằng force)
        fh = await fileHandle(path, false);
        var cur = await fh.getFile();
        if (cur.lastModified !== known.mod || cur.size !== known.size) {
          var disk = stripBom(await readText(cur));
          if (disk !== ws.files[path] && disk !== text) throw S.disk.conflict(path, disk);
        }
      } else fh = await fileHandle(path, true);
      await S.disk.write(fh, withBom(path, text));
      var f = await fh.getFile();
      ws.stat[path] = { mod: f.lastModified, size: f.size };
      ws.files[path] = text;
      for (var d = parentOf(path); d; d = parentOf(d)) ws.dirs[d] = 1;
    };

    /** <summary>Đọc lại một tệp từ ổ đĩa (cập nhật ws.files/ws.stat). Trả nội dung (không BOM).</summary> */
    ws.read = async function(path){
      var f = await (await fileHandle(path, false)).getFile();
      take(path, await readText(f));
      ws.stat[path] = { mod: f.lastModified, size: f.size };
      return ws.files[path];
    };

    /**
     * <summary>Đọc lại thư mục để biết tệp nào bị sửa / thêm / xóa ở ngoài Studio (Mini World, editor khác, đồng bộ đám mây…).
     * Chỉ đọc nội dung tệp có thời điểm sửa hoặc kích thước thay đổi.</summary>
     * <returns>{ changed: [path], added: [path], removed: [path], dirsChanged: boolean }</returns>
     */
    ws.rescan = async function(){
      var out = { changed: [], added: [], removed: [], dirsChanged: false };
      if (ws.single) {
        var f = await root.getFile(), k = ws.stat[root.name];
        if (!k || k.mod !== f.lastModified || k.size !== f.size) {
          var t = stripBom(await readText(f));
          ws.stat[root.name] = { mod: f.lastModified, size: f.size };
          if (t !== ws.files[root.name]) { take(root.name, await readText(f)); out.changed.push(root.name); }
        }
        return out;
      }
      var r = await readDir(root, { files: ws.files, stat: ws.stat });
      Object.keys(r.files).forEach(function(p){
        var text = r.files[p];
        if (!(p in ws.files)) { take(p, text); out.added.push(p); }
        else if (text != null && stripBom(text) !== ws.files[p]) { take(p, text); out.changed.push(p); }
      });
      Object.keys(ws.files).forEach(function(p){ if (!(p in r.stat)) { delete ws.files[p]; delete ws.bom[p]; delete ws.stat[p]; out.removed.push(p); } });
      ws.stat = r.stat;
      var nd = {};
      r.dirs.forEach(function(d){ nd[d] = 1; });
      Object.keys(ws.files).forEach(function(p){ for (var d = parentOf(p); d; d = parentOf(d)) nd[d] = 1; });
      out.dirsChanged = Object.keys(nd).sort().join('|') !== Object.keys(ws.dirs).sort().join('|');
      ws.dirs = nd;
      return out;
    };
    //#endregion

    /** <summary>Tạo thư mục (kể cả thư mục cha).</summary> */
    ws.mkdir = async function(path){
      await dirHandle(root, path, true);
      for (var d = path; d; d = parentOf(d)) ws.dirs[d] = 1;
    };

    /** <summary>Xóa tệp hoặc thư mục (đệ quy).</summary> */
    ws.remove = async function(path){
      var isDir = !!ws.dirs[path];
      try { await (await dirHandle(root, parentOf(path))).removeEntry(baseOf(path), { recursive: true }); }
      catch(e) { if (e.name !== 'NotFoundError') throw e; } // đã bị xóa ở ngoài: coi như xong
      Object.keys(ws.files).forEach(function(p){ if (p === path || p.indexOf(path + '/') === 0) { delete ws.files[p]; delete ws.bom[p]; delete ws.stat[p]; } });
      if (isDir) Object.keys(ws.dirs).forEach(function(d){ if (d === path || d.indexOf(path + '/') === 0) delete ws.dirs[d]; });
      if (remapMeta(path, null)) await ws.saveMeta().catch(function(){});
    };

    /**
     * <summary>Đổi tên/di chuyển tệp hoặc thư mục. Trả bảng {đường dẫn cũ: đường dẫn mới} của các tệp bị ảnh hưởng.</summary>
     */
    ws.rename = async function(from, to){
      var moved = {};
      Object.keys(ws.files).forEach(function(p){ if (p === from || p.indexOf(from + '/') === 0) moved[p] = to + p.slice(from.length); });
      // Ghi bản mới (nội dung đang có trên đĩa) rồi xóa bản cũ: chạy được trên mọi trình duyệt có File System Access API
      for (var p in moved) { if (ws.bom[p]) ws.bom[moved[p]] = 1; await ws.write(moved[p], ws.files[p], { force: true }); }
      if (ws.dirs[from]) await ws.mkdir(to);
      await (await dirHandle(root, parentOf(from))).removeEntry(baseOf(from), { recursive: true });
      for (var q in moved) { delete ws.files[q]; delete ws.stat[q]; delete ws.bom[q]; }
      if (ws.dirs[from]) Object.keys(ws.dirs).forEach(function(d){
        if (d === from || d.indexOf(from + '/') === 0) { delete ws.dirs[d]; ws.dirs[to + d.slice(from.length)] = 1; }
      });
      for (var d = parentOf(to); d; d = parentOf(d)) ws.dirs[d] = 1;
      if (remapMeta(from, to)) await ws.saveMeta().catch(function(){});
      return moved;
    };

    ws.exists = function(path){ return path in ws.files || !!ws.dirs[path]; };
    return ws;
  };

  S.Workspace.parentOf = parentOf;
  S.Workspace.baseOf = baseOf;
  //#endregion
})(window.Studio = window.Studio || {});
