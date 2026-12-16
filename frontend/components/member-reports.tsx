"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowDown, ArrowLeft, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Search } from "lucide-react";

import { Badge, type BadgeTone } from "@/components/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDuration } from "@/lib/format-duration";

const pageSize = 20;
const money = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" });
const date = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeZone: "Asia/Ho_Chi_Minh" });
const time = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short",
  timeStyle: "short",
  hourCycle: "h23",
  timeZone: "Asia/Ho_Chi_Minh",
});
const states = {
  ACCEPTED: { text: "Đã chấp nhận", tone: "success" },
  REJECTED: { text: "Bị từ chối", tone: "danger" },
  PROCESSING: { text: "Đang xử lý", tone: "primary" },
  UNKNOWN: { text: "Chưa rõ kết quả", tone: "warning" },
} satisfies Record<string, { text: string; tone: BadgeTone }>;
const historyColumns = [
  ["message_id", "Mã lệnh"],
  ["created_at", "Thời điểm tạo"],
  ["processing_time", "Thời gian xử lý"],
  ["direction", "Chiều"],
  ["counterparty", "Đối tác"],
  ["amount", "Số tiền"],
  ["state", "Trạng thái"],
  ["reason", "Lý do"],
] as const;
type HistoryColumn = (typeof historyColumns)[number][0];

type Page<T> = { items: T[]; has_more: boolean };
type Payment = {
  id: string;
  message_id: string;
  direction: "in" | "out";
  counterparty: string;
  amount: number;
  processing_state: keyof typeof states;
  reason: string | null;
  created_at: string;
  accepted_at: string | null;
};
type Batch = {
  id: string;
  business_date: string;
  cutoff_at: string;
  cycle_number: number;
  state: "CLEARED" | "SETTLED_LOCAL";
  obligation: { payable: number; receivable: number; net: number; sent_count: number; received_count: number };
  settlement_reference: string | null;
};
type ClearingPayment = {
  payment_id: string;
  message_id: string | null;
  direction: "SENT" | "RECEIVED";
  counterparty: string;
  amount: number;
  accepted_at: string;
};
type BatchDetail = Batch & { transactions: ClearingPayment[]; has_more: boolean };

function useReport<T>(path: string) {
  const [attempt, retry] = useState(0);
  const [result, setResult] = useState<{ path: string; attempt: number; data?: T; error?: string }>();
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(`/api/member/${path}`, { cache: "no-store", signal: controller.signal });
        if (!response.ok) {
          const body = await response.json().catch(() => null);
          throw new Error(body?.detail?.message ?? "Chưa tải được dữ liệu.");
        }
        const data: T = await response.json();
        if (!controller.signal.aborted) setResult({ path, attempt, data });
      } catch (error) {
        if (!controller.signal.aborted) setResult({ path, attempt, error: (error as Error).message });
      }
    }
    void load();
    return () => controller.abort();
  }, [path, attempt]);
  return { ...((result?.path === path && result.attempt === attempt) ? result : undefined), retry: () => retry(attempt + 1) };
}

function ReportFeedback({ error, retry, empty }: { error?: string; retry: () => void; empty?: string }) {
  return (
    <div className="grid justify-items-center gap-3 px-4 py-8 text-center text-sm text-muted-foreground">
      {error ? <p role="alert">{error}</p> : <p role="status">{empty ?? "Đang tải dữ liệu…"}</p>}
      {error && <Button type="button" size="sm" variant="outline" onClick={retry}>Thử lại</Button>}
    </div>
  );
}

function Pagination({ offset, total, hasMore, onOffset }: { offset: number; total: number; hasMore: boolean; onOffset: (offset: number) => void }) {
  if (!offset && !hasMore) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2 text-xs text-muted-foreground">
      <span>{total ? `${offset + 1}–${offset + total}` : "Hết dữ liệu"}</span>
      <div className="flex gap-2">
        <Button size="sm" variant="outline" disabled={!offset} onClick={() => onOffset(Math.max(0, offset - pageSize))}><ChevronLeft /> Trước</Button>
        <Button size="sm" variant="outline" disabled={!hasMore} onClick={() => onOffset(offset + pageSize)}>Sau <ChevronRight /></Button>
      </div>
    </div>
  );
}

function PaymentState({ state }: { state: Payment["processing_state"] }) {
  return <Badge tone={states[state].tone} dot>{states[state].text}</Badge>;
}

