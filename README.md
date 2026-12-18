# Everlyn Studio

IDE web chỉ dành cho Lua của Mini World. HTML/CSS/JS tĩnh, không có bước build (`.nojekyll`).
Bố cục lấy cảm hứng từ màn hình "Get started" của Visual Studio, giao diện theo phong cách Lyra Night.
Hai ngôn ngữ giao diện: English và Tiếng Việt, chọn trong Editor settings › Language (đổi ngay, không cần tải lại). Chữ gốc viết bằng tiếng Anh trong code qua `S.i18n.t()` / `tn()`, bản dịch nằm trong `assets/js/i18n/vi.js` (khóa = chữ tiếng Anh). Ngôn ngữ tài liệu (gợi ý, hover, sự kiện, Tra cứu API) là một cài đặt riêng ở cùng tab. Tên khối/vật phẩm/sinh vật chưa có bản dịch nên dùng chung. Menu có sẵn của Monaco (chuột phải trong vùng code, Ctrl+F) vẫn là tiếng Anh. Thêm `?i18n-missing` vào URL để gom chuỗi chưa dịch vào `Studio.i18n.missing`.

Chạy thử: mở bằng một web server tĩnh bất kỳ (vd `python -m http.server`), hoặc bật GitHub Pages cho nhánh `main`.
Dự án và script được lưu trên máy người dùng: tạo dự án = tạo một thư mục (kèm `.everlyn/project.json` mô tả dự án), Ctrl+S ghi thẳng vào tệp. Dự án mới nằm mặc định trong `Documents/Everlyn Studio/<tên dự án>`: lần đầu người dùng xác nhận thư mục một lần (hộp chọn mở sẵn ở Documents, vì trình duyệt không cho tự ghi), handle được nhớ trong IndexedDB (bản ghi `__home__`), lần sau tạo thẳng không hỏi; đổi được bằng nút Change… trong hộp tạo dự án. Mọi hộp chọn tệp/thư mục khác cũng mở ở Documents. Code KHÔNG bao giờ được lưu trong trình duyệt (trình duyệt chỉ nhớ danh sách gần đây, handle và cài đặt). Cần Chrome, Edge hoặc Opera (File System Access API); trình duyệt khác (Firefox, Safari, Brave chưa bật cờ) bị chặn tạo/mở dự án và được hướng dẫn cách bật. Dự án cũ còn lưu trong trình duyệt được nhắc chuyển ra máy (hoặc tải bản sao lưu .mwproj). Thanh trạng thái cho biết đã lưu / chưa lưu / đang lưu / lưu lỗi (kèm cách khắc phục) / mất quyền; có tự lưu (tắt, sau 1 giây, khi rời editor); tệp bị sửa hoặc xóa bởi chương trình khác được phát hiện khi quay lại cửa sổ (so sánh, ghi đè hoặc dùng bản trên đĩa).
"Remove from list" chỉ gỡ khỏi danh sách gần đây, không xóa tệp trên máy.

