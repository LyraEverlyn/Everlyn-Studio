/**
 * <summary>
 * [Store] Lưu dữ liệu của Everlyn Studio trong trình duyệt.
 * - IndexedDB "everlyn-studio", kho "projects": danh sách gần đây + handle thư mục/tệp (File System Access API) để mở lại sau.
 *   KHÔNG lưu code: code chỉ nằm trong tệp trên máy người dùng (_workspace.js, _disk.js).
 * - localStorage: tùy chọn nhỏ (nhóm đang thu gọn, độ rộng sidebar...).
 * Nếu trình duyệt chặn IndexedDB (chế độ ẩn danh...), dùng bộ nhớ tạm, mất khi tải lại trang.
 *
 * Bản ghi dự án:
 *   { id, name, kind: 'project'|'folder'|'file', location, note?, openedAt, pinned?,
 *     handle: FileSystemHandle,                 // thư mục (project/folder) hoặc tệp (file) trên máy
 *     files?, dirs?, mw? }                      // CHỈ ở bản ghi cũ (bản trước lưu code trong trình duyệt): chờ chuyển ra ổ đĩa (_actions.js › Migrate)
 * Bản ghi đặc biệt id '__home__' (kind 'home'): handle thư mục chứa dự án mới (Documents › Everlyn Studio), không hiện trong danh sách.
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';

  //#region [Prefs]
  /** <summary>Đọc/ghi localStorage an toàn, giá trị dạng JSON.</summary> */
  S.prefs = {
    get: function(k, def){ try { var v = localStorage.getItem('studio.' + k); return v == null ? def : JSON.parse(v); } catch(e){ return def; } },
    set: function(k, v){ try { localStorage.setItem('studio.' + k, JSON.stringify(v)); } catch(e){} }
  };
  //#endregion

  //#region [DB]
  var NAME = 'everlyn-studio', STORE = 'projects', dbp = null, mem = null;

  /** <summary>Mở (hoặc tạo) cơ sở dữ liệu. Lỗi thì chuyển sang bộ nhớ tạm.</summary> */
  function open(){
    if (dbp) return dbp;
    dbp = new Promise(function(res){
      try {
        var r = indexedDB.open(NAME, 1);
        r.onupgradeneeded = function(){ r.result.createObjectStore(STORE, { keyPath: 'id' }); };
        r.onsuccess = function(){ res(r.result); };
        r.onerror = r.onblocked = function(){ mem = {}; res(null); };
      } catch(e){ mem = {}; res(null); }
    });
    return dbp;
  }

  /**
   * <summary>Chạy một thao tác trên kho "projects".</summary>
   * <param name="mode">'readonly' | 'readwrite'.</param>
   * <param name="fn">Nhận object store, trả IDBRequest (kết quả của nó được trả về).</param>
   */
  function run(mode, fn){
    return open().then(function(db){
      if (!db) return null;
      return new Promise(function(res, rej){
        var t = db.transaction(STORE, mode), req = fn(t.objectStore(STORE));
        t.oncomplete = function(){ res(req ? req.result : undefined); };
        t.onerror = t.onabort = function(){ rej(t.error); };
      });
    });
  }

  /** <summary>Tạo id ngắn, không trùng.</summary> */
  function uid(){ return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  S.store = {
    uid: uid,
    /** <summary>Mọi dự án, mới mở gần nhất trước.</summary> */
    all: function(){
      return run('readonly', function(s){ return s.getAll(); }).then(function(list){
        list = mem ? Object.keys(mem).map(function(k){ return mem[k]; }) : (list || []);
        list = list.filter(function(p){ return p.kind !== 'home'; }); // bản ghi thư mục dự án mặc định, không phải dự án
        return list.sort(function(a, b){ return b.openedAt - a.openedAt; });
      });
    },
    get: function(id){
      return run('readonly', function(s){ return s.get(id); }).then(function(p){ return mem ? mem[id] : p; });
    },
    /** <summary>Thêm hoặc ghi đè một dự án.</summary> */
    put: function(p){
      if (mem) { mem[p.id] = p; return Promise.resolve(p); }
      return run('readwrite', function(s){ return s.put(p); }).then(function(){ return p; }, function(e){
        // Một số trình duyệt không lưu được handle: bỏ handle rồi thử lại
        if (p.handle) { var q = Object.assign({}, p); delete q.handle; return S.store.put(q).then(function(){ return p; }); }
        throw e;
      });
    },
    del: function(id){
      if (mem) { delete mem[id]; return Promise.resolve(); }
      return run('readwrite', function(s){ return s.delete(id); });
    },
    /** <summary>true khi đang dùng bộ nhớ tạm (không lưu được qua lần tải lại).</summary> */
    volatile: function(){ return open().then(function(){ return !!mem; }); }
  };
  //#endregion
})(window.Studio = window.Studio || {});
