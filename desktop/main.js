/**
 * <summary>
 * [Desktop] Vỏ Electron của Everlyn Studio: mở bản web trên GitHub Pages trong một cửa sổ riêng, như một app cài trên máy.
 * - Luôn tải bản online (APP_URL) nên Studio tự cập nhật theo web; Turnstile và máy chủ tài liệu vẫn thấy đúng tên miền.
 * - Không có Node trong trang web (contextIsolation + sandbox), chỉ cấp quyền cho chính trang Studio.
 * - Quyền thư mục (File System Access API) được cấp ngay khi Studio xin, không cần bấm thêm hộp hỏi.
 * - Liên kết ra ngoài mở bằng trình duyệt mặc định. Mất mạng → offline.html với nút Thử lại.
 * - Đóng cửa sổ khi còn tệp chưa lưu → hỏi lại (Electron mặc định im lặng chặn đóng).
 * - Thư mục dự án mặc định C:\Users\<tên>\Everlyn Studio được tạo sẵn; hộp chọn thư mục mở thẳng ở đó.
 * - Bản cài (.exe) tự kiểm tra bản mới trên GitHub Releases.
 * © Lyra Everlyn. Code theo giấy phép MIT.
 * </summary>
 */
'use strict';
const { app, BrowserWindow, Menu, dialog, shell, session, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

//#region [Config]
/** <summary>Trang Studio được mở. Biến môi trường EVERLYN_URL dùng khi thử với server khác.</summary> */
const APP_URL = process.env.EVERLYN_URL || 'https://lyraeverlyn.github.io/Everlyn-Studio/';
const APP = new URL(APP_URL);
/** <summary>Các quyền trang Studio được dùng; quyền khác đều bị từ chối.</summary> */
const ALLOWED = new Set(['fileSystem', 'clipboard-read', 'clipboard-sanitized-write', 'notifications', 'fullscreen']);
/** <summary>Thư mục dự án mặc định: C:\Users\<tên>\Everlyn Studio. Nằm ngoài Documents/Desktop nên Controlled folder access của Windows không chặn.</summary> */
const PROJECTS_DIR = path.join(app.getPath('home'), 'Everlyn Studio');
const VI = () => /^vi\b/i.test(app.getLocale());
const STATE_FILE = () => path.join(app.getPath('userData'), 'window-state.json');
//#endregion

//#region [Helpers]
/** <summary>URL có thuộc Studio không (cùng origin và nằm trong đường dẫn của Studio).</summary> */
function isStudio(url){
  try { const u = new URL(url); return u.origin === APP.origin && u.pathname.startsWith(APP.pathname); }
  catch (e) { return false; }
}
/** <summary>Origin của một URL ('' nếu không hợp lệ).</summary> */
function originOf(url){
  try { return new URL(url).origin; } catch (e) { return ''; }
}
/** <summary>Mở link ngoài bằng trình duyệt / app mặc định (chỉ http/https/mailto và trang Windows Security).</summary> */
function openOutside(url){
  // windowsdefender: = trang Ransomware protection của Windows Security (Studio mở khi Controlled folder access chặn ghi)
  if (/^(https?:|mailto:)/i.test(url) || /^windowsdefender:\/\/ransomwareprotection\/?$/i.test(url)) shell.openExternal(url);
}
/** <summary>Kích thước/vị trí cửa sổ lần trước.</summary> */
function loadState(){
  try { return JSON.parse(fs.readFileSync(STATE_FILE(), 'utf8')); } catch (e) { return { width: 1400, height: 880 }; }
}
function saveState(win){
  try {
    const b = win.getNormalBounds();
    fs.writeFileSync(STATE_FILE(), JSON.stringify({ x: b.x, y: b.y, width: b.width, height: b.height, max: win.isMaximized() }));
  } catch (e) {}
}
//#endregion

//#region [User agent]
// Bỏ chữ "Electron/x" và "EverlynStudio/x" khỏi User-Agent để trang (và Turnstile) thấy một Chromium bình thường.
// userAgentFallback đổi cả header lẫn navigator.userAgent nên vân tay client/server vẫn khớp nhau.
app.userAgentFallback = app.userAgentFallback
  .replace(/\s?(Electron|EverlynStudio|Everlyn Studio|everlyn-studio)\/\S+/gi, '');
//#endregion

//#region [Projects folder]
// Tự tạo thư mục dự án, rồi cho "documents" trỏ vào nó: mọi hộp chọn của Studio (startIn: 'documents') mở thẳng ở đây,
// lần đầu người dùng chỉ cần bấm Select Folder. Thư mục được cho phép trong setupRestricted (nằm trong thư mục người dùng).
try { fs.mkdirSync(PROJECTS_DIR, { recursive: true }); app.setPath('documents', PROJECTS_DIR); } catch (e) {}
ipcMain.on('everlyn:info', (e) => {
  const url = (e.senderFrame && e.senderFrame.url) || '';
  e.returnValue = originOf(url) === APP.origin ? { version: app.getVersion(), projectsDir: PROJECTS_DIR, platform: process.platform } : null;
});
//#endregion

//#region [Window]
let win = null;

function createWindow(){
  const st = loadState();
  win = new BrowserWindow({
    x: st.x, y: st.y, width: st.width || 1400, height: st.height || 880,
    minWidth: 720, minHeight: 480,
    title: 'Everlyn Studio',
    icon: path.join(__dirname, 'build', 'icon.png'),
    backgroundColor: '#0d0f1e',
    autoHideMenuBar: true,
    show: false,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, preload: path.join(__dirname, 'preload.js') }
  });
  if (st.max) win.maximize();
  win.once('ready-to-show', () => win.show());
  ['resize', 'move', 'close'].forEach(ev => win.on(ev, () => saveState(win)));
  win.on('closed', () => { win = null; });

  const wc = win.webContents;

  // Link mở cửa sổ mới (target=_blank, window.open): trang Studio thì mở tại chỗ, còn lại ra trình duyệt.
  wc.setWindowOpenHandler(({ url }) => {
    if (isStudio(url)) { wc.loadURL(url); return { action: 'deny' }; }
    openOutside(url);
    return { action: 'deny' };
  });
  // Chặn rời khỏi Studio trong cửa sổ app (trang offline.html được phép quay lại Studio).
  wc.on('will-navigate', (e, url) => {
    if (isStudio(url)) return;
    e.preventDefault();
    openOutside(url);
  });

  // Còn tệp chưa lưu: trang đặt beforeunload, Electron không tự hỏi nên phải hỏi ở đây.
  wc.on('will-prevent-unload', (e) => {
    const vi = VI();
    const r = dialog.showMessageBoxSync(win, {
      type: 'warning',
      buttons: vi ? ['Vẫn thoát', 'Ở lại'] : ['Leave anyway', 'Stay'],
      defaultId: 1, cancelId: 1,
      title: 'Everlyn Studio',
      message: vi ? 'Còn tệp chưa lưu.' : 'Some files are not saved.',
      detail: vi ? 'Nếu thoát bây giờ, các thay đổi chưa lưu sẽ mất.' : 'If you leave now, unsaved changes will be lost.'
    });
    if (r === 0) e.preventDefault(); // preventDefault ở đây = bỏ qua beforeunload, cho đóng
  });

  // Mất mạng / không tải được trang chính → trang offline có nút Thử lại.
  wc.on('did-fail-load', (e, code, desc, url, isMain) => {
    if (!isMain || code === -3) return; // -3 = bị hủy (chuyển trang), không phải lỗi
    win.loadFile(path.join(__dirname, 'offline.html'), { query: { url: APP_URL, code: String(code), lang: VI() ? 'vi' : 'en' } });
  });

  // Phím tắt của trình duyệt mà app không có menu: F11 toàn màn hình, Ctrl+Shift+I công cụ dev, Ctrl+Shift+R tải lại.
  // (F12, F5, Ctrl+R... để nguyên cho Studio dùng.)
  wc.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    const ctrl = input.control || input.meta;
    if (input.key === 'F11' && !ctrl && !input.alt && !input.shift) { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
    else if (ctrl && input.shift && input.code === 'KeyI') { wc.toggleDevTools(); e.preventDefault(); }
    else if (ctrl && input.shift && input.code === 'KeyR') { wc.reloadIgnoringCache(); e.preventDefault(); }
  });

  wc.loadURL(APP_URL);
}
//#endregion