```
index.html                                          Màn hình Get started + khung editor (Monaco 0.52 từ cdnjs)
desktop/                                            Bản Windows .exe (Electron): main.js, preload.js, offline.html; build qua GitHub Actions → Releases

# Dữ liệu và hình
assets/data/ids/<loại>.json                         ID khối, vật phẩm, sinh vật, enchant, skin (JSON thường, tải khi cần)
assets/img/protected/logo.bin                       Logo đã mã hóa (khóa LOGO_KEY nằm trong Cloudflare Worker, không có trong repo)

# CSS: themes → components → module-components → index.css
assets/css/themes/studio-night.css                  Theme gốc: MỌI biến màu, kể cả màu Monaco (--ed-*)
assets/css/themes/interface/<ten>.css               Interface khác: chỉ ghi đè biến giao diện
assets/css/themes/background/<ten>.css              Nền vùng code
assets/css/themes/code/<ten>.css                    Màu chữ code
assets/css/components/_*.css                        Thành phần dùng chung: base, nút, ô nhập, dialog, menu, toast, logo, khung hộp cài đặt
assets/css/module-components/start/                 Màn hình Get started (header, thẻ dự án gần đây, cột hành động)
assets/css/module-components/shell/                 Khung editor (menubar, activity, explorer, tabs, nhóm editor chia màn hình, statusbar), Problems
assets/css/module-components/dialogs/               Từng hộp thoại: Themes, Editor settings, Syntax colors, Register event, Insert ID, API reference, màn hình tải API, chặn trình duyệt
assets/css/index.css                                Bố cục trang, chuyển màn hình, responsive

# JS assets/js/core/: Nền tảng: theme, logo, lưu trữ, ngôn ngữ, toast/dialog/menu, khung hộp cài đặt, ghi đĩa
assets/js/core/_disk.js                             Ghi tệp an toàn, quyền truy cập, lỗi → nguyên nhân + cách khắc phục, trình duyệt không hỗ trợ
assets/js/core/_i18n.js                             Ngôn ngữ giao diện: t()/tn(), dịch chữ tĩnh của index.html, báo module vẽ lại khi đổi
assets/js/core/_logo.js                             Lấy logo mã hóa qua Worker, vẽ lên canvas[data-logo] + favicon; lỗi thì giữ icon mặt trăng
assets/js/core/_settings-dialog.js                  Khung chung cho hộp cài đặt (Editor settings, Themes): đầu hộp có ô tìm, tab dọc, thanh Save
assets/js/core/_store.js                            IndexedDB: danh sách gần đây, handle thư mục/tệp (không lưu code)
assets/js/core/_theme.js                            Danh sách lớp theme + Combo, áp lựa chọn đã lưu (nạp đồng bộ trong <head> để không nháy màu)
assets/js/core/_ui.js                               Toast, dialog, menu nổi (tự dịch nhãn)

# JS assets/js/i18n/: Bản dịch giao diện
assets/js/i18n/vi.js                                Từ điển tiếng Việt cho giao diện

# JS assets/js/project/: Dự án trên ổ đĩa, phạm vi Mini World, dự án gần đây, tạo/mở/xuất nhập
assets/js/project/_actions.js                       Tạo/mở dự án, thư mục, tệp; xuất/nhập .mwproj
assets/js/project/_recent.js                        Thẻ dự án gần đây: nhóm theo ngày, lọc, tìm, ghim, xóa
assets/js/project/_scopes.js                        Phạm vi code Mini World (Công cụ sáng tạo / từng UI), definition + references trong cùng phạm vi
assets/js/project/_workspace.js                     Dự án trên ổ đĩa (File System Access API), phát hiện tệp bị sửa/thêm/xóa ở ngoài

# JS assets/js/lua/: Hiểu Lua: thư viện sandbox, parser, suy luận kiểu
assets/js/lua/_lua-lib.js                           Dữ liệu Lua 5.1 của sandbox: từ khóa, snippet, hàm toàn cục, thư viện chuẩn (mô tả tiếng Anh + tiếng Việt)
assets/js/lua/_lua-parse.js                         Tách token + parser Lua chịu lỗi: cây phạm vi từ vựng, biến cục bộ, chỗ dùng, gán toàn cục/trường, chú thích ---@param
assets/js/lua/_lua-types.js                         Suy luận kiểu (bảng, class qua setmetatable, chuỗi, hàm và kiểu trả về), gộp toàn cục của mọi script cùng phạm vi

# JS assets/js/analysis/: Phân tích code: gợi ý, tham chiếu, lỗi/cảnh báo, panel Problems, thu gọn
assets/js/analysis/_diagnostics.js                  Lỗi và cảnh báo (luật bên dưới), marker của Monaco, quick fix (Ctrl+.), mục Problems trong Editor settings
assets/js/analysis/_folding.js                      Thu gọn code: --#region / --#endregion, khối chú thích --- và --[[ ]], thân function/if/for/while/do/repeat, bảng nhiều dòng
assets/js/analysis/_intellisense.js                 Gợi ý code, gợi ý sau . và :, signature help, hover; provider cắm thêm (API Mini World, ID sau này)
assets/js/analysis/_problems.js                     Panel Problems của cả dự án (Ctrl+Shift+M) + nút đếm lỗi trên thanh trạng thái
assets/js/analysis/_symbols.js                      Tham chiếu chính xác: go to definition, find/peek references, tô sáng chỗ dùng, đổi tên F2 trên mọi tệp cùng phạm vi, CodeLens "N references"

# JS assets/js/mw/: Dữ liệu Mini World: phiên API, module, sự kiện, ID, tra cứu API, màu API, mã màu
assets/js/mw/_api-session.js                        Phiên dữ liệu API với Worker everlyn-api: màn hình load, Turnstile, khoá phiên non-extractable, tải fragment mã hoá theo phiên
assets/js/mw/_color-codes.js                        Mã màu chữ Mini World trong chuỗi (#W #R #c…): ô màu, bảng chọn màu, tô màu chữ phía sau
assets/js/mw/_mw-api.js                             Dựng kiểu cho toàn bộ API Mini World (module, enum, JSON/LoadLuaScript…) từ các fragment đã giải mã của phiên
assets/js/mw/_mw-colors.js                          Màu theo ý nghĩa (semantic tokens): API Mini World (module, hàm, hằng số, tên sự kiện) và tên trong code Lua (biến local, tham số, self, hàm khai báo / gọi, toàn cục, field, thư viện Lua)
assets/js/mw/_mw-events.js                          API sự kiện Mini World (fragment mã hoá theo phiên từ Worker everlyn-api, chỉ giữ trong bộ nhớ; module ít dùng tải khi code nhắc tới): gợi ý tên sự kiện, tham số hàm xử lý, hover; nút Event trên thanh dưới editor hoặc Ctrl+Alt+E (đổi được trong Editor settings) chèn khung đăng ký sự kiện
assets/js/mw/_mw-ids.js                             ID khối, vật phẩm, sinh vật (assets/data/ids/*.json, tải khi cần): hộp Insert ID (nút # ID hoặc Ctrl+Alt+I, đổi được), chọn lại ID của số dưới con trỏ, hover tên, gợi ý theo tên ở tham số blockid/itemid/actorid
assets/js/mw/_mw-ref.js                             Hộp API reference (menu API, Ctrl+Alt+R): tra cứu module, sự kiện, enum, ID, mã màu rồi chèn vào code

# JS assets/js/editor/: Vùng code: nhóm editor, thanh dưới, màu cú pháp, cài đặt, Enter thông minh, đường thụt lề, lề lỗi, ký hiệu toán tử
assets/js/editor/_editorbar.js                      Thanh dưới mỗi nhóm editor: zoom, số lỗi/cảnh báo, nút Event, # ID
assets/js/editor/_editors.js                        Nhóm editor chia màn hình, tab (xem trước, ghim, kéo thả), Monaco, lưu tệp, lưu bố cục theo dự án
assets/js/editor/_gutter-marks.js                   Biểu tượng lỗi/cảnh báo cạnh số dòng, bấm để xem vấn đề
assets/js/editor/_indent-guides.js                  Vạch thụt lề theo code thật (mọi số dấu cách)
assets/js/editor/_op-symbols.js                     Vẽ toán tử thành ký hiệu dễ nhìn + tự sửa => / =<
assets/js/editor/_settings.js                       Cài đặt vùng code: font có sẵn (Google Fonts) + font tự nhập, cỡ chữ theo nấc, zoom, minimap, wrap; tab Features bật/tắt mọi tính năng nhỏ (có ô tìm); xuất/nhập toàn bộ cài đặt .json
assets/js/editor/_smart-enter.js                    Enter hiểu Lua: tự thêm end/until, dấu phẩy trong bảng
assets/js/editor/_syntax.js                         Màu cú pháp tự chỉnh cho từng loại chữ (true/false, nil, toán tử, dấu câu, tên hàm…), bộ tô màu Lua riêng, lưu riêng khỏi theme, xuất/nhập .json

# JS assets/js/shell/: Explorer, tìm trong dự án, menu, phím tắt
assets/js/shell/_shell.js                           Explorer theo cấu trúc Mini World (checkbox bật/tắt), tìm trong dự án, menu, phím tắt
assets/js/index.js                                  Khởi động (nạp cuối)

# Công cụ: assets/tools/<công cụ>/, mỗi công cụ tự chứa JS + CSS của nó
assets/tools/code-tools/_code-tools.css             Giao diện hộp Code tools
assets/tools/code-tools/_code-tools.js              Chuột phải trong editor: Beautify / Minify / Reformat đoạn code hoặc cả tệp
assets/tools/pixel-art/_pixel-art.css               Giao diện tab Image to pixel art
assets/tools/pixel-art/_pixel-art.js                Menu Tools › Image to pixel art (Ctrl+Alt+P, đổi được): tab công cụ biến ảnh thành script Lua dựng tranh bằng khối màu, lưu thẳng vào Công cụ sáng tạo
```