function processingTime(payment: Payment) {
  if (payment.processing_state !== "ACCEPTED" || !payment.accepted_at) return null;
  const elapsed = Date.parse(payment.accepted_at) - Date.parse(payment.created_at);
  return elapsed >= 0 ? formatDuration(elapsed) : null;
}

function PaymentDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const { data, error, retry } = useReport<Payment>(`payment-detail?${new URLSearchParams({ id })}`);
  const duration = data ? processingTime(data) : null;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [id]);
  return (
    <Card className="member-data-card gap-4">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 ref={heading} tabIndex={-1} className="text-lg font-semibold">Chi tiết lệnh</h2>
          <Button size="sm" variant="outline" onClick={onBack}><ArrowLeft /> Về danh sách</Button>
        </div>
      </CardHeader>
      {data ? (
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="break-all font-mono text-sm font-semibold">{data.message_id}</span>
            <PaymentState state={data.processing_state} />
          </div>
          <dl className="grid grid-cols-1 gap-4 border-t pt-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
            <div><dt>Số tiền</dt><dd className="font-semibold tabular-nums">{money.format(data.amount)}</dd></div>
            <div><dt>Chiều</dt><dd>{data.direction === "out" ? "Gửi" : "Nhận"}</dd></div>
            <div><dt>Ngân hàng đối tác</dt><dd>{data.counterparty}</dd></div>
            <div><dt>Thời điểm tạo</dt><dd>{time.format(new Date(data.created_at))}</dd></div>
            {data.accepted_at && <div><dt>Thời điểm chấp nhận</dt><dd>{time.format(new Date(data.accepted_at))}</dd></div>}
            {duration && <div><dt>Thời gian xử lý</dt><dd>{duration}</dd></div>}
            <div><dt>Mã tham chiếu hệ thống</dt><dd className="break-all font-mono text-xs">{data.id}</dd></div>
          </dl>
          {data.reason && <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm">{data.reason}</p>}
        </CardContent>
      ) : <ReportFeedback error={error} retry={retry} />}
    </Card>
  );
}

