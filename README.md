# Everlyn Studio

IDE web chỉ dành cho Lua của Mini World: gợi ý code, tham chiếu, cảnh báo biến/hàm không dùng, suy luận kiểu, chia màn hình như Visual Studio Code nhưng chỉ giữ những gì cần cho Mini World. HTML/CSS/JS tĩnh, không có bước build (`.nojekyll`). Bố cục lấy cảm hứng từ Visual Studio, giao diện theo phong cách Lyra Night.

## Mục lục

- [Chạy thử](#chạy-thử)
- [Nhánh và phát hành](#nhánh-và-phát-hành)
- [Kiến trúc thư mục](#kiến-trúc-thư-mục)
- [Quy ước đặt tên](#quy-ước-đặt-tên)
- [Thứ tự nạp và chống cache](#thứ-tự-nạp-và-chống-cache)
- [Quy ước comment](#quy-ước-comment)
- [Theme](#theme)
- [Ngôn ngữ giao diện](#ngôn-ngữ-giao-diện)
- [Lưu dự án](#lưu-dự-án)
- [Cấu trúc dự án Mini World](#cấu-trúc-dự-án-mini-world)
- [Lỗi, cảnh báo và tham chiếu](#lỗi-cảnh-báo-và-tham-chiếu)
- [Định dạng tệp xuất/nhập](#định-dạng-tệp-xuấtnhập)
- [Logo mã hóa](#logo-mã-hóa)
- [Bản cài trên máy (Windows)](#bản-cài-trên-máy-windows)
- [Lộ trình](#lộ-trình)
- [Bản quyền](#bản-quyền)

## Chạy thử

Mở bằng một web server tĩnh bất kỳ (vd `python -m http.server` ở thư mục gốc repo) rồi vào `http://localhost:8000/`. Cần Chrome, Edge hoặc Opera (File System Access API).

## Nhánh và phát hành

| Nhánh | Dùng cho |
|---|---|
| `main` | Code đang phát triển, mọi thay đổi nhỏ vào đây |
| `beta` | Thử nghiệm các cập nhật lớn trước khi đưa vào `main` |
| `release` | Bản chạy thật: GitHub Pages phục vụ nhánh này. Đưa `main` lên `release` bằng pull request |

## Kiến trúc thư mục

Chia theo kiểu Models / Services / Views (giống ASP.NET MVC), nhưng trong `views/` mỗi màn hình giữ cả JS lẫn CSS của nó để sửa một tính năng chỉ cần mở một chỗ.

```
index.html                  Trang duy nhất: màn hình Get started + khung editor
desktop/                    Vỏ Electron cho bản Windows .exe
assets/
├─ AppLoader.js             Danh sách mọi CSS/JS theo thứ tự nạp, ghép partial HTML, phiên bản chống cache
├─ index.js · index.css     Khởi động (nạp cuối) · bố cục trang, chuyển màn hình, responsive
├─ data/                    ≈ Models: dữ liệu thuần, không logic (ID, thư viện Lua, bản dịch)
├─ services/                ≈ Services: logic không vẽ giao diện
│  ├─ core/                 theme, ngôn ngữ, IndexedDB, ghi đĩa, logo
│  ├─ project/              dự án trên ổ đĩa, phạm vi Mini World
│  ├─ lua/                  parser, suy luận kiểu
│  ├─ analysis/             gợi ý, tham chiếu, lỗi/cảnh báo, thu gọn code
│  └─ mw/                   phiên API, module, sự kiện, màu API Mini World
├─ views/                   ≈ Views: theo màn hình, HTML (partial) + JS + CSS cùng chỗ
│  ├─ shared/               ≈ Shared: toast/dialog/menu, khung hộp cài đặt, CSS dùng chung
│  ├─ start/                màn hình Get started
│  ├─ shell/                khung app: menu, activity bar, explorer, thanh trạng thái
│  ├─ editor/               vùng code và các lớp vẽ thêm trên Monaco
│  ├─ problems/             panel Problems
│  └─ dialogs/<hộp>/        settings, themes, register-event, insert-id, api-reference, api-loading, browser-blocked
├─ tools/<công cụ>/         Thư mục riêng cho công cụ, mỗi công cụ tự chứa JS + CSS
├─ themes/                  Chỗ DUY NHẤT có mã màu (xem phần Theme)
├─ img/app-icon.png        Icon app (cùng hình favicon.ico), hiện cố định ở màn hình tải
└─ img/protected/logo.bin   Logo mã hóa (giữ đúng đường dẫn này: Worker đọc theo nó)
```

Thêm tệp mới: logic không có giao diện → `services/<nhóm>/`; dữ liệu → `data/`; màn hình hoặc hộp thoại → `views/<màn hình>/` (HTML + JS + CSS cùng tên); công cụ ở menu Tools hoặc chuột phải → `tools/<công cụ>/`. Nhớ thêm đường dẫn vào danh sách `CSS` hoặc `JS` trong `assets/AppLoader.js` đúng thứ tự (không sửa `index.html`).

Một vài tệp hiện vẫn làm cả logic lẫn giao diện và được xếp theo vai trò chính: `MwEventService.js` (kèm hộp Register event), `ApiSessionService.js` (kèm màn hình tải API), `DiskService.js` (kèm hộp chặn trình duyệt), `SettingsView.js` (kèm hộp Themes). CSS của các hộp đó nằm ở `views/dialogs/<hộp>/`.

### Danh sách tệp

```
index.html                                                Màn hình Get started + khung editor (Monaco 0.52 từ cdnjs)
desktop/                                                  Bản Windows .exe (Electron): main.js, preload.js, offline.html; build qua GitHub Actions → Releases
assets/index.js                                           Khởi động (nạp cuối)
assets/index.css                                          Bố cục trang, chuyển màn hình, responsive

# assets/data/: ≈ Models, dữ liệu thuần
assets/data/ids/<loại>.json                               ID khối, vật phẩm, sinh vật, enchant, skin (JSON thường, tải khi cần)
assets/data/lua/LuaLibData.js                             Dữ liệu Lua 5.1 của sandbox: từ khóa, snippet, hàm toàn cục, thư viện chuẩn (mô tả tiếng Anh + tiếng Việt)
assets/data/i18n/ViData.js                                Từ điển tiếng Việt cho giao diện
assets/img/app-icon.png                                   Icon app (PNG 256px, cùng hình favicon.ico): cố định ở màn hình tải; ở Get started và thanh menu thì hiện khi logo mã hóa chưa tải xong
assets/img/protected/logo.bin                             Logo đã mã hóa (khóa LOGO_KEY nằm trong Cloudflare Worker, không có trong repo). Giữ nguyên đường dẫn: Worker lấy tệp theo đúng chỗ này

# assets/services/: ≈ Services, logic không vẽ giao diện
assets/services/analysis/DiagnosticService.js             Lỗi và cảnh báo (luật bên dưới), marker của Monaco, quick fix (Ctrl+.), mục Problems trong Editor settings
assets/services/analysis/FoldingService.js                Thu gọn code: --#region / --#endregion, khối chú thích --- và --[[ ]], thân function/if/for/while/do/repeat, bảng nhiều dòng
assets/services/analysis/IntellisenseService.js           Gợi ý code, gợi ý sau . và :, signature help, hover; provider cắm thêm (API Mini World, ID sau này)
assets/services/analysis/SymbolService.js                 Tham chiếu chính xác: go to definition, find/peek references, tô sáng chỗ dùng, đổi tên F2 trên mọi tệp cùng phạm vi, CodeLens "N references"
assets/services/core/DiskService.js                       Ghi tệp an toàn, quyền truy cập, lỗi → nguyên nhân + cách khắc phục, trình duyệt không hỗ trợ
assets/services/core/I18nService.js                       Ngôn ngữ giao diện: t()/tn(), dịch chữ tĩnh của index.html, báo module vẽ lại khi đổi
assets/services/core/LogoService.js                       Lấy logo mã hóa qua Worker, vẽ lên canvas[data-logo] + favicon; lỗi thì giữ icon app (app-icon.png)
assets/services/core/StoreService.js                      IndexedDB: danh sách gần đây, handle thư mục/tệp (không lưu code)
assets/services/core/ThemeService.js                      Danh sách lớp theme + Combo, áp lựa chọn đã lưu (nạp đồng bộ trong <head> để không nháy màu)
assets/services/lua/LuaParserService.js                   Tách token + parser Lua chịu lỗi: cây phạm vi từ vựng, biến cục bộ, chỗ dùng, gán toàn cục/trường, chú thích ---@param
assets/services/lua/LuaTypeService.js                     Suy luận kiểu (bảng, class qua setmetatable, chuỗi, hàm và kiểu trả về), gộp toàn cục của mọi script cùng phạm vi
assets/services/mw/ApiSessionService.js                   Phiên dữ liệu API với Worker everlyn-api: màn hình load, Turnstile, khoá phiên non-extractable, tải fragment mã hoá theo phiên
assets/services/mw/MwApiService.js                        Dựng kiểu cho toàn bộ API Mini World (module, enum, JSON/LoadLuaScript…) từ các fragment đã giải mã của phiên
assets/services/mw/MwColorService.js                      Màu theo ý nghĩa (semantic tokens): API Mini World (module, hàm, hằng số, tên sự kiện) và tên trong code Lua (biến local, tham số, self, hàm khai báo / gọi, toàn cục, field, thư viện Lua)
assets/services/mw/MwEventService.js                      API sự kiện Mini World (fragment mã hoá theo phiên từ Worker everlyn-api, chỉ giữ trong bộ nhớ; module ít dùng tải khi code nhắc tới): gợi ý tên sự kiện, tham số hàm xử lý, hover; nút Event trên thanh dưới editor hoặc Ctrl+Alt+E (đổi được trong Editor settings) chèn khung đăng ký sự kiện
assets/services/project/ScopeService.js                   Phạm vi code Mini World (Công cụ sáng tạo / từng UI), definition + references trong cùng phạm vi
assets/services/project/WorkspaceService.js               Dự án trên ổ đĩa (File System Access API), phát hiện tệp bị sửa/thêm/xóa ở ngoài

# assets/views/<màn hình>/: ≈ Views, JS + CSS của từng màn hình; shared/ = dùng chung
assets/views/dialogs/api-loading/*.css                    CSS: ApiLoadingView
assets/views/dialogs/api-reference/*.css                  CSS: ApiReferenceView
assets/views/dialogs/api-reference/ApiReferenceView.js    Hộp API reference (menu API, Ctrl+Alt+R): tra cứu module, sự kiện, enum, ID, mã màu rồi chèn vào code
assets/views/dialogs/browser-blocked/*.css                CSS: BrowserBlockedView
assets/views/dialogs/insert-id/*.css                      CSS: InsertIdView
assets/views/dialogs/insert-id/InsertIdView.js            ID khối, vật phẩm, sinh vật (assets/data/ids/*.json, tải khi cần): hộp Insert ID (nút # ID hoặc Ctrl+Alt+I, đổi được), chọn lại ID của số dưới con trỏ, hover tên, gợi ý theo tên ở tham số blockid/itemid/actorid
assets/views/dialogs/register-event/*.css                 CSS: RegisterEventView
assets/views/dialogs/settings/*.css                       CSS: SettingsView
assets/views/dialogs/settings/SettingsView.js             Cài đặt vùng code: font có sẵn (Google Fonts) + font tự nhập, cỡ chữ theo nấc, zoom, minimap, wrap; tab Features bật/tắt mọi tính năng nhỏ (có ô tìm); xuất/nhập toàn bộ cài đặt .json
assets/views/dialogs/themes/*.css                         CSS: SyntaxColorsView · ThemePickerView
assets/views/dialogs/themes/SyntaxColorsView.js           Màu cú pháp tự chỉnh cho từng loại chữ (true/false, nil, toán tử, dấu câu, tên hàm…), bộ tô màu Lua riêng, lưu riêng khỏi theme, xuất/nhập .json
assets/views/editor/*.css                                 CSS: ColorCodesView · CursorSkinView · EditorGroupsView · EditorTabsView · GutterMarksView · IndentGuidesView · OpSymbolsView
assets/views/editor/ColorCodesView.js                     Mã màu chữ Mini World trong chuỗi (#W #R #c…): ô màu, bảng chọn màu, tô màu chữ phía sau
assets/views/editor/CursorSkinView.js                     Skin con trỏ soạn thảo (Glow, Pill, I-beam, Gradient, Halo...)
assets/views/editor/EditorBarView.js                      Thanh dưới mỗi nhóm editor: zoom, số lỗi/cảnh báo, nút Event, # ID
assets/views/editor/EditorView.js                         Nhóm editor chia màn hình, tab (xem trước, ghim, kéo thả), Monaco, lưu tệp, lưu bố cục theo dự án
assets/views/editor/GutterMarksView.js                    Biểu tượng lỗi/cảnh báo cạnh số dòng, bấm để xem vấn đề
assets/views/editor/IndentGuidesView.js                   Vạch thụt lề theo code thật (mọi số dấu cách)
assets/views/editor/OpSymbolsView.js                      Vẽ toán tử thành ký hiệu dễ nhìn + tự sửa => / =<
assets/views/editor/SmartEnterView.js                     Enter hiểu Lua: tự thêm end/until, dấu phẩy trong bảng
assets/views/problems/*.css                               CSS: ProblemsView
assets/views/problems/ProblemsView.js                     Panel Problems của cả dự án (Ctrl+Shift+M) + nút đếm lỗi trên thanh trạng thái
assets/views/shared/*.css                                 CSS: BaseStyle · ButtonStyle · DialogStyle · FieldStyle · LogoStyle · MenuStyle · SettingsDialogView · ToastStyle
assets/views/shared/SettingsDialogView.js                 Khung chung cho hộp cài đặt (Editor settings, Themes): đầu hộp có ô tìm, tab dọc, thanh Save
assets/views/shared/UiView.js                             Toast, dialog, menu nổi (tự dịch nhãn)
assets/views/shell/*.css                                  CSS: ActivityBarView · ExplorerView · MenuBarView · StatusBarView
assets/views/shell/ShellView.js                           Explorer theo cấu trúc Mini World (checkbox bật/tắt), tìm trong dự án, menu, phím tắt
assets/views/start/*.css                                  CSS: RecentView · ResumeView · StartActionsView · StartHeaderView
assets/views/start/StartActionsView.js                    Tạo/mở dự án, thư mục, tệp; xuất/nhập .mwproj
assets/views/start/RecentView.js                          Thẻ dự án gần đây: nhóm theo ngày, lọc, tìm, ghim, xóa

# assets/tools/<công cụ>/: thư mục riêng, mỗi công cụ tự chứa JS + CSS
assets/tools/code-tools/CodeToolsTool.css                 Giao diện hộp Code tools
assets/tools/code-tools/CodeToolsTool.js                  Chuột phải trong editor: Beautify / Minify / Reformat đoạn code hoặc cả tệp
assets/tools/pixel-art/PixelArtTool.css                   Giao diện tab Image to pixel art
assets/tools/pixel-art/PixelArtTool.js                    Menu Tools › Image to pixel art (Ctrl+Alt+P, đổi được): tab công cụ biến ảnh thành script Lua dựng tranh bằng khối màu, lưu thẳng vào Công cụ sáng tạo

# assets/themes/: chỗ DUY NHẤT có mã màu
assets/themes/studio-night.css                            Theme gốc: MỌI biến màu, kể cả màu Monaco (--ed-*)
assets/themes/interface/<id>.css                         Interface khác: chỉ ghi đè biến giao diện
assets/themes/background/<id>.css                        Nền vùng code
assets/themes/code/<id>.css                              Màu chữ code
```

## Quy ước đặt tên

- Tệp JS/CSS: `<Tên><Vai trò>` viết PascalCase, không có tiền tố `_`. Vai trò: `Service` (services/), `View` (views/), `Data` (data/), `Tool` (tools/). Ví dụ `DiagnosticService.js`, `InsertIdView.js`, `LuaLibData.js`, `PixelArtTool.js`.
- CSS đi kèm một JS mang cùng tên (`InsertIdView.js` ↔ `InsertIdView.css`). CSS của màn hình nhưng không có JS riêng vẫn mang hậu tố `View` (`ExplorerView.css`). CSS dùng chung trong `views/shared/` mang hậu tố `Style` (`ButtonStyle.css`).
- Thư mục viết thường, nối bằng `-` (`insert-id/`, `pixel-art/`).
- Ngoại lệ: tệp theme (`themes/**/<id>.css`) và dữ liệu ID (`data/ids/<loại>.json`) giữ tên theo id vì được nạp theo id; `index.js`/`index.css` cùng tên với `index.html`.

## Partial HTML (kiểu Razor)

`index.html` chỉ còn khung trang: phần `<head>`, màn hình load (API gate, hiện ngay khi mở trang) và các thẻ `<partial>`. Giống `<partial name="_AppNavigation" />` của Razor, `<partial name="shell/MenuBarView"></partial>` được thay bằng nội dung tệp `assets/views/shell/MenuBarView.html`. Partial lồng nhau được, ví dụ `ShellView.html` ghép menu bar, activity bar, explorer, editor, problems và status bar:

```
index.html
├─ <partial name="start/StartView">        views/start/StartView.html          Màn hình Get started
├─ <partial name="shell/ShellView">        views/shell/ShellView.html          Khung editor
│  ├─ shell/MenuBarView                    views/shell/MenuBarView.html
│  ├─ shell/ActivityBarView                views/shell/ActivityBarView.html
│  ├─ shell/ExplorerView                   views/shell/ExplorerView.html
│  ├─ editor/EditorView                    views/editor/EditorView.html
│  ├─ problems/ProblemsView                views/problems/ProblemsView.html
│  └─ shell/StatusBarView                  views/shell/StatusBarView.html
└─ <partial name="shared/OverlayView">     views/shared/OverlayView.html       Dialog, menu chuột phải, toast
```

Partial là HTML thuần, không có logic. Hộp thoại vẫn do JS tự vẽ. Cần chạy qua web server (GitHub Pages, `python -m http.server`, app Windows); mở thẳng tệp bằng `file://` sẽ không tải được partial.

## Thứ tự nạp và chống cache

`index.html` chỉ có một thẻ nạp code của Studio: `<script src="assets/AppLoader.js?v=<phiên bản>">`. `AppLoader.js` giữ danh sách mọi tệp CSS/JS theo đúng thứ tự:

1. CSS (`themes/studio-night.css` → `views/shared` → các màn hình → `tools` → `index.css`) và `ThemeService.js` được ghi vào `<head>` bằng `document.write` khi trang đang được đọc, nên CSS vẫn chặn vẽ như `<link>` thường và theme đã chọn có trước khi vẽ (không nháy màu). JS được tải trước song song (`preload`).
2. Khi trang đọc xong, mọi `<partial>` được thay bằng nội dung tệp.
3. Sau đó JS chạy theo đúng thứ tự trong danh sách, `index.js` cuối cùng; xong hết thì phát sự kiện `studio-loaded` trên `document` (dùng sự kiện này thay cho `DOMContentLoaded`). Mỗi tệp gắn module vào đối tượng chung `Studio` (`S`), nên tệp dùng module khác phải đứng sau nó. Monaco loader (CDN) nằm trong `<head>` của `index.html` nên chạy trước mọi JS của Studio.

Chống cache: mỗi lần đẩy thay đổi HTML partial/CSS/JS, chỉ đổi giá trị `?v=` của thẻ `AppLoader.js` trong `index.html` (vd `20261218-18` → `20261218-19`). `AppLoader.js` tự đọc giá trị đó và gắn vào mọi tệp, nên trình duyệt tải lại hết và không bao giờ trộn bản mới với bản cũ.

## Quy ước comment

Đầu mỗi tệp có khối `<summary>`. Hàm có `/** <summary>...</summary> */`. Chia khối bằng region có nhãn `[Module]`:

- JS: `//#region [Tabs]` … `//#endregion`
- CSS: `/* #region [Card] */` … `/* #endregion */`
- HTML: `<!-- #region [Start] -->` … `<!-- #endregion -->`

Comment viết bằng tiếng Việt.

## Theme

Chỉ tệp trong `assets/themes/` được chứa mã màu (riêng màu mẫu của hộp chọn nằm trong `ThemeService.js`). Giao diện gồm 3 lớp:

- **Interface** (`themes/interface/<id>.css`): biến giao diện.
- **Background** (`themes/background/<id>.css`): `--ed-base`, `--ed-bg`, `--ed-line`, `--ed-sel`, `--ed-gutter*`, `--ed-cursor`.
- **Code colors** (`themes/code/<id>.css`): `--ed-fg`, `--ed-comment`, `--ed-keyword`, `--ed-string`, `--ed-number`, `--ed-func`, `--ed-global`, `--ed-op` và màu API Mini World `--ed-mw-module/method/const/event`.

Người dùng chọn cả bộ theo **Combo** (`COMBOS` trong `ThemeService.js`) hoặc chọn lẻ từng lớp. Mặc định (Studio Night + Night sky + Lavender) nằm trong `themes/studio-night.css`. Thêm một lựa chọn: tạo tệp CSS ở đúng thư mục rồi khai báo trong `LAYERS` (và `COMBOS` nếu muốn) của `ThemeService.js`. Màu cú pháp tự chỉnh từng loại chữ (Themes › Syntax colors) lưu riêng, không trộn vào theme.

## Ngôn ngữ giao diện

Hai ngôn ngữ: English và Tiếng Việt, chọn trong Editor settings › Language (đổi ngay, không cần tải lại). Chữ gốc viết bằng tiếng Anh trong code qua `S.i18n.t()` / `tn()`, bản dịch nằm trong `assets/data/i18n/ViData.js` (khóa = chữ tiếng Anh). Chữ tĩnh trong `index.html` được dịch tại chỗ; phần tử không cần dịch gắn `data-no-i18n`. Ngôn ngữ tài liệu (gợi ý, hover, sự kiện, API reference) là một cài đặt riêng ở cùng tab. Tên khối/vật phẩm/sinh vật chưa có bản dịch nên dùng chung. Menu có sẵn của Monaco (chuột phải, Ctrl+F) vẫn là tiếng Anh. Thêm `?i18n-missing` vào URL để gom chuỗi chưa dịch vào `Studio.i18n.missing`.

## Lưu dự án

- Dự án và script được lưu trên máy người dùng: tạo dự án = tạo một thư mục (kèm `.everlyn/project.json`), Ctrl+S ghi thẳng vào tệp. Code KHÔNG bao giờ được lưu trong trình duyệt; trình duyệt chỉ nhớ danh sách gần đây, handle thư mục và cài đặt.
- Dự án mới nằm mặc định trong `Documents/Everlyn Studio/<tên dự án>`. Lần đầu người dùng xác nhận thư mục một lần (trình duyệt không cho tự ghi), handle được nhớ trong IndexedDB (bản ghi `__home__`); đổi bằng nút Change… trong hộp tạo dự án. Mọi hộp chọn tệp/thư mục mở sẵn ở Documents.
- Trình duyệt không có File System Access API (Firefox, Safari, Brave chưa bật cờ) bị chặn tạo/mở dự án và được hướng dẫn cách bật. Dự án cũ còn lưu trong trình duyệt được nhắc chuyển ra máy (hoặc tải bản sao lưu `.mwproj`).
- Thanh trạng thái cho biết đã lưu / chưa lưu / đang lưu / lưu lỗi (kèm cách khắc phục) / mất quyền. Tự lưu: tắt, sau 1 giây, hoặc khi rời editor. Tệp bị chương trình khác sửa/xóa được phát hiện khi quay lại cửa sổ (so sánh, ghi đè hoặc dùng bản trên đĩa).
- "Remove from list" chỉ gỡ khỏi danh sách gần đây, không xóa tệp trên máy.

## Cấu trúc dự án Mini World

```
creative/<Nhóm>/<script>.lua         Creative Tools, vd creative/Triggers/main.lua
ui/<Tên UI>/<Nhóm>/<script>.lua      UI Editor, vd ui/Login/Triggers/checkday.lua
.everlyn/project.json                Tệp mô tả; khóa "mw.disabled" = nhóm/script đang tắt (checkbox trong Explorer)
```

Giống trong game, code ở các nơi khác nhau **không thấy nhau**: Creative Tools (Công cụ sáng tạo) là một phạm vi (mọi nhóm dùng chung biến toàn cục), mỗi UI là một phạm vi riêng. Gợi ý, go to definition và find references chỉ tìm trong cùng phạm vi; script hoặc nhóm đang tắt không được tính. Dự án cũ: tệp nằm ngoài `creative/` và `ui/` hiện ở mục "Other files" (chung một phạm vi); chuột phải → "Move into Creative Tools" để chuyển.

`_G` được hiểu như trong Lua: `_G.x`, `_G["x"]` và `function _G.x()` chính là toàn cục `x` (gợi ý sau `_G.`, tham chiếu, đổi tên, không báo "chưa khai báo"). Mỗi phạm vi có `_G` riêng nên `_G` của Creative Tools không thấy toàn cục của UI và ngược lại. Viết `local _G = ...` thì `_G` là biến thường.

API Mini World lấy qua phiên của Worker everlyn-api (assets/services/mw/ApiSessionService.js: một ngôn ngữ tài liệu mỗi phiên, mã hoá theo phiên, tải theo tầng): 33 module, hằng số, `JSON`/`LoadLuaScript`/`printtag`/`warn`, lớp nội bộ của khối lệnh trực quan `Trigger` (`Trigger:wait`, `Trigger.Actor:getPosition`...) và `threadpool` (`wait`, `work`). `Player` và `Creature` dùng được mọi hàm của `Actor` (như ví dụ chính thức `Player:getPosition(playerId)`). `GameRule` có các thuộc tính đọc/ghi thẳng (`GameRule.Weather = 2`). Hàm được dữ liệu đánh dấu nội bộ (chưa rõ công dụng) vẫn có trong gợi ý nhưng xếp cuối và ghi "internal".

## Lỗi, cảnh báo và tham chiếu

Mọi kiểm tra chạy theo phạm vi Mini World (Creative Tools / từng UI), bỏ qua script đang tắt; thông điệp theo ngôn ngữ giao diện (English / Tiếng Việt). Mỗi luật chỉnh được mức Off / Hint / Info / Warning / Error trong Editor settings › Problems.

| Luật | Mặc định | Báo khi |
|---|---|---|
| `syntax` | Error | Thiếu `end`/`)`, chuỗi chưa đóng, code sau `return`/`break` (Lua 5.1), `break` ngoài vòng lặp |
| `undefined-global` | Warning | Tên toàn cục không được khai báo trong phạm vi (nói rõ nếu nó ở UI khác hoặc chỉ ở script đang tắt; hàm bị chặn trong sandbox như `require`) |
| `unused-local` / `unused-function` | Hint | Biến / hàm cục bộ không được đọc (tên bắt đầu bằng `_` được bỏ qua) |
| `unused-param` | Hint | Tham số / biến vòng lặp cuối danh sách không dùng |
| `shadowing` | Warning | Biến cục bộ trùng tên che biến cục bộ khác, hoặc khai báo lại trong cùng khối |
| `unreachable` | Warning | Code sau `return`, `break`, `error()`, `while true` không có `break` |
| `arg-count` | Warning | Gọi hàm đã biết với thừa tham số, hoặc thiếu tham số bắt buộc (thư viện chuẩn; hàm có `---@param`) |
| `undefined-field` | Warning | Trường không có trong thư viện Lua / chuỗi (`math.flor`, `s:lenght()`), trong bảng tự tạo đã biết hết trường (`Store.nam`, chỉ khi bảng không bị truyền đi, không có khóa động hay metatable) và trong tham số hàm xử lý sự kiện (`e.notAField`, chỉ tên không thuộc sự kiện nào) |
| `type-mismatch` | Warning | Phép toán chắc chắn lỗi khi chạy: `"abc" + 1`, `true .. "x"`, `1 < "2"`, `#5` (chuỗi số như `"10" + 1` vẫn hợp lệ) |
| `not-callable` | Warning | Gọi một số, chuỗi, boolean |
| `duplicate-key` | Warning | Cùng một khóa hai lần trong `{ }` |
| `unknown-event` | Warning | `registerEvent("Player.Dye", ...)`: tên không phải sự kiện Mini World nên hàm xử lý không bao giờ chạy (gợi ý tên gần nhất) |

Tên API Mini World (module, enum, `JSON`, `LoadLuaScript`...) luôn được coi là đã khai báo; thêm tên khác trong "Ignored globals". Tắt tại chỗ bằng chú thích như Lua Language Server: `---@diagnostic disable-next-line: unused-local`, `disable-line`, `disable` / `enable` (không ghi luật = mọi luật). Quick fix (Ctrl+.): thêm `_` trước tên không dùng, bỏ qua tên toàn cục, bỏ qua trên dòng, tắt luật.

Tham chiếu: biến cục bộ theo phạm vi từ vựng, tên toàn cục trên mọi tệp cùng phạm vi, trường so theo kiểu suy luận (`Shop.buy`, `shop:buy()` của cùng bảng). Đổi tên (F2) sửa mọi tệp cùng phạm vi; tệp chưa mở thành "chưa lưu" (Ctrl+Alt+S lưu hết). CodeLens bật/tắt trong Editor settings › Code suggestions; dòng khai báo nhiều biến (`local ok, x, y = ...`) không hiện CodeLens cho từng biến.

## Định dạng tệp xuất/nhập

File màu cú pháp (Themes › Syntax colors › Export .json) là JSON: `{ "format": "everlyn-studio-syntax", "version": 1, "name", "tokens": { "bool": { "color": "#FF3366", "bold": true, "italic": false, "underline": false } } }`. Loại nào không có trong `tokens` thì theo bộ Code colors đang dùng.

File cài đặt (Editor settings › Features › Export settings, hoặc View › Export settings…) là JSON: `{ "format": "everlyn-studio-settings", "version": 1, "settings": { … }, "problems": { "rules", "ignore" }, "theme": { "ui", "bg", "code" }, "syntax": { … } }`. Khi nhập, giá trị sai kiểu hoặc không có trong danh sách lựa chọn sẽ bị bỏ qua.

Tệp dự án `.mwproj` là JSON: `{ "format": "everlyn-studio-project", "version": 1, "name", "files": { "path": "nội dung" }, "dirs": [], "mw": { "disabled": [] } }`.

## Logo mã hóa

Cùng cơ chế với ảnh bảo vệ của lyraeverlyn.github.io. Repo chỉ chứa `assets/img/protected/logo.bin`; khóa `LOGO_KEY` là secret của Cloudflare Worker `image.lyraeverlyn.workers.dev`. `LogoService.js` gọi `POST /token {p:"/Everlyn-Studio/"}` rồi `POST /img {t, p, i:["logo"]}`, nhận gói mã hóa riêng cho lượt xem (mảnh WebP xáo trộn) và vẽ lên canvas; lỗi thì giữ icon app `assets/img/app-icon.png`. Worker tải `logo.bin` từ repo theo đúng đường dẫn trên, nên đừng di chuyển tệp này. Favicon là bản PNG 64px tạo từ logo (favicon buộc phải là URL ảnh).

## Bản cài trên máy (Windows)

Thư mục `desktop/` là vỏ Electron: một cửa sổ riêng mở bản web trên GitHub Pages, nên Studio trong app luôn là bản mới nhất của web (không cần cài lại khi web cập nhật). Không ảnh hưởng tới trang web.

- Tải: trang Releases của repo → `Everlyn-Studio-Setup-<version>.exe`. Windows có thể hiện "Windows protected your PC" vì bản cài chưa ký số: bấm More info → Run anyway.
- Phát hành bản mới của vỏ app: tăng `version` trong `desktop/package.json` (và `APP_VERSION` trong `assets/AppLoader.js`, số hiện ở góc trang Get started) rồi push lên `main` (hoặc Actions › Desktop app › Run workflow). GitHub Actions build trên Windows và đưa lên Releases; app đã cài tự tải bản mới và hỏi khởi động lại.
- Pull request đổi `desktop/` chỉ build thử, tệp .exe nằm trong Artifacts của lần chạy.
- Chạy thử trên máy: `cd desktop && npm install && npm start` (biến `EVERLYN_URL` để trỏ sang server khác).
- Trong app: F11 toàn màn hình, Ctrl+Shift+I công cụ dev, Ctrl+Shift+R tải lại. Quyền thư mục được cấp ngay, không hỏi. Đóng khi còn tệp chưa lưu thì app hỏi lại.
- Icon: `desktop/build/icon.png` (nên là ảnh vuông 512×512).

## Lộ trình

- [x] Màn hình Get started, khung editor (explorer, tab, Monaco, lưu)
- [x] Lưu dự án trên máy, theme theo Combo hoặc chọn lẻ (giao diện, nền code, màu chữ code), màu cú pháp tự chỉnh
- [x] Chia màn hình editor, tab đầy đủ, zoom, chọn font và cỡ chữ
- [x] Explorer theo cấu trúc Mini World, bật/tắt nhóm và script, cô lập code giữa Công cụ sáng tạo và từng UI
- [x] Gợi ý code Lua: biến theo phạm vi, trường của bảng/class, thư viện chuẩn, từ khóa, snippet, signature help, hover; tài liệu tiếng Anh hoặc tiếng Việt
- [x] Toàn bộ API Mini World (33 module, enum, sự kiện, JSON, LoadLuaScript, Trigger): gợi ý, chữ ký hàm, hover, hộp Register event, API reference
- [x] ID khối, vật phẩm, sinh vật, enchant, skin: hộp Insert ID, chọn lại ID, hover tên, gợi ý theo tên tham số
- [x] Tham chiếu (CodeLens, tô sáng, đổi tên, peek), lỗi cú pháp, cảnh báo không dùng, toàn cục chưa khai báo, shadowing, code không tới được, sai số tham số, sai kiểu cơ bản; panel Problems
- [x] Khôi phục phiên làm việc (tab, chia màn hình, con trỏ, vị trí cuộn, chỗ gập code, Explorer)
- [x] Giao diện hai ngôn ngữ English / Tiếng Việt
- [x] Công cụ: Image to pixel art, Code tools (Beautify / Minify / Reformat)
- [x] Bản cài Windows (Electron, tự cập nhật)
- [ ] Theo dõi kiểu đầy đủ (cảnh báo sai kiểu khi truyền giữa hàm, kiểu trả về)
- [x] Partial HTML kiểu Razor, index.html chỉ còn khung trang
- [ ] Tách các tệp còn lẫn logic và giao diện (xem Kiến trúc thư mục)

## Bản quyền

Code (CSS, JS) theo MIT. Tên, hình ảnh © Lyra Everlyn. Xem `LICENSE`.