File màu cú pháp (Themes › Syntax colors › Export .json) là JSON: `{ "format": "everlyn-studio-syntax", "version": 1, "name", "tokens": { "bool": { "color": "#FF3366", "bold": true, "italic": false, "underline": false } } }`. Loại nào không có trong `tokens` thì theo bộ Code colors đang dùng.

File cài đặt (Editor settings › Features › Export settings, hoặc View › Export settings…) là JSON: `{ "format": "everlyn-studio-settings", "version": 1, "settings": { … }, "problems": { "rules", "ignore" }, "theme": { "ui", "bg", "code" }, "syntax": { … } }`. Khi nhập, giá trị sai kiểu hoặc không có trong danh sách lựa chọn sẽ bị bỏ qua.

Tệp dự án `.mwproj` là JSON: `{ "format": "everlyn-studio-project", "version": 1, "name", "files": { "path": "nội dung" }, "dirs": [], "mw": { "disabled": [] } }`.

## Cấu trúc dự án Mini World

```
creative/<Nhóm>/<script>.lua         Creative Tools, vd creative/Triggers/main.lua
ui/<Tên UI>/<Nhóm>/<script>.lua      UI Editor, vd ui/Login/Triggers/checkday.lua
.everlyn/project.json                Tệp mô tả; khóa "mw.disabled" = nhóm/script đang tắt (checkbox trong Explorer)
```