export function MemberPaymentHistory({ paymentId, onOpen, onBack }: {
  paymentId: string | null; onOpen: (id: string) => void; onBack: () => void;
}) {
  const [filters, setFilters] = useState({ message_id: "", direction: "all", state: "", offset: 0 });
  const [sort, setSort] = useState<{ sort_by: HistoryColumn; sort_order: "asc" | "desc" }>({ sort_by: "created_at", sort_order: "desc" });
  const query = new URLSearchParams({ message_id: filters.message_id, direction: filters.direction, offset: String(filters.offset), ...sort });
  if (filters.state) query.set("state", filters.state);
  const report = useReport<Page<Payment>>(`payment-history?${query}`);
  const { data, error, retry } = report;

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message_id = String(new FormData(event.currentTarget).get("message_id")).trim();
    setFilters({ ...filters, message_id, offset: 0 });
  }

  function sortBy(column: HistoryColumn) {
    setSort({ sort_by: column, sort_order: sort.sort_by === column && sort.sort_order === "asc" ? "desc" : "asc" });
    setFilters({ ...filters, offset: 0 });
  }

  return (
    <section aria-labelledby="member-history-title" className="member-report space-y-4">
      <h1 id="member-history-title" className="member-activity-heading">Lịch sử giao dịch</h1>
      {paymentId ? <PaymentDetail id={paymentId} onBack={onBack} /> : (
        <Card className="member-data-card min-w-0 gap-0 py-0">
          <div className="flex flex-wrap gap-2 border-b p-3">
            <form onSubmit={search} className="flex min-w-0 flex-1 items-center gap-2 sm:flex-initial">
              <Input name="message_id" aria-label="Mã lệnh" placeholder="Tìm theo mã lệnh" maxLength={35} defaultValue={filters.message_id} className="sm:w-55" />
              <Button type="submit" variant="outline" aria-label="Tìm theo mã lệnh"><Search /></Button>
            </form>
            <NativeSelect aria-label="Chiều lệnh" value={filters.direction} onChange={(event) => setFilters({ ...filters, direction: event.target.value, offset: 0 })}>
              <NativeSelectOption value="all">Gửi và nhận</NativeSelectOption>
              <NativeSelectOption value="out">Gửi</NativeSelectOption>
              <NativeSelectOption value="in">Nhận</NativeSelectOption>
            </NativeSelect>
            <NativeSelect aria-label="Trạng thái lệnh" value={filters.state} onChange={(event) => setFilters({ ...filters, state: event.target.value, offset: 0 })}>
              <NativeSelectOption value="">Mọi trạng thái</NativeSelectOption>
              {Object.entries(states).map(([value, state]) => <NativeSelectOption key={value} value={value}>{state.text}</NativeSelectOption>)}
            </NativeSelect>
          </div>
          <Table aria-label="Lệnh gửi và nhận" aria-busy={!data && !error}>
            <TableHeader><TableRow>
              {historyColumns.map(([column, label]) => {
                const active = sort.sort_by === column;
                const Icon = !active ? ArrowUpDown : sort.sort_order === "asc" ? ArrowUp : ArrowDown;
                return (
                  <TableHead
                    key={column}
                    className={column === "message_id" ? "w-0" : column === "amount" ? "text-right" : undefined}
                    aria-sort={active ? sort.sort_order === "asc" ? "ascending" : "descending" : undefined}
                  >
                    <button
                      type="button"
                      className={`inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-sm whitespace-nowrap hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${active ? "font-semibold text-primary" : ""}`}
                      onClick={() => sortBy(column)}
                    >
                      {label} <Icon className={`size-3.5 shrink-0 ${active ? "" : "text-muted-foreground"}`} aria-hidden="true" />
                    </button>
                  </TableHead>
                );
              })}
            </TableRow></TableHeader>
            <TableBody>
              {data?.items.length ? data.items.map((payment) => (
                <TableRow key={payment.id}>
                  <TableCell>
                    <button
                      type="button"
                      className="member-report-link block w-32 truncate font-mono"
                      title={payment.message_id}
                      onClick={() => onOpen(payment.id)}
                    >
                      {payment.message_id}
                    </button>
                  </TableCell>
                  <TableCell>{time.format(new Date(payment.created_at))}</TableCell>
                  <TableCell>{processingTime(payment) ?? <span className="text-muted-foreground" aria-label="Chưa có số liệu">—</span>}</TableCell>
                  <TableCell>{payment.direction === "out" ? "Gửi" : "Nhận"}</TableCell>
                  <TableCell>{payment.counterparty}</TableCell>
                  <TableCell className="text-right">{money.format(payment.amount)}</TableCell>
                  <TableCell><PaymentState state={payment.processing_state} /></TableCell>
                  <TableCell className="min-w-36 max-w-60 whitespace-normal text-muted-foreground">{payment.reason ?? "—"}</TableCell>
                </TableRow>
              )) : (
                <TableRow>
                  <TableCell colSpan={historyColumns.length}>
                    <ReportFeedback error={error} retry={retry} empty={data && "Không tìm thấy lệnh phù hợp."} />
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
          {data && <Pagination offset={filters.offset} total={data.items.length} hasMore={data.has_more} onOffset={(offset) => setFilters({ ...filters, offset })} />}
        </Card>
      )}
    </section>
  );
}

function SettlementState({ state }: { state: Batch["state"] }) {
  return <Badge tone={state === "SETTLED_LOCAL" ? "success" : "warning"} dot>{state === "SETTLED_LOCAL" ? "Đã quyết toán" : "Chờ quyết toán"}</Badge>;
}

function netAmount(net: number) {
  return `${net > 0 ? "+" : ""}${money.format(net)}`;
}

function ClearingDetail({ id, onBack, onOpenPayment }: { id: string; onBack: () => void; onOpenPayment: (id: string) => void }) {
  const [offset, setOffset] = useState(0);
  const { data, error, retry } = useReport<BatchDetail>(`clearing-report?${new URLSearchParams({ batch_id: id, offset: String(offset) })}`);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  return (
    <Card className="member-data-card min-w-0 gap-0 py-0">
      <div className="border-b p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 ref={heading} tabIndex={-1} className="text-lg font-semibold">
            {data ? `Kỳ ${data.cycle_number} · ${date.format(new Date(data.business_date))}` : "Chi tiết kỳ bù trừ"}
          </h2>
          <Button size="sm" variant="outline" onClick={onBack}><ArrowLeft /> Về danh sách kỳ</Button>
        </div>
        {data && <>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
            <SettlementState state={data.state} />
            <span>Chốt kỳ lúc {time.format(new Date(data.cutoff_at))}</span>
            {data.settlement_reference && <span>Tham chiếu quyết toán <span className="break-all font-mono">{data.settlement_reference}</span></span>}
          </div>
          <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
            <div><dt>Phải trả · {data.obligation.sent_count} lệnh gửi</dt><dd>{money.format(data.obligation.payable)}</dd></div>
            <div><dt>Phải thu · {data.obligation.received_count} lệnh nhận</dt><dd>{money.format(data.obligation.receivable)}</dd></div>
            <div><dt>{data.obligation.net < 0 ? "Phải trả ròng" : data.obligation.net > 0 ? "Được nhận ròng" : "Vị thế cân bằng"}</dt><dd className="font-semibold">{netAmount(data.obligation.net)}</dd></div>
          </dl>
        </>}
      </div>
      {data?.transactions.length ? (
        <Table aria-label="Lệnh thuộc kỳ bù trừ">
          <TableHeader><TableRow>
            <TableHead>Tham chiếu lệnh</TableHead><TableHead>Chấp nhận lúc</TableHead><TableHead>Chiều</TableHead>
            <TableHead>Đối tác</TableHead><TableHead className="text-right">Số tiền</TableHead>
          </TableRow></TableHeader>
          <TableBody>{data.transactions.map((item) => (
            <TableRow key={item.payment_id}>
              <TableCell><button type="button" className="member-report-link font-mono" onClick={() => onOpenPayment(item.payment_id)}>{item.message_id ?? item.payment_id}</button></TableCell>
              <TableCell>{time.format(new Date(item.accepted_at))}</TableCell>
              <TableCell>{item.direction === "SENT" ? "Gửi" : "Nhận"}</TableCell>
              <TableCell>{item.counterparty}</TableCell>
              <TableCell className="text-right">{money.format(item.amount)}</TableCell>
            </TableRow>
          ))}</TableBody>
        </Table>
      ) : <ReportFeedback error={error} retry={retry} empty={data && "Không có lệnh trên trang này."} />}
      {data && <Pagination offset={offset} total={data.transactions.length} hasMore={data.has_more} onOffset={setOffset} />}
    </Card>
  );
}

export function MemberClearingReport({ onOpenPayment }: { onOpenPayment: (id: string) => void }) {
  const [offset, setOffset] = useState(0);
  const [batchId, setBatchId] = useState<string | null>(null);
  const { data, error, retry } = useReport<Page<Batch>>(`clearing-report?offset=${offset}`);
  return (
    <section aria-labelledby="member-clearing-title" className="member-report space-y-4">
      <h1 id="member-clearing-title" className="member-activity-heading">Báo cáo bù trừ</h1>
      {batchId ? <ClearingDetail key={batchId} id={batchId} onBack={() => setBatchId(null)} onOpenPayment={onOpenPayment} /> : (
        <Card className="member-data-card min-w-0 gap-0 py-0">
          {data?.items.length ? (
            <Table aria-label="Các kỳ bù trừ của thành viên">
              <TableHeader><TableRow>
                <TableHead>Kỳ bù trừ</TableHead><TableHead>Ngày làm việc</TableHead><TableHead className="text-right">Phải trả</TableHead>
                <TableHead className="text-right">Phải thu</TableHead><TableHead className="text-right">Vị thế ròng</TableHead><TableHead>Quyết toán</TableHead>
              </TableRow></TableHeader>
              <TableBody>{data.items.map((batch) => (
                <TableRow key={batch.id}>
                  <TableCell><button type="button" className="member-report-link font-medium" onClick={() => setBatchId(batch.id)}>Kỳ {batch.cycle_number}</button></TableCell>
                  <TableCell>{date.format(new Date(batch.business_date))}</TableCell>
                  <TableCell className="text-right">{money.format(batch.obligation.payable)}</TableCell>
                  <TableCell className="text-right">{money.format(batch.obligation.receivable)}</TableCell>
                  <TableCell className="text-right font-semibold">{netAmount(batch.obligation.net)}</TableCell>
                  <TableCell><SettlementState state={batch.state} /></TableCell>
                </TableRow>
              ))}</TableBody>
            </Table>
          ) : <ReportFeedback error={error} retry={retry} empty={data && "Chưa có kỳ bù trừ nào có lệnh của tổ chức."} />}
          {data && <Pagination offset={offset} total={data.items.length} hasMore={data.has_more} onOffset={setOffset} />}
        </Card>
      )}
    </section>
  );
}