//#region [Permissions]
/** <summary>Chỉ trang Studio được cấp quyền, và chỉ những quyền trong ALLOWED.</summary> */
function setupPermissions(){
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((wc, permission, cb, details) => {
    const from = (details && (details.requestingUrl || details.securityOrigin)) || (wc && wc.getURL()) || '';
    cb(ALLOWED.has(permission) && originOf(from) === APP.origin);
  });
  ses.setPermissionCheckHandler((wc, permission, origin) => {
    return ALLOWED.has(permission) && originOf(origin) === APP.origin;
  });
}

/**
 * <summary>Chromium chặn mở một số thư mục "hệ thống" (Documents, Desktop, thư mục người dùng, ổ C:\...).
 * Chrome hiện hộp báo, còn Electron không có listener thì hủy im lặng (trang chỉ thấy AbortError).
 * Ở đây: thư mục nằm trong thư mục người dùng (trừ AppData và chính thư mục người dùng) → cho phép, như Visual Studio;
 * còn lại (thư mục Windows, Program Files...) → báo và mở lại hộp chọn.</summary>
 */
function setupRestricted(){
  const home = path.resolve(app.getPath('home'));
  const appData = [app.getPath('appData'), path.join(home, 'AppData')].map(p => path.resolve(p).toLowerCase());
  session.defaultSession.on('file-system-access-restricted', (e, details, cb) => {
    const p = path.resolve(details.path || ''), low = p.toLowerCase(), h = home.toLowerCase();
    const inHome = low.startsWith(h + path.sep) && !appData.some(a => low === a || low.startsWith(a + path.sep));
    if (originOf(details.origin) === APP.origin && inHome) return cb('allow');
    const vi = VI();
    const r = dialog.showMessageBoxSync(win, {
      type: 'warning',
      buttons: vi ? ['Chọn thư mục khác', 'Hủy'] : ['Choose another folder', 'Cancel'],
      defaultId: 0, cancelId: 1,
      title: 'Everlyn Studio',
      message: vi ? 'Không dùng được thư mục này.' : 'This folder can’t be used.',
      detail: (vi ? 'Đây là thư mục hệ thống được bảo vệ: ' : 'It is a protected system folder: ') + p +
        (vi ? '\nHãy chọn hoặc tạo một thư mục khác, ví dụ trong Documents.' : '\nPick or create another folder, for example inside Documents.')
    });
    cb(r === 0 ? 'tryAgain' : 'deny');
  });
}
//#endregion