Giống trong game, code ở các nơi khác nhau **không thấy nhau**: Creative Tools (Công cụ sáng tạo) là một phạm vi (mọi nhóm dùng chung biến toàn cục), mỗi UI là một phạm vi riêng. Gợi ý, go to definition và find references chỉ tìm trong cùng phạm vi; script hoặc nhóm đang tắt không được tính. Dự án cũ: tệp nằm ngoài `creative/` và `ui/` hiện ở mục "Other files" (chung một phạm vi); chuột phải → "Move into Creative Tools" để chuyển.

`_G` được hiểu như trong Lua: `_G.x`, `_G["x"]` và `function _G.x()` chính là toàn cục `x` (gợi ý sau `_G.`, tham chiếu, đổi tên, không báo "chưa khai báo"). Mỗi phạm vi có `_G` riêng nên `_G` của Creative Tools không thấy toàn cục của UI và ngược lại. Viết `local _G = ...` thì `_G` là biến thường.

API Mini World lấy qua phiên của Worker everlyn-api (assets/js/mw/_api-session.js: một ngôn ngữ tài liệu mỗi phiên, mã hoá theo phiên, tải theo tầng): 33 module, hằng số, `JSON`/`LoadLuaScript`/`printtag`/`warn`, lớp nội bộ của khối lệnh trực quan `Trigger` (`Trigger:wait`, `Trigger.Actor:getPosition`...) và `threadpool` (`wait`, `work`). `Player` và `Creature` dùng được mọi hàm của `Actor` (như ví dụ chính thức `Player:getPosition(playerId)`). `GameRule` có các thuộc tính đọc/ghi thẳng (`GameRule.Weather = 2`). Hàm được dữ liệu đánh dấu nội bộ (chưa rõ công dụng) vẫn có trong gợi ý nhưng xếp cuối và ghi "internal".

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

