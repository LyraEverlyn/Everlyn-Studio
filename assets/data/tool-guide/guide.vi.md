# Viết công cụ cho Everlyn Studio

Công cụ là một **trang web nhỏ** mà Studio mở trong một tab riêng. Nó là một thư mục có `index.html`, CSS, JS và ảnh. Bạn đăng thư mục ở **Quản lý công cụ › Đăng**, tài khoản được phép sẽ tải về ở **Duyệt**.

## Bắt đầu nhanh

1. Bấm **Tải template** ở trên rồi giải nén.
2. Mở `tool.json`, đổi `id` (a-z, 0-9 và `-`, 2–40 ký tự, không trùng trên chợ), `name` và `desc`.
3. Viết trang trong `index.html`, xử lý trong `js/app.js`.
4. Trong Studio mở **Quản lý công cụ › Đăng › Công cụ mới**, chọn thư mục rồi bấm **Đăng lên chợ**.
5. Muốn sửa lỗi: tăng `version` trong `tool.json` (ví dụ `1.0.0` → `1.0.1`), chọn công cụ ở **Đang có trên chợ** rồi bấm **Đăng bản cập nhật**. Mọi người sẽ thấy ở **Cập nhật**.

## Thư mục đề xuất

| Đường dẫn | Là gì |
|---|---|
| `tool.json` | Id, phiên bản, tên, phiên bản template |
| `index.html` | Trang đầu (trang đầy đủ `<!DOCTYPE html>`) |
| `css/base.css` | Kiểu nền riêng của công cụ: màu mặc định, chữ, `.btn`, `.field`, ô tick |
| `css/style.css` | Bố cục và giao diện riêng, dùng màu của `base.css` |
| `js/standalone.js` | Cho công cụ chạy ngoài Studio (đừng sửa) |
| `js/app.js` | Toàn bộ xử lý, gói trong một hàm |
| `lang/vi.json` | Chữ tiếng Việt của công cụ |
| `icon.svg` / `icon.png` | Icon công cụ, tự được lấy |
| `README.md` / `README.vi.md` | Hiện ở tab **Tổng quan** của công cụ |
| `img/`, `data/` | Ảnh và tệp dữ liệu trang dùng |

Có thể thêm trang (`about.html`, `settings.html`): bấm link tới trang đó sẽ mở ngay trong tab.

## tool.json

| Trường | Bắt buộc | Ý nghĩa |
|---|---|---|
| `id` | có | Id duy nhất, không đổi sau lần đăng đầu |
| `version` | có | `chính.phụ.vá`; mỗi bản cập nhật phải cao hơn |
| `template` | không | Phiên bản template đã dùng (`1.1.0`) |
| `name` | có | `{ "en": "…", "vi": "…" }`; một ngôn ngữ là đủ |
| `desc` | không | Một dòng, cùng dạng với `name` |
| `icon` | không | Lớp Font Awesome (`fa-solid fa-flask`) hoặc đường dẫn ảnh; tệp `icon.*` ở gốc được ưu tiên hơn lớp |
| `entry` | không | Trang đầu, mặc định `index.html` |

Tác giả do máy chủ đặt theo tài khoản của bạn. Ai được tải chọn trong form đăng (mặc định **Mọi người**).

## Giới hạn

- Tối đa **300 tệp** và khoảng **5,5 MB** (ảnh tính khoảng 1,3 lần).
- Tên tệp: chữ, số, dấu cách và `. _ - ( )`. Tệp ẩn (`.git`, `.vscode`) và `node_modules` bị bỏ qua.
- Không có máy chủ riêng: trang không gọi được backend của nó. Tệp được đọc từ trong gói.

## Công cụ phải tự đứng được

Công cụ là một trang web độc lập. Nó phải chạy và nhìn đúng **khi không có Studio**: mở bằng trình duyệt bất kỳ hoặc live preview (VS Code Live Preview, Live Server). Studio chỉ thêm màu theme và các API của nó lên trên.

