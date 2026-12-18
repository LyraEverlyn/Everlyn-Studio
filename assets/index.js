/**
 * <summary>
 * Script khởi động cho studio/index.html (nạp sau cùng):
 * nối các nút của màn hình Get started, phím tắt Alt+S, mở lại dự án theo địa chỉ "#p=&lt;id&gt;" khi tải lại trang,
 * hoặc dự án lần trước (S.prefs 'lastProject', cài đặt reopenLast) khi vào lại trang.
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';

  //#region [Stars]
  /** <summary>Rải 40 ngôi sao nhấp nháy sau phần đầu màn hình Get started.</summary> */
  var sky = document.getElementById('stars');
  for (var i = 0; i < 40; i++) {
    var d = document.createElement('i');
    d.style.left = Math.random() * 100 + '%';
    d.style.top = Math.random() * 100 + '%';
    d.style.animationDelay = (Math.random() * 3.2) + 's';
    sky.appendChild(d);
  }
  //#endregion

  //#region [Start] Nút của màn hình Get started
  document.querySelector('.st-actions').addEventListener('click', function(e){
    var b = e.target.closest('[data-act]');
    if (b) S.actions.run(b.dataset.act);
  });
  document.querySelector('.st-theme').onclick = function(){ S.actions.appearance('combo'); };
  document.getElementById('continueBtn').onclick = function(){ S.shell.open(null); };
  document.getElementById('newsBtn').onclick = S.actions.news;
  document.getElementById('stVer').onclick = S.actions.news;
  S.actions.showVersion();
  S.i18n.on(S.actions.showVersion);

  /** <summary>Alt+S: đến ô tìm dự án gần đây (chỉ trên màn hình Get started).</summary> */
  document.addEventListener('keydown', function(e){
    if (!document.body.classList.contains('on-start') || !document.getElementById('dlgWrap').hidden) return;
    if (e.altKey && !e.ctrlKey && e.key.toLowerCase() === 's') { e.preventDefault(); S.recent.focusSearch(); }
  });
  //#endregion

  //#region [Boot]
  /**
   * <summary>
   * Vào trang: mở lại dự án theo "#p=id" (tải lại trang) hoặc dự án lần trước (cài đặt reopenLast).
   * Không cần xin quyền thì mở luôn; dự án trên máy cần xin lại quyền thì hiện thẻ Resume trên Get started
   * (trình duyệt chỉ cho xin quyền sau một cú bấm của người dùng).
   * </summary>
   */
  async function boot(){
    await S.recent.refresh();
    if (await S.store.volatile()) S.ui.toast('This browser blocks storage here, so the recent list and settings will not be kept after you close the tab. Your code is still saved in your files.', 'err');

    var m = /^#p=(.+)$/.exec(location.hash);
    var id = m ? decodeURIComponent(m[1]) : S.settings.get('reopenLast') ? S.prefs.get('lastProject', null) : null;
    var rec = id && await S.store.get(id);
    if (rec && (m || rec.handle)) { // dự án cũ còn trong trình duyệt: không tự bật hộp thoại chuyển khi chỉ vừa vào trang
      var st = 'granted';
      try { st = rec.handle ? await S.disk.permission(rec.handle, false) : 'legacy'; } catch(e) { st = 'error'; }
      if (st === 'granted' || st === 'legacy') return S.actions.openRecent(rec);
      history.replaceState(null, '', location.pathname);
      if (st === 'prompt' && S.disk.supported) return S.recent.resume(rec);
    }
    S.recent.focusSearch();
  }
  boot();
  //#endregion
})(window.Studio = window.Studio || {});
