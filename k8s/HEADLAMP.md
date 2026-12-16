# Quan sát k3s trên EC2 app

Headlamp chạy một pod trong `kube-system`, cổng HTTPS public `30466`, giới hạn security group cho IP máy trình diễn. Chứng chỉ dùng CA demo của OpenBao, có SAN cho `3.104.106.62`. TLS Secret `headlamp-tls` được tạo ngoài Git.

```bash
sudo k3s kubectl apply -f k8s/headlamp.yaml
sudo k3s kubectl -n kube-system rollout status deployment/headlamp
sudo k3s kubectl -n kube-system create token napas-observer --duration=24h
```

Mở `https://3.104.106.62:30466/`, đăng nhập bằng token `napas-observer`. Chọn namespace `napas`, xem Deployments, Pods, Horizontal Pod Autoscalers và Events. HPA hiển thị target CPU 70%, số pod hiện tại/mong muốn và event `SuccessfulRescale`.

Role observer chỉ đọc workload, log, event và metrics. Không được đọc Secret, sửa deployment hoặc thực thi trong pod. Headlamp chạy bằng ServiceAccount riêng không có role quản trị. HPA EC2 hiện giới hạn mỗi service 1–2 pod, scale theo CPU. Kubernetes chờ ổn định tải trước khi giảm pod, nên UI có thể vẫn hiện hai pod một thời gian sau khi dừng tải.
