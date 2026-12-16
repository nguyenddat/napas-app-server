# Triển khai NAPAS app server trên EC2

Chạy bốn API NAPAS và worker bàn giao trên **một EC2 app Ubuntu 24.04**. Mức khởi đầu cho demo là **2 vCPU, 4 GiB RAM, ổ gp3 20 GiB**. PostgreSQL dùng EC2 DB đã có tại **`16.179.19.132:30432`**, database và user đều là `napas`. App xác minh hostname `napas-db.example.internal` bằng CA của cụm DB.

## 1. Lấy mật khẩu của DB

Trên **EC2 DB**, dùng phiên EC2 Instance Connect riêng để lấy mật khẩu. Dán giá trị này vào prompt của script ở bước 2.

```bash
sudo k3s kubectl -n napas get secret napas-db-app -o jsonpath='{.data.password}' | base64 -d
printf '\n'
```

## 2. Clone và chạy script trên EC2 app

Chạy bằng user `ubuntu` có sudo. Script cài k3s và Podman khi chưa có, build image từ `uv.lock`, nạp image vào containerd của k3s, chạy Job Alembic rồi mới rollout app. Mật khẩu và khóa dịch vụ được lưu ở thư mục riêng có quyền hạn chế tại `~/.config/napas-app-server` và được dùng lại khi triển khai lại. [Thành phần đi kèm k3s](https://docs.k3s.io/installation/packaged-components) · [Nạp image cục bộ vào k3s](https://docs.k3s.io/add-ons/import-images)

```bash
sudo apt-get update
sudo apt-get install -y git curl openssl
git clone https://github.com/nguyenddat/napas-app-server.git
cd napas-app-server
bash deploy.sh
```

Nếu EC2 DB được cấp IPv4 khác, chạy lại script với `NAPAS_DB_PUBLIC_IP=<IP_MỚI>`. Khi CA DB đổi, lấy lại CA công khai từ EC2 DB đã xác thực và cập nhật `k8s/napas-db-ca.crt` trong bản triển khai. File này chỉ chứa chứng chỉ công khai.

**Gateway** dùng NodePort `30800`. Trên EC2 app, kiểm tra `curl -fsS http://<APP_PRIVATE_IP>:30800/ready`. Khi máy khác cần gọi gateway, dùng `http://<APP_PUBLIC_IP>:30800` và cho phép TCP `30800` từ máy gọi trong security group của EC2 app. Các API nội bộ dùng tên Service trong k3s.

## 3. Xem autoscaling

```bash
sudo k3s kubectl -n napas get hpa
sudo k3s kubectl -n napas top pods
sudo k3s kubectl -n napas get hpa -w
```

Khi metrics-server đã có dữ liệu, HPA điều chỉnh mỗi API từ **1 đến 2 pod** theo mức **70% CPU request**. Switching worker giữ một pod. Trong lúc tăng giảm số pod, app client tiếp tục dùng cùng địa chỉ gateway. Toàn bộ pod chia sẻ CPU và RAM của EC2 app. [Cơ chế Horizontal Pod Autoscaler](https://kubernetes.io/docs/concepts/workloads/autoscaling/horizontal-pod-autoscale/)

## 4. Triển khai bản cập nhật

```bash
git pull --ff-only
bash deploy.sh
```

Script dùng tag image theo commit và đợi Job migration thành công trước khi cập nhật các Deployment. Job chạy theo revision Alembic hiện tại nên một schema đã lên head sẽ được giữ nguyên. Repo này chứa backend trung tâm và schema ứng dụng.
