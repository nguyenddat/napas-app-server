"use client";

import { useEffect, useState } from "react";
import { Activity, CircleCheck, CircleX, Clock3, RefreshCw, Timer } from "lucide-react";
import { Badge } from "@/components/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDuration } from "@/lib/format-duration";

type Counts = { total: number; accepted: number; rejected: number; pending: number };
type Bucket = Counts & { start: string };
type Attention = {
  id: string;
  message_id: string;
  direction: "out" | "in";
  amount: number;
  processing_state: "PROCESSING" | "REJECTED" | "UNKNOWN";
  reason: string | null;
  created_at: string;
};
type Report = { as_of: string; totals: Counts; average_processing_ms: number | null; buckets: Bucket[]; attention: Attention[] };
type Filters = { period: string; direction: string };

const zone = "Asia/Ho_Chi_Minh";
const count = new Intl.NumberFormat("vi-VN");
const percent = new Intl.NumberFormat("vi-VN", { style: "percent", maximumFractionDigits: 1 });
const currency = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" });
const dateTime = new Intl.DateTimeFormat("vi-VN", { timeZone: zone, dateStyle: "short", timeStyle: "short" });
const hour = new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const day = new Intl.DateTimeFormat("en-GB", { timeZone: zone, day: "2-digit", month: "2-digit" });
const series = [
  { key: "accepted", label: "Thành công", color: "bg-success" },
  { key: "rejected", label: "Bị từ chối", color: "bg-danger" },
  { key: "pending", label: "Chưa có kết quả", color: "bg-warning" },
] as const;
const stateLabels: Record<Attention["processing_state"], string> = {
  PROCESSING: "Đang xử lý",
  REJECTED: "Bị từ chối",
  UNKNOWN: "Chưa rõ kết quả",
};

