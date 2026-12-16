# OpenBao trên EC2 app

Một node OpenBao chạy trên `ec2-napas-app-server`, giới hạn 384 MiB RAM và 0,5 CPU. Kho Raft, audit, TLS và recovery nằm tại `/srv/napas-openbao`, ngoài Git. Participants dùng HTTPS có kiểm tra CA và quyền encrypt/decrypt riêng trên Transit key `napas-member-escrow`.

## Khởi tạo

```bash
bash ops/openbao/start.sh
bash ops/openbao/helper.sh init
bash ops/openbao/helper.sh verify
sudo python3 ops/openbao/connect.py
sudo cp ops/openbao/napas-openbao-refresh.{service,timer} /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now napas-openbao-refresh.timer
```

Chỉ chạy `init` cho kho mới. Sau khi OpenBao restart, chạy `bash ops/openbao/helper.sh unseal`, sau đó `verify`. Recovery shares được lưu cùng máy cho demo. Cần giữ bản sao an toàn của `/srv/napas-openbao/private/operator` và snapshot Raft khi sao lưu.

App token sống 8 giờ và timer cấp lại mỗi 4 giờ. Operator token sống 24 giờ kể từ khi init, hết hạn cần quy trình recovery theo helper gốc. Đây là cấu hình cho buổi demo ngắn hạn.

## Mở giao diện quản lý

UI có thể truy cập trực tiếp bằng `https://3.104.106.62:8200/ui/` khi security group cho phép TCP 8200 từ IP máy trình diễn. Chứng chỉ do CA demo ký, cần tin cậy CA trên máy trình diễn để trình duyệt xác minh. Participants tiếp tục dùng HTTPS và CA đã cấu hình.

Trên máy trình diễn, tạo SSH tunnel tới listener loopback của OpenBao.

```bash
ssh -N -L 18200:127.0.0.1:8202 ubuntu@3.104.106.62
```

Mở `http://127.0.0.1:18200/ui/`. Dùng token operator trong `/srv/napas-openbao/private/operator/operator`, qua phiên quản trị riêng. Token này xem metadata, xoay khóa và cấp app token theo policy giới hạn. Không dùng root token để demo. App token và unseal shares cần được giữ riêng.

Transit mã hóa PEM của thành viên trước lưu DB. Sau khi bàn giao, ngân hàng dùng PEM đã nhận để ký request. Thao tác rotate tại Transit thay phiên bản khóa mã hóa escrow. Khóa Ed25519 của ngân hàng có vòng đời riêng tại participants.
