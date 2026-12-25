# Quản lý dòng tiền

Sổ thu chi cho người buôn Robux: tiền vào, tiền ra, hàng vào, hàng ra, lãi từng đơn. Tách riêng tiền buôn với chi tiêu cá nhân.

**Xem thử trên web:** https://chocolat-e.github.io/diamondlees/

## Mở app

| Muốn gì | Mở file nào |
|---|---|
| Dùng thật | `Mo app.bat` |
| Xem thử với dữ liệu mẫu, không lưu gì | `Xem thu (du lieu mau).bat` |

Máy cần có [Node.js](https://nodejs.org) bản 20 trở lên. Lúc app chạy có một cửa sổ đen thu nhỏ ở thanh taskbar, đóng nó là tắt app.

**Bản web và bản trên máy khác nhau thế nào?** Bản web chỉ ghi tay, sổ nằm trong trình duyệt. Bản trên máy có thêm phần tự kéo giao dịch ngân hàng và Roblox. Chuyển sổ qua lại bằng Cài đặt → Sao lưu.

## Dùng lần đầu

1. **Đối tác**: thêm nguồn hàng và khách, mỗi người một rate. Điền *từ khoá* là chữ hay có trong nội dung chuyển khoản của người đó.
2. **Cài đặt**: điền tài khoản nhận tiền để tạo QR, nhập số dư đầu kỳ.
3. **Cài đặt**: kết nối ngân hàng và Roblox. Chưa có thì cứ ghi tay, các phần khác vẫn chạy.

Đang có sẵn hàng thì tạo một nguồn tên “Tồn đầu” rồi nhập một đơn mua đúng giá vốn, bấm *Đã trả tiền* và *Đã nhận hàng*, và cộng số tiền đó vào số dư đầu kỳ.

## App tự khớp ra sao

Mỗi đơn có một mã riêng, `MH…` là mua hàng, `BH…` là bán hàng. Khi có giao dịch ngân hàng, app xét lần lượt:

1. Nội dung có **mã đơn**: ghi thẳng vào đơn đó.
2. Nội dung có **từ khoá của đối tác**: trả các đơn còn thiếu trước, phần dư thành đơn mới theo rate của người đó. Chuyển tiền cho nguồn thì thành đơn mua, khách chuyển tới thì thành đơn bán.
3. Nội dung có **từ khoá chi tiêu**: xếp vào danh mục tương ứng.
4. Không nhận ra: đưa vào *Việc cần làm* để bạn tự xếp. App không đoán bừa.

Robux chạy vào hoặc ra thì khớp theo tên Roblox của đối tác.

## Lãi được tính thế nào

- **Vốn**: hàng nhập trước bán trước. Muốn lấy vốn từ một lô khác thì chọn trong đơn bán.
- **Lãi** = tiền bán − vốn. **Margin** = lãi ÷ tiền bán.
- **Tiền trước hàng sau, hàng trước tiền sau**: tiền và hàng theo dõi riêng. Đơn chưa đủ cả hai thì lãi ghi là *tạm tính*, đủ rồi mới *đã chốt*.
- **Bán khi chưa có hàng**: tạm lấy giá lô gần nhất, nhập hàng về thì tự đổi thành giá thật.
- **Giao qua gamepass**: tính thêm phần Roblox cắt 30%.
- **Hàng lãi kép**: cứ mỗi kỳ, phần còn lại nhân thêm X%. Có hai kiểu: tiền chưa trả tăng dần, hoặc hàng chưa nhận tăng dần. Lãi cộng vào đầu ngày đến kỳ.

Công thức nằm trong [web/core.js](web/core.js), riêng lãi kép là hàm `compound`.

## Kết nối

**Ngân hàng**: qua [SePay](https://sepay.vn) hoặc [Casso](https://casso.vn), bạn đăng ký rồi dán API Token vào Cài đặt. Để app thấy cả lúc bạn chuyển tiền đi, ngân hàng phải đồng bộ được *tiền ra*. Theo tài liệu SePay, kết nối API hỗ trợ tiền ra với TPBank, VietinBank, ACB, MBBank, Sacombank, và VPBank, BIDV bản doanh nghiệp.

**Roblox**: Roblox chưa có API chính thức để xem quỹ group, nên app đọc bằng cookie đăng nhập. Ai có cookie này là vào được tài khoản, vì vậy nên dùng tài khoản phụ chỉ được quyền xem doanh thu của group. Roblox đổi trang web thì phần này có thể ngừng chạy, lúc đó vẫn ghi tay được.

App chỉ đọc, không có lệnh chuyển tiền hay gửi Robux. Khoá kết nối được Windows mã hoá, chỉ mở được bằng đúng tài khoản Windows trên máy đó.

## Dữ liệu nằm ở đâu

`%LOCALAPPDATA%\QuanLyDongTien`: sổ là `so-lieu.json`, thư mục `sao-luu` giữ mỗi ngày một bản, tối đa 30 bản. Đổi máy thì tải bản sao lưu trong Cài đặt rồi mở lại ở máy mới, và kết nối lại ngân hàng, Roblox.

## Trong thư mục này

- `web/`: giao diện và toàn bộ phần tính toán, cũng là thứ được đưa lên GitHub Pages
- `server/`: bản chạy trên máy (lưu sổ, kéo ngân hàng, kéo Roblox)
- `tests/`: kiểm tra tự động, chạy bằng `npm test`
- `build.sh`: gom bản web để deploy
