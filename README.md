# Everlyn Studio

IDE web chỉ dành cho Lua của Mini World. HTML/CSS/JS tĩnh, không có bước build (`.nojekyll`).
Bố cục lấy cảm hứng từ màn hình "Get started" của Visual Studio, giao diện theo phong cách Lyra Night.
Một ngôn ngữ giao diện (tiếng Anh), không có hệ thống đa ngôn ngữ.

Chạy thử: mở bằng một web server tĩnh bất kỳ (vd `python -m http.server`), hoặc bật GitHub Pages cho nhánh `main`.
Mở thư mục để sửa thẳng trên máy cần Chrome hoặc Edge (File System Access API); trình duyệt khác sẽ nhập một bản sao vào trình duyệt.

```
index.html                          Màn hình Get started + khung editor (Monaco 0.52 từ cdnjs)
assets/css/themes/studio-night.css  Theme gốc: MỌI biến màu, kể cả màu Monaco (--ed-*)
assets/css/components/_*.css        Thành phần dùng chung: nút, ô nhập, dialog, menu, toast
assets/css/module-components/start/ Màn hình Get started (header, thẻ dự án gần đây, cột hành động)
assets/css/module-components/shell/ Khung editor (menubar, activity, explorer, tabs, statusbar)
assets/css/index.css                Bố cục trang, chuyển màn hình, responsive
assets/js/_store.js                 IndexedDB: danh sách gần đây, dự án lưu trong trình duyệt, handle thư mục/tệp
assets/js/_workspace.js             Hệ thống tệp ảo: "browser" (IndexedDB) hoặc "disk" (File System Access API)
assets/js/_ui.js                    Toast, dialog, menu nổi
assets/js/_recent.js                Thẻ dự án gần đây: nhóm theo ngày, lọc, tìm, ghim, xóa
assets/js/_actions.js               Tạo/mở dự án, thư mục, tệp; xuất/nhập .mwproj
assets/js/_shell.js                 Explorer, tab, Monaco, tìm trong dự án, menu, phím tắt
assets/js/index.js                  Khởi động (nạp cuối)
```

Tệp dự án `.mwproj` là JSON: `{ "format": "everlyn-studio-project", "version": 1, "name", "files": { "path": "nội dung" }, "dirs": [] }`.

## Cấu trúc CSS

Thứ tự nạp trong HTML: theme → components → module-components → bố cục trang. Chỉ file trong `themes/` được chứa mã màu. Muốn thêm theme mới: tạo `themes/<ten-theme>.css`, nạp sau theme gốc và chỉ ghi đè các biến màu.

## Quy ước đặt tên

File CSS/JS cùng tên với file HTML mà nó thuộc về (`index.html` → `index.css`, `index.js`). File con hoặc thành phần dùng kèm có dấu `_` ở đầu (`_shell.js`).

## Quy ước comment

Đầu mỗi file có khối `<summary>`. Hàm có `/** <summary>...</summary> */`. Chia khối bằng region có nhãn `[Module]`:

- JS: `//#region [Tabs]` … `//#endregion`
- CSS: `/* #region [Card] */` … `/* #endregion */`
- HTML: `<!-- #region [Start] -->` … `<!-- #endregion -->`

## Lộ trình

- [x] Màn hình Get started, khung editor cơ bản (explorer, tab, Monaco, lưu)
- [ ] Chia màn hình editor
- [ ] Gợi ý API Mini World (từ `mini-world-api.json`)
- [ ] Go to definition, find references
- [ ] Cảnh báo hàm/biến không dùng
- [ ] Theo dõi kiểu

## Bản quyền

Code (CSS, JS) theo MIT. Tên, hình ảnh © Lyra Everlyn. Xem `LICENSE`.