- **Tự mang toàn bộ kiểu.** Tự nạp phông, Font Awesome và `css/base.css` trong `index.html`; đừng dựa vào kiểu Studio chèn vào.
- **Màu** là các biến khai báo trong `base.css` (`--page`, `--surface`, `--panel`, `--row`, `--line`, `--text`, `--muted`, `--faint`, `--lav`, `--sky`, `--rose`, `--gold`…). Chúng viết dạng `:where(:root){…}`, nên trong Studio màu theme của người dùng thắng và công cụ đổi theo mọi theme; mở riêng thì dùng màu mặc định. Dùng các biến này thay cho màu cố định.
- **`js/standalone.js`** phải nạp ngay trước `app.js`. Studio luôn giữ một bản dự phòng: nút **standalone.js** cạnh **Tải template** (cho công cụ cũ, hoặc thay bản bị hỏng). Trong Studio nó không làm gì. Khi mở riêng nó:
  - hiện `[[English text]]` bằng tiếng Anh, hoặc tiếng Việt từ `lang/vi.json` khi trình duyệt dùng tiếng Việt (cần server cục bộ; trang mở bằng `file://` có thể vẫn là tiếng Anh);
  - cho một `Studio` thu nhỏ: `prefs` (lưu ở localStorage), `ui.toast`, `ui.esc`, `ui.confirm`, `ui.prompt`;
  - trả về "không có" cho những gì chỉ Studio có: `Studio.editors.workspace()` → `null`, `Studio.auth.user()` → `null`, `tool.file()` → `null`. `Studio.standalone` là `true`.
- Vì vậy công cụ phải xử lý được khi **không có dự án** và **không có tài khoản**: ví dụ tắt nút "Lưu vào dự án" kèm lý do, nhưng phần còn lại vẫn chạy.
- Thử cả hai cách trước khi đăng: mở `index.html` bằng live preview, rồi cài công cụ trong Studio.

## Trang khi chạy

- Studio đặt màu theme vào đầu `<head>` (thay màu mặc định của `base.css`). Tắt bằng `<meta name="everlyn-kit" content="off">`.
- Đường dẫn tương đối trong `src`, `href`, `url(...)` của CSS, `@import` và `fetch('data/x.json')` đều đọc tệp trong gói.
- Lỗi chưa bắt sẽ hiện thành thông báo của Studio.
- Phím tắt Studio (Ctrl+S, Ctrl+W…) vẫn dùng được khi đang ở trong công cụ. Ctrl+C, V, X, A, Z, Y để trang tự xử lý.

## Chữ hai ngôn ngữ

- Trong HTML viết `[[English text]]`. Studio thay bằng ngôn ngữ của người dùng.
- Trong JS dùng `tool.t('Hello, {0}!', name)`.
- Chữ tiếng Việt để trong `lang/vi.json`: `{ "English text": "Chữ tiếng Việt" }`.
- Đổi ngôn ngữ thì trang tải lại. Nếu gọi `tool.onLang(fn)` thì trang KHÔNG tải lại và bạn phải tự dịch lại mọi chữ, kể cả `[[…]]` trong HTML.

## window.tool

| Thành phần | Tác dụng |
|---|---|
| `tool.id`, `tool.version` | Id và phiên bản đã cài |
| `tool.lang()` | `'en'` hoặc `'vi'` |
| `tool.t(text, …args)` | Dịch chữ tiếng Anh, điền `{0}`, `{1}` |
| `tool.file(path)` | Nội dung một tệp trong gói (chữ, hoặc data URL với ảnh) |
| `tool.url(path)` | URL của một tệp trong gói (`img.src`, `new Worker`) |
| `tool.files()` | Danh sách mọi tệp trong gói |
| `tool.go(path)` | Mở trang `.html` khác của gói trong tab này |
| `tool.open()` / `tool.close()` | Hiện / đóng tab công cụ |
| `tool.onLang(fn)` | Gọi với ngôn ngữ mới thay vì tải lại |
| `tool.onTheme(fn)` | Gọi sau khi đổi theme (cho hình vẽ canvas) |

## API Studio được dùng

`window.Studio` là ứng dụng Studio. Chỉ dùng các API dưới đây; phần còn lại là nội bộ, có thể đổi mà không báo trước.

