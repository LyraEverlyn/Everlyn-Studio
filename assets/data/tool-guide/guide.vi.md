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
| `css/style.css` | Chỉ bố cục; màu lấy từ bộ kiểu Studio |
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
| `template` | không | Phiên bản template đã dùng (`1.0.1`) |
| `name` | có | `{ "en": "…", "vi": "…" }`; một ngôn ngữ là đủ |
| `desc` | không | Một dòng, cùng dạng với `name` |
| `icon` | không | Lớp Font Awesome (`fa-solid fa-flask`) hoặc đường dẫn ảnh; tệp `icon.*` ở gốc được ưu tiên hơn lớp |
| `entry` | không | Trang đầu, mặc định `index.html` |

Tác giả do máy chủ đặt theo tài khoản của bạn. Ai được tải chọn trong form đăng (mặc định **Mọi người**).

## Giới hạn

- Tối đa **300 tệp** và khoảng **5,5 MB** (ảnh tính khoảng 1,3 lần).
- Tên tệp: chữ, số, dấu cách và `. _ - ( )`. Tệp ẩn (`.git`, `.vscode`) và `node_modules` bị bỏ qua.
- Không có máy chủ riêng: trang không gọi được backend của nó. Tệp được đọc từ trong gói.

## Trang khi chạy

- Studio chèn **bộ kiểu** vào đầu `<head>`: màu theme, phông, Font Awesome, và các lớp `.btn`, `.btn-primary`, `.btn-sm`, `.field`, `.field-lab`. Màu đổi theo theme người dùng chọn. Tắt bằng `<meta name="everlyn-kit" content="off">`.
- Dùng biến theme thay cho màu cố định: `--page`, `--surface`, `--panel`, `--row`, `--line`, `--text`, `--muted`, `--faint`, `--lav`, `--sky`, `--rose`, `--gold`.
- Đường dẫn tương đối trong `src`, `href`, `url(...)` của CSS, `@import` và `fetch('data/x.json')` đều đọc tệp trong gói.
- Lỗi chưa bắt sẽ hiện thành thông báo của Studio.
- Phím tắt Studio (Ctrl+S, Ctrl+W…) vẫn dùng được khi đang ở trong công cụ. Ctrl+C, V, X, A, Z, Y để trang tự xử lý.

## Chữ hai ngôn ngữ

- Trong HTML viết `[[English text]]`. Studio thay bằng ngôn ngữ của người dùng.
- Trong JS dùng `tool.t('Hello, {0}!', name)`.
- Chữ tiếng Việt để trong `lang/vi.json`: `{ "English text": "Chữ tiếng Việt" }`.
- Đổi ngôn ngữ thì trang tải lại. Gọi `tool.onLang(fn)` nếu muốn tự vẽ lại.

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
  // trình nghe click cho data-act, tool.onLang → render(), render() lần đầu
})(window.Studio, window.tool);
// ================= END OF DO NOT CHANGE =================
```

- Để mọi thứ trong hàm: không tạo biến toàn cục.
- Gán `render` một lần; nó vẽ từ `state`, đổi ngôn ngữ hay theme đều dễ.
- Thêm nút `data-act="ten"` trong `index.html` và hàm `actions.ten`: không cần tự thêm trình nghe.
- Việc ghi đĩa, gọi mạng bọc trong `try { … } catch (e) { Studio.ui.toast(…, 'err') }`.

## Phiên bản template

Template có phiên bản riêng, ghi trong `tool.json` ở trường `template`. Khi hướng dẫn hoặc template đổi điều quan trọng, phiên bản tăng lên và thay đổi được ghi ở bảng dưới, để bạn biết cần sửa gì ở công cụ cũ.

| Template | Thay đổi |
|---|---|
| **1.0.1** | `js/app.js` đánh dấu khối **DO NOT CHANGE** và chỗ **YOUR CODE IS HERE**; `render`, `actions` có sẵn ở khối đầu |
| **1.0.0** | Template đầu tiên: `tool.json`, `index.html`, `css/`, `js/app.js`, `lang/vi.json`, `icon.svg`, README |

## Trước khi đăng

- [ ] `id` đã chốt và `version` cao hơn bản trên chợ
- [ ] Mọi chữ trong HTML là `[[…]]`, mọi chữ trong JS qua `tool.t`, và `lang/vi.json` có đủ
- [ ] Công cụ nhìn ổn ở theme tối và theme sáng
- [ ] `README.md` nói công cụ làm gì và ghi thay đổi của bản này