//#region [Auto update]
/** <summary>Bản cài .exe: kiểm tra bản mới trên GitHub Releases, tải ngầm, cài khi thoát app.</summary> */
function setupUpdates(){
  if (!app.isPackaged) return;
  let updater;
  try { updater = require('electron-updater').autoUpdater; } catch (e) { return; }
  updater.on('update-downloaded', (info) => {
    const vi = VI();
    const r = dialog.showMessageBoxSync(win, {
      type: 'info',
      buttons: vi ? ['Khởi động lại ngay', 'Để sau'] : ['Restart now', 'Later'],
      defaultId: 0, cancelId: 1,
      title: 'Everlyn Studio',
      message: vi ? 'Đã tải bản ' + info.version + '.' : 'Version ' + info.version + ' is ready.',
      detail: vi ? 'Bản mới sẽ được cài khi bạn khởi động lại app.' : 'It will be installed when you restart the app.'
    });
    if (r === 0) updater.quitAndInstall();
  });
  updater.on('error', () => {}); // không có mạng / chưa có bản phát hành: bỏ qua
  updater.checkForUpdates().catch(() => {});
}
//#endregion

//#region [Boot]
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // Mở app lần nữa → đưa cửa sổ đang mở lên trước.
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    setupPermissions();
    setupRestricted();
    createWindow();
    setupUpdates();
  });
  app.on('window-all-closed', () => app.quit());
}
//#endregion
