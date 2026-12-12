/**
 * <summary>
 * Script khởi động cho studio/index.html (nạp sau cùng):
 * nối các nút của màn hình Get started, phím tắt Alt+S, mở lại dự án theo địa chỉ "#p=&lt;id&gt;" khi tải lại trang.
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

  /** <summary>Alt+S: đến ô tìm dự án gần đây (chỉ trên màn hình Get started).</summary> */
  document.addEventListener('keydown', function(e){
    if (!document.body.classList.contains('on-start') || !document.getElementById('dlgWrap').hidden) return;
    if (e.altKey && !e.ctrlKey && e.key.toLowerCase() === 's') { e.preventDefault(); S.recent.focusSearch(); }
  });
  //#endregion

  //#region [Boot]
  /**
   * <summary>
   * Tải lại trang khi đang mở dự án ("#p=id"): mở lại luôn nếu không cần xin quyền,
   * còn dự án trên máy cần quyền thì ở lại Get started (trình duyệt chỉ cho xin quyền khi người dùng bấm).
   * </summary>
   */
  async function boot(){
    await S.recent.refresh();
    if (await S.store.volatile()) S.ui.toast('This browser blocks storage here, so the recent list and settings will not be kept after you close the tab. Your code is still saved in your files.', 'err');

    var m = /^#p=(.+)$/.exec(location.hash), rec = m && await S.store.get(decodeURIComponent(m[1]));
    if (rec) {
      var st = 'granted';
      try { st = rec.handle ? await S.disk.permission(rec.handle, false) : 'legacy'; } catch(e) { st = 'error'; }
      if (st === 'granted') return S.actions.openRecent(rec);
      history.replaceState(null, '', location.pathname);
      if (st === 'prompt' && S.disk.supported) {
        // Trình duyệt chỉ cho xin quyền sau một cú bấm: hỏi bằng hộp thoại, nút "Allow access" là cú bấm đó
        var go = await S.ui.dialog({ title: 'Continue with “' + rec.name + '”?', ok: 'Allow access',
          html: '<p>The browser asks again for permission to edit this ' + (rec.kind === 'file' ? 'file' : 'folder') + ' after the page reloads or the browser restarts.</p>' +
            '<p>Click <b>Allow access</b>, then choose <b>Allow on every visit</b> (or <b>Allow</b>) so you are asked less often.</p>' });
        if (go) return S.actions.openRecent(rec);
      }
    }
    S.recent.focusSearch();
  }
  boot();
  //#endregion
})(window.Studio = window.Studio || {});
