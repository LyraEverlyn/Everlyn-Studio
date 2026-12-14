/**
 * <summary>
 * [Disk] Mọi thứ về đọc/ghi code trên máy người dùng (File System Access API).
 * Code dự án CHỈ nằm trên ổ đĩa: trình duyệt chỉ nhớ danh sách gần đây, handle thư mục/tệp và cài đặt.
 * - S.disk.supported / S.disk.blockedInfo(): trình duyệt có ghi được ra máy không, nếu không thì vì sao và cách bật.
 * - S.disk.permission(h, ask): kiểm tra / xin lại quyền đọc-ghi một handle.
 * - S.disk.write(fileHandle, text): ghi an toàn (ghi vào bản tạm, chỉ thay tệp thật khi ghi xong; lỗi thì hủy bản tạm).
 * - S.disk.explain(err, ctx): đổi lỗi của trình duyệt thành { title, cause, steps, actions } dễ hiểu kèm cách khắc phục.
 * - S.disk.fixDialog(err, ctx): hộp thoại hiện nguyên nhân + từng bước khắc phục + các nút hành động.
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
(function(S){
  'use strict';
  var esc = S.ui.esc, t = S.i18n.t;
  var supported = 'showDirectoryPicker' in window && 'showSaveFilePicker' in window && window.isSecureContext !== false;

  //#region [Browser] Trình duyệt không ghi được ra máy: vì sao và cách bật
  /** <summary>Tên trình duyệt dễ đọc (chỉ để hướng dẫn, không dùng để chặn tính năng).</summary> */
  function browserName(){
    var ua = navigator.userAgent;
    if (navigator.brave) return 'Brave';
    if (/Firefox\//.test(ua)) return 'Firefox';
    if (/Edg\//.test(ua)) return 'Edge';
    if (/OPR\//.test(ua)) return 'Opera';
    if (/Chrome\//.test(ua)) return 'Chrome';
    if (/Safari\//.test(ua)) return 'Safari';
    return t('This browser');
  }

  /**
   * <summary>Vì sao không ghi được ra máy và cách khắc phục.</summary>
   * <returns>{ browser, cause, steps: [html] }</returns>
   */
  function blockedInfo(){
    var b = browserName(), mobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
    if (window.isSecureContext === false) return { browser: b, cause: t('The page was opened over plain http://, and browsers only allow saving to your computer on https:// pages.'),
      steps: [t('Open Everlyn Studio from its <b>https://</b> address.')] };
    if (mobile) return { browser: b, cause: t('Phones and tablets cannot give websites access to a folder.'),
      steps: [t('Open Everlyn Studio on a computer in <b>Chrome</b>, <b>Edge</b> or <b>Opera</b>.')] };
    if (b === 'Brave') return { browser: b, cause: t('Brave turns off folder access for websites by default.'),
      steps: [t('Open a new tab and go to <b>brave://flags/#file-system-access-api</b>.'), t('Set <b>File System Access API</b> to <b>Enabled</b>.'), t('Click <b>Relaunch</b> at the bottom, then open Everlyn Studio again.')] };
    if (b === 'Firefox' || b === 'Safari') return { browser: b, cause: t('{0} does not let websites save into a folder on your computer.', b),
      steps: [t('Open Everlyn Studio in <b>Chrome</b>, <b>Edge</b> or <b>Opera</b> (free, on Windows, macOS and Linux).'), t('Your existing projects are plain folders, so you just open the same folder there.')] };
    return { browser: b, cause: t('{0} does not let websites save into a folder on your computer.', b),
      steps: [t('Open Everlyn Studio in the latest <b>Chrome</b>, <b>Edge</b> or <b>Opera</b>.')] };
  }

  /** <summary>HTML giải thích + các bước bật (dùng trong hộp thoại và trên màn hình Get started).</summary> */
  function blockedHtml(){
    var i = blockedInfo();
    return '<p>' + esc(t('Everlyn Studio keeps your code only in files on your computer, never inside the browser, so nothing is lost when the browser clears its data.')) + ' ' + esc(i.cause) + '</p>' +
      '<p><b>' + esc(t('How to fix')) + '</b></p><ol class="np-steps">' + i.steps.map(function(s){ return '<li>' + s + '</li>'; }).join('') + '</ol>';
  }

  /** <summary>Hộp thoại chặn khi trình duyệt không ghi được ra máy.</summary> */
  function blocked(){
    return S.ui.dialog({ title: 'This browser can’t save to your computer', html: blockedHtml() });
  }
  //#endregion

  //#region [Permission]
  /**
   * <summary>Trạng thái quyền đọc-ghi của handle: 'granted' | 'prompt' | 'denied'.</summary>
   * <param name="ask">true: xin quyền nếu chưa có (chỉ chạy được ngay sau khi người dùng bấm/gõ phím).</param>
   */
  async function permission(h, ask){
    if (!h || !h.queryPermission) return 'granted';
    var opt = { mode: 'readwrite' }, st = await h.queryPermission(opt);
    if (st === 'granted' || !ask) return st;
    try { return await h.requestPermission(opt); }
    catch(e) { return st; } // không có cú bấm của người dùng: trình duyệt từ chối hỏi
  }
  //#endregion

  //#region [Write]
  /**
   * <summary>Ghi nội dung vào tệp. Trình duyệt ghi vào bản tạm (.crswap) và chỉ thay tệp thật khi close() xong,
   * nên lỗi giữa chừng không làm hỏng tệp cũ; khi lỗi thì hủy bản tạm.</summary>
   */
  async function write(fh, text){
    var w = await fh.createWritable({ keepExistingData: false });
    try { await w.write(text); await w.close(); }
    catch(e) { try { await w.abort(); } catch(x) {} throw e; }
  }
  //#endregion

  //#region [Explain] Lỗi → nguyên nhân + cách khắc phục
  var IS_WIN = /Windows/i.test((navigator.userAgentData && navigator.userAgentData.platform) || navigator.userAgent || '');
  /** <summary>Mở trang Ransomware protection của Windows Security (app desktop mở bằng Windows; trình duyệt sẽ hỏi trước khi mở).</summary> */
  function openWinSecurity(){ try { window.open('windowsdefender://ransomwareprotection', '_blank'); } catch (e) {} }
  /** <summary>Tạo lỗi "tệp đã bị đổi ở ngoài" (diskText: nội dung trên ổ đĩa hiện tại).</summary> */
  function conflict(path, diskText){ var e = new Error(t('“{0}” was changed outside Everlyn Studio.', path)); e.name = 'ConflictError'; e.path = path; e.diskText = diskText; return e; }

  /**
   * <summary>Đổi lỗi thành lời giải thích.</summary>
   * <param name="err">Lỗi (DOMException của File System Access API hoặc ConflictError).</param>
   * <param name="ctx">{ op: 'save'|'open'|'read'|'create', name: tên tệp/dự án, project: true nếu là thư mục dự án }</param>
   * <returns>{ title, cause, steps: [html], actions: ['allow'|'retry'|'saveAs'|'locate'|'remove'|'compare'|'overwrite'|'reload'] }</returns>
   */
  function explain(err, ctx){
    ctx = ctx || {};
    var op = ctx.op || 'save', P = !!ctx.project, nm = ctx.name || t('the file');
    // Chuỗi riêng cho tệp và thư mục (tiếng Việt không ghép được "The " + what)
    function fx(file, folder){ return t(P ? folder : file); }
    var title = t({ save: 'Could not save “{0}”', open: 'Could not open “{0}”', read: 'Could not read “{0}”', create: 'Could not create “{0}”' }[op] || 'Could not save “{0}”', nm);
    // Windows "Controlled folder access" (chống ransomware) chặn app lạ ghi vào Documents, Desktop, Pictures...: trình duyệt chỉ thấy NotFoundError
    var winStep = IS_WIN ? [t('On Windows: if a <b>Unauthorized changes blocked</b> notice appeared, Controlled folder access is blocking Everlyn Studio. Allow it in Windows Security › Virus &amp; threat protection › Ransomware protection › <b>Allow an app through Controlled folder access</b>, or keep projects in a folder outside Documents / Desktop.')] : [];
    if (err && err.osBlocked) return { title: title, cause: t('Windows blocked Everlyn Studio from creating files here. “Controlled folder access” (ransomware protection in Windows Security) protects folders like Documents, Desktop and Pictures from apps it doesn’t know yet.'),
      steps: [t('Easiest: click <b>Choose another folder…</b> and pick a folder outside Documents / Desktop, for example a new folder on drive D: or C:\\Users\\<i>you</i>\\Everlyn Projects.'),
        t('Or allow the app: click <b>Open Windows Security</b> › <b>Allow an app through Controlled folder access</b> › <b>Add an allowed app</b> › <b>Recently blocked apps</b> › add <b>Everlyn Studio.exe</b>. Then click <b>Create</b> again.')],
      actions: ['pickOther', 'winsec'] };
    switch (err && err.name) {
      case 'ConflictError': return { title: t('“{0}” changed on disk', ctx.name || err.path), cause: t('Another program (Mini World, a text editor, a sync app…) changed this file after Everlyn Studio opened it. Saving now would replace those changes.'),
        steps: [t('Click <b>Compare</b> to see both versions side by side.'), t('<b>Overwrite</b> keeps your version, <b>Use disk version</b> throws your unsaved edits away.')], actions: ['compare', 'reload', 'overwrite'] };
      case 'NotAllowedError': return { title: title, cause: fx('The browser has no permission to edit this file right now. This happens after the browser restarts, or when the permission was blocked in the site settings.', 'The browser has no permission to edit this folder right now. This happens after the browser restarts, or when the permission was blocked in the site settings.'),
        steps: [t('Click <b>Allow access</b> and choose <b>Allow</b> (or <b>Edit files</b>) in the browser prompt.'), t('If no prompt appears: click the icon left of the address bar › <b>Site settings</b> › <b>File editing</b> › <b>Ask</b>, then try again.'), t('Tip: choose <b>Allow on every visit</b> when the browser offers it, so it stops asking.')],
        actions: ['allow'] };
      case 'NotFoundError': return { title: title, cause: fx('The file is not where it was: it was moved, renamed or deleted outside Everlyn Studio.', 'The folder is not where it was: it was moved, renamed or deleted outside Everlyn Studio (or the drive is not connected).'),
        steps: (P ? [t('If it is on a USB drive or network folder, connect it and click <b>Try again</b>.'), t('If you moved or renamed the folder, click <b>Locate folder…</b> and pick it in its new place.'), t('If you deleted it, restore it from the Recycle Bin / Trash, or remove it from the list.')]
          : [t('<b>Try again</b> creates the file again with your text.'), t('Or click <b>Save as…</b> to save your text somewhere else.')]).concat(winStep),
        actions: P ? ['retry', 'locate', 'remove'] : ['retry', 'saveAs'] };
      case 'NoModificationAllowedError': return { title: title, cause: fx('The file is locked: another program has it open, it is marked read-only, or it is in a protected folder.', 'The folder is locked: another program has it open, it is marked read-only, or it is in a protected folder.'),
        steps: [t('Close programs that may be using it (another editor, an antivirus scan, a sync app).'), t('On Windows: right click the file › Properties › clear <b>Read-only</b>.'), t('Then click <b>Try again</b>, or <b>Save as…</b> to save a copy elsewhere.')].concat(winStep),
        actions: ['retry', 'saveAs'] };
      case 'InvalidStateError': return { title: title, cause: fx('The file changed while Everlyn Studio was working with it (it was replaced, moved, or the drive was disconnected).', 'The folder changed while Everlyn Studio was working with it (it was replaced, moved, or the drive was disconnected).'),
        steps: [t('Click <b>Try again</b>.'), t('If it keeps failing, reopen the project from Get started.')], actions: ['retry', 'saveAs'] };
      case 'QuotaExceededError': return { title: title, cause: t('The drive is full.'),
        steps: [t('Free some space on the drive (empty the Recycle Bin / Trash, delete big files).'), t('Then click <b>Try again</b>, or <b>Save as…</b> on another drive.')], actions: ['retry', 'saveAs'] };
      case 'TypeMismatchError': return { title: title, cause: t('There is now a folder where the file was (or a file where the folder was).'),
        steps: [t('Rename or move that item on your computer, then click <b>Try again</b>.')], actions: ['retry', 'saveAs'] };
      case 'SecurityError': return { title: title, cause: t('The browser blocked access for security reasons (a system folder, or the page is shown inside another site).'),
        steps: [t('Open Everlyn Studio directly in its own tab.'), t('Keep projects in a normal folder such as Documents › Everlyn Studio, not in a system folder.')], actions: ['retry', 'saveAs'] };
      default: return { title: title, cause: (err && err.message) || String(err),
        steps: [t('Click <b>Try again</b>.'), t('If it keeps failing, use <b>Save as…</b> to keep a copy of your text, then reopen the project.')], actions: ['retry', 'saveAs'] };
    }
  }

  var ACT = {
    allow: ['Allow access', 'fa-solid fa-unlock'], retry: ['Try again', 'fa-solid fa-rotate-right'], saveAs: ['Save as…', 'fa-regular fa-floppy-disk'],
    locate: ['Locate folder…', 'fa-regular fa-folder-open'], remove: ['Remove from list', 'fa-solid fa-xmark'],
    pickOther: ['Choose another folder…', 'fa-regular fa-folder-open'], winsec: ['Open Windows Security', 'fa-solid fa-shield-halved'],
    compare: ['Compare', 'fa-solid fa-code-compare'], overwrite: ['Overwrite', 'fa-solid fa-file-pen'], reload: ['Use disk version', 'fa-solid fa-file-import']
  };

  /**
   * <summary>Hộp thoại lỗi: nguyên nhân, các bước khắc phục và nút hành động. Trả Promise tên hành động được chọn (hoặc null).</summary>
   */
  function fixDialog(err, ctx){
    var x = explain(err, ctx), acts = (ctx && ctx.actions) || x.actions;
    return S.ui.dialog({
      title: x.title, wide: true,
      html: '<div class="dk-cause"><i class="fa-solid fa-circle-exclamation"></i><p>' + esc(x.cause) + '</p></div>' +
        '<p><b>' + esc(t('How to fix')) + '</b></p><ol class="np-steps">' + x.steps.map(function(s){ return '<li>' + s + '</li>'; }).join('') + '</ol>' +
        '<div class="dk-acts">' + acts.map(function(a, i){ return '<button class="btn' + (i ? '' : ' btn-primary') + '" data-x="' + a + '"><i class="' + ACT[a][1] + '"></i> ' + esc(t(ACT[a][0])) + '</button>'; }).join('') + '</div>' +
        (err && err.name && err.name !== 'ConflictError' ? '<p class="dk-tech">' + esc(t('Browser message:')) + ' ' + esc(err.name + (err.message ? ': ' + err.message : '')) + '</p>' : '')
    });
  }
  //#endregion

  S.disk = {
    supported: supported, browserName: browserName, blockedInfo: blockedInfo, blockedHtml: blockedHtml, blocked: blocked,
    permission: permission, write: write, conflict: conflict, explain: explain, fixDialog: fixDialog, isWindows: IS_WIN, openWinSecurity: openWinSecurity
  };
})(window.Studio = window.Studio || {});
