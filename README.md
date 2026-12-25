# claude-release-watch

Trang web: https://tuongphanbase.github.io/claude-release-watch/

Trang theo dõi bản phát hành của Claude: Claude Code, Anthropic SDK (Python, TypeScript), Claude Agent SDK (Python, TypeScript), MCP SDK (Python, TypeScript) và tin tức Anthropic. Có thêm mục dò thông báo reset giới hạn dùng trên trang trạng thái.

## Gồm những gì

| File | Việc |
|---|---|
| `index.html` | Trang web, đọc `data.json` và hiển thị theo kiểu GitHub, có chế độ sáng và tối |
| `data.json` | Toàn bộ dữ liệu |
| `scripts/update.mjs` | Script cập nhật, chỉ cần Node 20 trở lên, không cần cài gói nào |
| `.github/workflows/update.yml` | Chạy script mỗi ngày lúc 8:44 sáng giờ Việt Nam, lưu `data.json`, rồi đưa trang lên GitHub Pages |

## Cách đưa lên GitHub

1. Tạo repo mới, ví dụ `claude-release-watch`, rồi đẩy toàn bộ thư mục này lên nhánh `main`.
2. Vào **Settings > Pages**, ở mục **Source** chọn **GitHub Actions**.
3. Vào **Actions**, chọn workflow "Cập nhật bản phát hành Claude", bấm **Run workflow** để chạy lần đầu.
4. Trang sẽ ở `https://<tên-tài-khoản>.github.io/claude-release-watch/`.

GitHub Pages miễn phí với repo công khai. Repo riêng tư cần gói GitHub trả phí mới bật được Pages.

## Script đọc những gì

Mỗi lần chạy khoảng 10 lượt gọi, mỗi lượt cách nhau nửa giây, chờ tối đa 15 giây, không thử lại:

- `registry.npmjs.org` và `pypi.org`: số phiên bản và ngày phát hành
- `raw.githubusercontent.com`: changelog, chỉ đọc khi có bản mới
- `status.claude.com/api/v2/incidents.json`: dò chữ "reset" hoặc "usage limit" trong 30 ngày gần nhất

Script không đọc trang HTML nào. Tin tức Anthropic, release notes của API, đặc tả MCP và bài trên X được sửa tay trong `data.json` (các nguồn có `"manual": true`, cùng `highlights` và `action_items`).

## Chạy thử trên máy

```
node scripts/update.mjs
npx serve .
```

Mở trang trực tiếp bằng `file://` sẽ không tải được `data.json`, nên cần một máy chủ tĩnh như trên.

## Muốn tắt tự cập nhật

Xoá thư mục `.github`, hoặc vào **Actions** và chọn **Disable workflow**. Trang vẫn hiển thị dữ liệu lần cuối.