## Cấu trúc CSS

Thứ tự nạp trong HTML: theme → components → module-components → bố cục trang, rồi `_theme.js` thêm theme đang chọn vào cuối. Chỉ file trong `themes/` được chứa mã màu (riêng màu mẫu của hộp chọn nằm trong `_theme.js`). Giao diện gồm 3 lớp: **Interface** (`themes/<ten>.css`, biến giao diện), **Background** (`themes/background/<ten>.css`: `--ed-base`, `--ed-bg`, `--ed-line`, `--ed-sel`, `--ed-gutter*`, `--ed-cursor`) và **Code colors** (`themes/code/<ten>.css`: `--ed-fg`, `--ed-comment`, `--ed-keyword`, `--ed-string`, `--ed-number`, `--ed-func`, `--ed-global`, `--ed-op`). Người dùng chọn cả bộ theo **Combo** (`COMBOS` trong `_theme.js`) hoặc chọn lẻ từng lớp. Mặc định (Studio Night + Night sky + Lavender) nằm trong `studio-night.css`. Thêm một lựa chọn: tạo file CSS ở đúng thư mục rồi khai báo trong `LAYERS` (và `COMBOS` nếu muốn) của `_theme.js`.

## Quy ước đặt tên

File CSS/JS cùng tên với file HTML mà nó thuộc về (`index.html` → `index.css`, `index.js`). File con hoặc thành phần dùng kèm có dấu `_` ở đầu (`_shell.js`).

## Phiên bản tệp (chống cache)

Mọi `<link>`/`<script>` trỏ tới `assets/` trong `index.html` có đuôi `?v=<phiên bản>` giống nhau. Mỗi lần đẩy thay đổi CSS/JS lên `main`, đổi giá trị này (vd `20261212-2` → `20261212-3`) để trình duyệt tải lại hết, tránh lỗi HTML mới chạy với JS cũ trong cache.

## Quy ước comment

Đầu mỗi file có khối `<summary>`. Hàm có `/** <summary>...</summary> */`. Chia khối bằng region có nhãn `[Module]`:

- JS: `//#region [Tabs]` … `//#endregion`
- CSS: `/* #region [Card] */` … `/* #endregion */`
- HTML: `<!-- #region [Start] -->` … `<!-- #endregion -->`

## Logo mã hóa

Cùng cơ chế với ảnh bảo vệ của lyraeverlyn.github.io. Repo chỉ chứa `assets/img/protected/logo.bin`; khóa `LOGO_KEY` là secret của Cloudflare Worker `image.lyraeverlyn.workers.dev`. `_logo.js` gọi `POST /token {p:"/Everlyn-Studio/"}` rồi `POST /img {t, p, i:["logo"]}`, nhận gói mã hóa riêng cho lượt xem (cùng định dạng mảnh WebP xáo trộn) và vẽ lên canvas. Worker cần: cho phép trang `/Everlyn-Studio/` với ảnh `logo`, tải `logo.bin` từ repo Everlyn-Studio và giải mã bằng `env.LOGO_KEY`. Favicon là bản PNG 64px tạo từ logo (favicon buộc phải là URL ảnh).

## Lộ trình

