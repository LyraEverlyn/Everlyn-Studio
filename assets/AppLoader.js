/**
 * <summary>
 * [App loader] Danh sách mọi tệp CSS/JS của Studio, theo đúng thứ tự nạp, để index.html chỉ cần một thẻ:
 *   <script src="assets/AppLoader.js?v=PHIÊN_BẢN"></script>
 * - Phiên bản chống cache chỉ ghi MỘT chỗ: đuôi ?v= của thẻ trên. Tệp này tự đọc nó và gắn vào mọi tệp bên dưới.
 * - Thêm tệp mới: thêm đường dẫn (tính từ assets/) vào CSS hoặc JS đúng chỗ. Tệp dùng module khác phải đứng sau nó.
 * - CSS + ThemeService.js ghi bằng document.write khi trang đang được đọc: chặn vẽ như thẻ <link> thường (không nháy giao diện).
 * - Partial HTML kiểu Razor: index.html và các tệp assets/views/<thư mục>/<Tên>View.html dùng <partial name="thư-mục/TênView"></partial>;
 *   khi trang đọc xong, mọi partial (cả lồng nhau) được thay bằng nội dung tệp, rồi mới nạp JS.
 * - JS chạy đúng thứ tự trong danh sách, sau khi HTML đã đủ; xong hết thì phát sự kiện 'studio-loaded' trên document.
 * </summary>
 */