function ActivityChart({ buckets, hourly }: { buckets: Bucket[]; hourly: boolean }) {
  const [active, setActive] = useState<string | null>(null);
  const selected = buckets.find(({ start }) => start === active) ?? buckets.findLast(({ total }) => total > 0);
  const top = Math.max(4, Math.ceil(Math.max(...buckets.map(({ total }) => total)) / 4) * 4);
  const label = (start: string) => (hourly ? hour : day).format(new Date(start));
  const tickCount = Math.min(5, buckets.length);
  const tickIndices = Array.from({ length: tickCount }, (_, index) => Math.round(index * (buckets.length - 1) / Math.max(1, tickCount - 1)));

  return (
    <>
      <div className="member-chart-meta">
        <ul className="flex flex-wrap gap-x-3 gap-y-1">
          {series.map(({ key, label, color }) => (
            <li key={key} className="flex items-center gap-1.5">
              <span className={`size-2 rounded-full ${color}`} />{label}
            </li>
          ))}
        </ul>
        {selected && (
          <output className="member-chart-readout tabular-nums">
            <span className="font-semibold text-foreground">{label(selected.start)}</span>
            <span>{count.format(selected.total)} lệnh</span>
            {series.map(({ key, label, color }) => (
              <span key={key} className="inline-flex items-center gap-1">
                <span className={`size-1.5 rounded-full ${color}`} aria-hidden="true" />
                <span className="sr-only">{label} </span>{count.format(selected[key])}
              </span>
            ))}
          </output>
        )}
      </div>
      <div className="mt-3 grid grid-cols-[2.5rem_minmax(0,1fr)] items-start">
        <div aria-hidden="true" className="member-activity-axis">
          {[top, top * 0.75, top * 0.5, top * 0.25, 0].map((tick) => <span key={tick}>{count.format(tick)}</span>)}
        </div>
        <div className="min-w-0">
          <div className="member-activity-plot" style={{ gridTemplateColumns: `repeat(${buckets.length}, minmax(0, 1fr))` }}>
            {buckets.map((bucket, index) => (
              <button
                key={bucket.start}
                type="button"
                aria-pressed={bucket.start === selected?.start}
                aria-label={`${label(bucket.start)}, ${bucket.total} lệnh. ${series.map(({ key, label }) => `${label}: ${bucket[key]}`).join(", ")}`}
                className="member-activity-bar"
                onFocus={() => setActive(bucket.start)}
                onPointerEnter={() => setActive(bucket.start)}
                onClick={() => setActive(bucket.start)}
              >
                <span className="member-activity-stack" aria-hidden="true">
                  {series.map(({ key, color }) => (
                    <span key={key} className={color} style={{ height: `${bucket[key] / top * 100}%` }} />
                  ))}
                </span>
                {tickIndices.includes(index) && <span className="member-activity-tick" aria-hidden="true">{label(bucket.start)}</span>}
              </button>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

export function MemberPaymentActivity({ onOpenPayment }: { onOpenPayment: (id: string) => void }) {
  const [filters, setFilters] = useState<Filters>({ period: "today", direction: "all" });
  const [result, setResult] = useState<{ filters: Filters; report?: Report; error?: string }>();

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/member/payment-activity?${new URLSearchParams(filters)}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (response.status === 401) throw new Error("Phiên đã hết hạn. Vui lòng đăng nhập lại.");
        if (!response.ok) throw new Error("Chưa tải được dữ liệu giao dịch. Vui lòng thử lại.");
        const report: Report = await response.json();
        if (!controller.signal.aborted) setResult({ filters, report });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted)
          setResult({ filters, error: error instanceof TypeError ? "Không kết nối được dịch vụ giao dịch." : (error as Error).message });
      });
    return () => controller.abort();
  }, [filters]);

  const current = result?.filters === filters ? result : undefined;
  const report = current?.report;
  const hourly = filters.period === "today";
  const decided = report ? report.totals.accepted + report.totals.rejected : 0;
  const metrics = [
    { key: "total", label: "Tổng lệnh", icon: Activity, color: "bg-primary/10 text-primary" },
    { key: "accepted", label: "Thành công", icon: CircleCheck, color: "bg-success/10 text-success" },
    { key: "rejected", label: "Bị từ chối", icon: CircleX, color: "bg-danger/10 text-danger" },
    { key: "pending", label: "Chưa có kết quả", icon: Clock3, color: "bg-warning/10 text-warning" },
  ] as const;

  return (
    <section aria-labelledby="member-activity-title" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 id="member-activity-title" className="member-activity-heading">Hoạt động giao dịch</h1>
          <p className="mt-1 text-sm text-muted-foreground">Lệnh đã vào hệ thống chuyển mạch · Giờ Việt Nam</p>
        </div>
        <div className="member-activity-filters flex flex-wrap items-center gap-1">
          <NativeSelect aria-label="Khoảng thời gian" value={filters.period} onChange={(event) => setFilters({ ...filters, period: event.target.value })}>
            <NativeSelectOption value="today">Hôm nay</NativeSelectOption>
            <NativeSelectOption value="7d">7 ngày</NativeSelectOption>
            <NativeSelectOption value="30d">30 ngày</NativeSelectOption>
          </NativeSelect>
          <NativeSelect aria-label="Hướng giao dịch" value={filters.direction} onChange={(event) => setFilters({ ...filters, direction: event.target.value })}>
            <NativeSelectOption value="all">Hai chiều</NativeSelectOption>
            <NativeSelectOption value="out">Tiền đi</NativeSelectOption>
            <NativeSelectOption value="in">Tiền đến</NativeSelectOption>
          </NativeSelect>
          <Button size="icon" variant="outline" aria-label="Làm mới số liệu" disabled={!current} onClick={() => setFilters({ ...filters })}>
            <RefreshCw />
          </Button>
        </div>
      </div>

      {!current && <p className="text-sm text-muted-foreground" role="status">Đang tải số liệu giao dịch…</p>}
      {current?.error && <Alert variant="destructive"><AlertDescription>{current.error}</AlertDescription></Alert>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {metrics.map(({ key, label, icon: Icon, color }) => (
          <Card key={key} className="member-stat min-w-0 gap-2" data-metric={key}>
            <CardHeader className="flex items-center justify-between gap-2">
              <CardTitle className="text-sm font-semibold text-muted-foreground"><h2>{label}</h2></CardTitle>
              <span className={`member-stat-icon grid size-8 shrink-0 place-items-center rounded-lg ${color}`}>
                <Icon aria-hidden="true" className="size-4" />
              </span>
            </CardHeader>
            <CardContent className="flex flex-col gap-1">
              <p className="member-stat-value">{report ? count.format(report.totals[key]) : "—"}</p>
              {key === "accepted" && report && decided > 0 && (
                <p className="text-xs text-muted-foreground"><strong className="font-semibold text-success">{percent.format(report.totals.accepted / decided)}</strong> trên các lệnh đã có kết quả</p>
              )}
            </CardContent>
          </Card>
        ))}
        <Card className="member-stat col-span-2 min-w-0 gap-2 lg:col-span-1" data-metric="processing-time">
          <CardHeader className="flex items-center justify-between gap-2">
            <CardTitle className="text-sm font-semibold text-muted-foreground"><h2>Thời gian xử lý TB</h2></CardTitle>
            <span className="member-stat-icon grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
              <Timer aria-hidden="true" className="size-4" />
            </span>
          </CardHeader>
          <CardContent className="flex flex-col gap-1">
            <p className="member-stat-value">{report?.average_processing_ms != null ? formatDuration(report.average_processing_ms) : "—"}</p>
            <p className="text-xs text-muted-foreground">Từ lúc tạo đến lúc chấp nhận</p>
          </CardContent>
        </Card>
      </div>

      {report && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          <Card size="sm" className="member-data-card min-w-0">
            <CardHeader>
              <CardTitle><h2>Số lệnh theo {hourly ? "giờ" : "ngày"}</h2></CardTitle>
              <CardDescription>Cập nhật lúc {dateTime.format(new Date(report.as_of))}</CardDescription>
            </CardHeader>
            <CardContent>
              {report.totals.total ? <ActivityChart buckets={report.buckets} hourly={hourly} />
                : <p className="py-10 text-center text-sm text-muted-foreground">Chưa có lệnh trong khoảng thời gian này.</p>}
            </CardContent>
          </Card>

          <Card size="sm" className="member-data-card min-w-0">
            <CardHeader>
              <CardTitle><h2 id="member-attention-title">Lệnh cần chú ý</h2></CardTitle>
              <CardDescription>Tối đa 20 lệnh bị từ chối hoặc chưa có kết quả.</CardDescription>
            </CardHeader>
            <CardContent>
              {report.attention.length ? (
                <div
                  role="region"
                  aria-labelledby="member-attention-title"
                  tabIndex={0}
                  className="max-h-56 overflow-auto rounded-md focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring [&>[data-slot=table-container]]:overflow-visible"
                >
                  <Table aria-labelledby="member-attention-title">
                    <TableHeader className="member-attention-header sticky top-0 z-10">
                      <TableRow>
                        <TableHead className="h-8">Mã lệnh</TableHead>
                        <TableHead className="h-8 text-right">Số tiền</TableHead>
                        <TableHead className="h-8">Trạng thái</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {report.attention.map((payment) => (
                        <TableRow key={payment.id}>
                          <TableCell className="whitespace-normal">
                            <button type="button" className="member-report-link block break-all font-mono" onClick={() => onOpenPayment(payment.id)}>
                              {payment.message_id}
                            </button>
                            <span className="text-xs text-muted-foreground">
                              {dateTime.format(new Date(payment.created_at))} · {payment.direction === "out" ? "Tiền đi" : "Tiền đến"}
                            </span>
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{currency.format(payment.amount)}</TableCell>
                          <TableCell className="whitespace-normal">
                            <Badge tone={payment.processing_state === "REJECTED" ? "danger" : "warning"} dot>{stateLabels[payment.processing_state]}</Badge>
                            {payment.reason && <p className="mt-1 text-xs text-muted-foreground">{payment.reason}</p>}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : <p className="py-6 text-center text-sm text-muted-foreground">Không có lệnh cần chú ý.</p>}
            </CardContent>
          </Card>
        </div>
      )}
    </section>
  );
}