- [x] Màn hình Get started, khung editor cơ bản (explorer, tab, Monaco, lưu)
- [x] Lưu dự án trên máy, theme theo Combo hoặc chọn lẻ (giao diện, nền code, màu chữ code)
- [x] Chia màn hình editor, tab đầy đủ, zoom Ctrl + lăn chuột, chọn font và cỡ chữ
- [x] Explorer theo cấu trúc Mini World, bật/tắt nhóm và script, cô lập code giữa Công cụ sáng tạo và từng UI
- [x] Gợi ý tên, go to definition, find references trong cùng phạm vi
- [x] Gợi ý code Lua: biến theo phạm vi từ vựng, trường của bảng/class, thư viện chuẩn, từ khóa, snippet, signature help, hover; tài liệu tiếng Anh hoặc tiếng Việt (Editor settings › Code suggestions)
- [x] API sự kiện Mini World (dữ liệu mã hóa): danh sách sự kiện, tham số, tài liệu en/vi, nút Event / Ctrl+Alt+E chèn khung đăng ký
- [x] ID khối, vật phẩm, sinh vật: hộp Insert ID, chọn lại ID, hover tên, gợi ý theo tên (bật/tắt trong Features)
- [x] Khôi phục phiên làm việc: mở lại dự án lần trước (thẻ Resume một chạm khi trình duyệt cần xin lại quyền), tab, chia màn hình, con trỏ, vùng chọn, vị trí cuộn, chỗ gập code, thư mục đang mở trong Explorer, ô tìm kiếm (chỉ lưu vị trí, không lưu code; bật/tắt trong Features › Session)
- [x] Toàn bộ API Mini World (33 module, enum, ErrorCode, JSON, LoadLuaScript): gợi ý, chữ ký hàm, hover theo ngôn ngữ tài liệu
- [ ] ID khối/vật phẩm/sinh vật: thêm bằng `S.intellisense.addProvider`
- [x] Tham chiếu (CodeLens, tô sáng, đổi tên, peek), lỗi cú pháp, cảnh báo biến/hàm/tham số không dùng, toàn cục chưa khai báo, shadowing, code không tới được, sai số tham số; panel Problems
- [x] Giao diện hai ngôn ngữ English / Tiếng Việt (Editor settings › Language)
- [ ] Theo dõi kiểu (đã có suy luận kiểu cho gợi ý; còn cảnh báo sai kiểu)

## Bản cài trên máy (Windows)

Thư mục `desktop/` là vỏ Electron: một cửa sổ riêng mở bản web trên GitHub Pages, nên Studio trong app luôn là bản mới nhất của web (không cần cài lại khi web cập nhật). Không ảnh hưởng tới trang web.

- Tải: trang Releases của repo → `Everlyn-Studio-Setup-<version>.exe`. Windows có thể hiện "Windows protected your PC" vì bản cài chưa ký số: bấm More info → Run anyway.
- Phát hành bản mới của vỏ app: tăng `version` trong `desktop/package.json` rồi push lên `main` (hoặc Actions › Desktop app › Run workflow). GitHub Actions build trên Windows và đưa lên Releases; app đã cài tự tải bản mới và hỏi khởi động lại.
- Pull request đổi `desktop/` chỉ build thử, tệp .exe nằm trong Artifacts của lần chạy.
- Chạy thử trên máy: `cd desktop && npm install && npm start` (biến `EVERLYN_URL` để trỏ sang server khác).
- Trong app: F11 toàn màn hình, Ctrl+Shift+I công cụ dev, Ctrl+Shift+R tải lại. Quyền thư mục được cấp ngay, không hỏi. Đóng khi còn tệp chưa lưu thì app hỏi lại.
- Icon: `desktop/build/icon.png` (nên là ảnh vuông 512×512).

## Bản quyền

Code (CSS, JS) theo MIT. Tên, hình ảnh © Lyra Everlyn. Xem `LICENSE`.