| API | Tác dụng |
|---|---|
| `Studio.ui.toast(text, type)` | Thông báo; type `'ok'`, `'err'` hoặc bỏ trống |
| `Studio.ui.confirm(title, text, okLabel)` | Hộp có/không → `Promise<boolean>` |
| `Studio.ui.prompt(title, label, value)` | Hộp nhập chữ → `Promise<string hoặc null>` |
| `Studio.ui.esc(text)` | Escape chữ trước khi đưa vào HTML |
| `Studio.prefs.get(key, def)` / `set(key, value)` | Cài đặt nhỏ được lưu; dùng khoá `tool.<id của bạn>…` |
| `Studio.auth.user()` | Tài khoản đang đăng nhập `{ name, avtUrl, role }` |
| `Studio.editors.workspace()` | Dự án đang mở, hoặc `null` |
| `ws.files[path]`, `ws.exists(path)` | Đọc tệp trong dự án / kiểm tra có tồn tại |
| `await ws.mkdir(dir)`, `await ws.write(path, text)` | Tạo thư mục / ghi tệp lên máy người dùng |
| `Studio.editors.open(path)` / `openBeside(path)` | Mở tệp dự án trong trình soạn thảo |

Đường dẫn dự án có dạng `creative/Triggers/main.lua` hoặc `ui/MyUI/Triggers/main.lua`. Hãy hỏi trước khi ghi đè tệp người dùng đã có.

## Cấu trúc đề xuất cho app.js

`js/app.js` được chia khối bằng các dòng chú thích lớn:

- **DO NOT CHANGE** (đầu và cuối tệp): nối trang với Studio. Khối này cho bạn `S`, `tool`, `t`, `PREF`, `$`, `actions`, `render`, và tự nối nút bấm, đổi ngôn ngữ. Đừng sửa các dòng này.
- **YOUR CODE IS HERE … END OF YOUR CODE**: mọi code của bạn viết giữa hai dòng này.

```js
// ==================== DO NOT CHANGE ====================
(function(S, tool){
  var t = tool.t, PREF = 'tool.' + tool.id, $ = …, actions = {}, render = …;
// ================= END OF DO NOT CHANGE =================

  // ==================== YOUR CODE IS HERE ====================
  //#region [State]   dữ liệu + đọc/lưu
  //#region [View]    render = function(){ … } vẽ mọi thứ từ state
  //#region [Actions] actions.ten = function(){ … } cho nút data-act="ten"
  // ==================== END OF YOUR CODE ====================

// ==================== DO NOT CHANGE ====================
  // trình nghe click cho data-act, render() lần đầu
})(window.Studio, window.tool);
// ================= END OF DO NOT CHANGE =================
```

- Để mọi thứ trong hàm: không tạo biến toàn cục.
- Gán `render` một lần; nó vẽ từ `state`. Đổi ngôn ngữ thì Studio tải lại trang, mọi chữ được dịch lại.
- Thêm nút `data-act="ten"` trong `index.html` và hàm `actions.ten`: không cần tự thêm trình nghe.
- Việc ghi đĩa, gọi mạng bọc trong `try { … } catch (e) { Studio.ui.toast(…, 'err') }`.

## Phiên bản template

Template có phiên bản riêng, ghi trong `tool.json` ở trường `template`. Khi hướng dẫn hoặc template đổi điều quan trọng, phiên bản tăng lên và thay đổi được ghi ở bảng dưới, để bạn biết cần sửa gì ở công cụ cũ.

| Template | Thay đổi |
|---|---|
| **1.1.0** | Công cụ tự đứng được: `css/base.css` (màu, nút, ô nhập, ô tick riêng; phông và Font Awesome nạp trong `index.html`) và `js/standalone.js` (chạy ngoài Studio). `app.js` không còn dùng `tool.onLang`, nên đổi ngôn ngữ thì trang tải lại và chữ trong HTML cũng được dịch. Nâng công cụ cũ: chép `css/base.css` và `js/standalone.js`, chép các dòng `<link>` và `<script>` của `index.html` |
| **1.0.1** | `js/app.js` đánh dấu khối **DO NOT CHANGE** và chỗ **YOUR CODE IS HERE**; `render`, `actions` có sẵn ở khối đầu |
| **1.0.0** | Template đầu tiên: `tool.json`, `index.html`, `css/`, `js/app.js`, `lang/vi.json`, `icon.svg`, README |

## Trước khi đăng

- [ ] `id` đã chốt và `version` cao hơn bản trên chợ
- [ ] Mọi chữ trong HTML là `[[…]]`, mọi chữ trong JS qua `tool.t`, và `lang/vi.json` có đủ
- [ ] Công cụ nhìn ổn ở theme tối và theme sáng
- [ ] Công cụ chạy được khi mở riêng (live preview), không cần Studio
- [ ] `README.md` nói công cụ làm gì và ghi thay đổi của bản này