(function(){
  //#region [Version]
  // Số phiên bản của Studio cho người dùng thấy (góc trang Get started, hộp What's new). Phải trùng "version" trong desktop/package.json:
  // mỗi lần phát hành thì tăng cả hai cùng lúc (khác với ?v= bên dưới, chỉ để chống cache).
  var APP_VERSION = '1.0.8';
  (window.Studio = window.Studio || {}).version = APP_VERSION;
  var me = document.currentScript;
  var base = me.src.replace(/AppLoader\.js.*$/, '');
  var v = (/[?&]v=([^&#]+)/.exec(me.src) || [])[1] || '';
  /** <summary>Đường dẫn đầy đủ kèm phiên bản.</summary> */
  function url(p){ return base + p + (v ? '?v=' + v : ''); }
  //#endregion

  //#region [CSS] themes → views/shared → views/<màn hình> → tools → index.css
  var CSS = [
    'themes/studio-night.css',
    'views/shared/BaseStyle.css',
    'views/shared/ButtonStyle.css',
    'views/shared/FieldStyle.css',
    'views/shared/DialogStyle.css',
    'views/shared/MenuStyle.css',
    'views/shared/ToastStyle.css',
    'views/shared/LogoStyle.css',
    'views/start/StartHeaderView.css',
    'views/start/RecentView.css',
    'views/start/StartActionsView.css',
    'views/start/ResumeView.css',
    'views/shell/MenuBarView.css',
    'views/shell/ActivityBarView.css',
    'views/shell/ExplorerView.css',
    'views/editor/EditorTabsView.css',
    'views/editor/EditorGroupsView.css',
    'views/editor/OpSymbolsView.css',
    'views/editor/ColorCodesView.css',
    'views/editor/IndentGuidesView.css',
    'views/editor/GutterMarksView.css',
    'views/editor/CursorSkinView.css',
    'views/shell/StatusBarView.css',
    'views/problems/ProblemsView.css',
    'views/dialogs/themes/ThemePickerView.css',
    'views/dialogs/settings/SettingsView.css',
    'views/shared/SettingsDialogView.css',
    'views/dialogs/themes/SyntaxColorsView.css',
    'views/dialogs/register-event/RegisterEventView.css',
    'views/dialogs/insert-id/InsertIdView.css',
    'views/editor/code-tools/CodeToolsView.css',
    'views/dialogs/api-reference/ApiReferenceView.css',
    'views/dialogs/api-loading/ApiLoadingView.css',
    'views/dialogs/browser-blocked/BrowserBlockedView.css',
    'views/dialogs/tool-options/ToolOptionsView.css',
    'views/tool-manager/ToolManagerView.css',
    'index.css'
  ];
  //#endregion

  //#region [Theme] nạp đồng bộ ngay sau CSS để theme đã chọn có trước khi vẽ (không nháy màu)
  var THEME = 'services/core/ThemeService.js';
  //#endregion

  //#region [JS list] theo đúng thứ tự chạy; index.js cuối cùng
  var JS = [
    'services/core/LogoService.js',
    'services/core/StoreService.js',
    'services/core/I18nService.js',
    'services/core/MarkdownService.js',
    'data/i18n/ViData.js',
    'views/shared/UiView.js',
    'views/shared/SettingsDialogView.js',
    'services/core/DiskService.js',
    'services/project/WorkspaceService.js',
    'services/project/ScopeService.js',
    'data/lua/LuaLibData.js',
    'services/lua/LuaParserService.js',
    'services/lua/LuaTypeService.js',
    'services/analysis/IntellisenseService.js',
    'services/mw/MwApiService.js',
    'services/mw/MwEventService.js',
    'views/dialogs/insert-id/InsertIdView.js',
    'views/dialogs/api-reference/ApiReferenceView.js',
    'services/mw/MwColorService.js',
    'views/dialogs/themes/SyntaxColorsView.js',
    'views/start/RecentView.js',
    'views/start/StartActionsView.js',
    'views/dialogs/settings/SettingsView.js',
    'services/mw/ApiSessionService.js',
    'services/account/AuthService.js',
    'services/account/ToolHubService.js',
    'services/account/ToolKitService.js',
    'services/account/ToolFrameService.js',
    'views/dialogs/tool-options/ToolOptionsView.js',
    'services/analysis/SymbolService.js',
    'services/analysis/DiagnosticService.js',
    'services/analysis/FoldingService.js',
    'views/editor/OpSymbolsView.js',
    'views/editor/ColorCodesView.js',
    'views/editor/SmartEnterView.js',
    'views/editor/IndentGuidesView.js',
    'views/editor/GutterMarksView.js',
    'views/editor/CursorSkinView.js',
    'views/editor/code-tools/CodeToolsView.js',
    'views/editor/EditorView.js',
    'views/tool-manager/ToolManagerView.js',
    'views/editor/EditorBarView.js',
    'views/shell/ShellView.js',
    'views/problems/ProblemsView.js',
    'index.js'
  ];
  //#endregion

  //#region [CSS + Theme] ghi ngay khi trang đang được đọc: CSS chặn vẽ như <link> thường, ThemeService chạy đồng bộ
  document.write(
    CSS.map(function(p){ return '<link rel="stylesheet" href="' + url(p) + '">'; }).join('')
    + '<script src="' + url(THEME) + '"><\/script>'
    // tải trước JS song song trong lúc chờ partial; thẻ <script> bên dưới dùng lại bản đã tải
    + JS.map(function(p){ return '<link rel="preload" as="script" href="' + url(p) + '">'; }).join('')
  );
  //#endregion

  //#region [Partials] giống Razor: <partial name="shell/MenuBarView"></partial> = nội dung assets/views/shell/MenuBarView.html
  var cache = Object.create(null);
  /** <summary>Tải một partial (mỗi tệp chỉ tải một lần).</summary> */
  function get(name){
    return cache[name] || (cache[name] = fetch(url('views/' + name + '.html')).then(function(r){
      if (!r.ok) throw new Error('partial ' + name + ': HTTP ' + r.status);
      return r.text();
    }));
  }
  /** <summary>Thay mọi thẻ <partial> trong root bằng nội dung tệp của nó, partial lồng nhau cũng được.</summary> */
  function render(root){
    return Promise.all([].slice.call(root.querySelectorAll('partial')).map(function(el){
      return get(el.getAttribute('name')).then(function(html){
        var t = document.createElement('template');
        t.innerHTML = html;
        return render(t.content).then(function(){ el.replaceWith(t.content); });
      });
    }));
  }
  //#endregion

  //#region [JS] chạy theo đúng thứ tự (async = false), sau khi mọi partial đã vào trang
  /** <summary>Nạp JS theo thứ tự; xong hết thì phát 'studio-loaded' (thay cho DOMContentLoaded mà các module từng chờ).</summary> */
  function scripts(){
    return new Promise(function(done, fail){
      JS.forEach(function(p, i){
        var s = document.createElement('script');
        s.src = url(p);
        s.async = false;
        s.onerror = function(){ fail(new Error('script ' + p)); };
        if (i === JS.length - 1) s.onload = done;
        document.head.appendChild(s);
      });
    });
  }
  /** <summary>Lỗi khi nạp: báo ngay trên màn hình load.</summary> */
  function failed(e){
    console.error('[app-loader]', e);
    var m = document.querySelector('#apiGate .ag-msg');
    if (m) m.textContent = 'Could not load Studio (' + e.message + '). Reload the page to try again.';
  }
  document.addEventListener('DOMContentLoaded', function(){
    render(document.body).then(scripts).then(function(){
      document.dispatchEvent(new Event('studio-loaded'));
    }).catch(failed);
  });
  //#endregion
})();
