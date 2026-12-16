"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  ArrowDownToLine,
  ArrowRight,
  BadgeCheck,
  Building2,
  Check,
  KeyRound,
  LockKeyhole,
  LogOut,
  RefreshCw,
  Trash2,
  UserRound,
} from "lucide-react";
import { MemberLogin } from "@/components/member-login";
import { MemberPaymentActivity } from "@/components/member-activity";
import { MemberClearingReport, MemberPaymentHistory } from "@/components/member-reports";
import { Badge, type BadgeTone } from "@/components/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { idempotencyKey, settleIdempotency } from "@/lib/idempotency";

type Profile = {
  code: string;
  legal_name: string;
  registration_number: string;
  status: string;
  key_status: string;
  key_fingerprint: string | null;
  key_revoked_at: string | null;
  key_registered_at: string | null;
  key_registration_required: boolean;
};
const statuses: Record<string, string> = {
  ACTIVE: "Đang hoạt động",
  INACTIVE: "Chờ kích hoạt",
  SUSPENDED: "Tạm ngừng",
  TERMINATED: "Đã chấm dứt",
};
const keyStatuses: Record<string, string> = {
  AVAILABLE: "Sẵn sàng nhận",
  CLAIMED: "Đã bàn giao",
  UNAVAILABLE: "Chưa thể nhận khóa",
  REVOKED: "Đã thu hồi",
};
type KeyChange = { action: "rotate" | "revoke"; fingerprint: string | null };

function base64(bytes: ArrayBuffer) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)));
}

// Đọc PEM PKCS#8 và ký challenge ngay trong trình duyệt; khóa riêng không rời khỏi máy thành viên.
async function importPrivateKey(file: File) {
  const text = await file.text();
  const match = text.match(
    /-----BEGIN PRIVATE KEY-----([A-Za-z0-9+/=\s]+)-----END PRIVATE KEY-----/,
  );
  if (!match) throw new Error("Tệp không phải khóa riêng PEM PKCS#8.");
  const der = Uint8Array.from(atob(match[1].replace(/\s+/g, "")), (c) =>
    c.charCodeAt(0),
  );
  try {
    return await crypto.subtle.importKey(
      "pkcs8",
      der,
      { name: "Ed25519" },
      false,
      ["sign"],
    );
  } catch {
    throw new Error(
      "Không đọc được khóa Ed25519. Hãy dùng đúng tệp đã nhận và trình duyệt hỗ trợ Ed25519.",
    );
  }
}

// Thao tác ghi khóa (nhận khóa, xin challenge, đăng ký) gửi Idempotency-Key; thử lại cùng thao tác dùng lại khóa.
const keyed = new Set(["private-key", "key-challenge", "key-registration", "key-rotate", "key-revoke"]);

async function api(action: string, body?: object, operation = action) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (keyed.has(action)) headers["Idempotency-Key"] = idempotencyKey(operation);
  const response = await fetch(`/api/member/${action}`, {
    method: action === "me" ? "GET" : "POST",
    cache: "no-store",
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (keyed.has(action)) settleIdempotency(operation, response.status);
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(
      error?.detail?.message ?? "Không thể hoàn tất yêu cầu. Vui lòng thử lại.",
    );
  }
  return response;
}

export function MemberPortal() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [keyFile, setKeyFile] = useState<File | null>(null);
  const [keyInput, setKeyInput] = useState(0);
  const [tab, setTab] = useState("dashboard");
  const [paymentId, setPaymentId] = useState<string | null>(null);
  const [keyChange, setKeyChange] = useState<KeyChange | null>(null);

  useEffect(() => {
    api("me")
      .then((r) => r.json())
      .then(setProfile)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    const form = event.currentTarget;
    const values = new FormData(form);
    try {
      await api("login", {
        code: values.get("code"),
        password: values.get("password"),
      });
      form.reset();
      setProfile(await (await api("me")).json());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    setBusy(true);
    setError("");
    try {
      await api("logout");
      setProfile(null);
      setTab("dashboard");
      setPaymentId(null);
      setConfirmed(false);
      setNotice("Bạn đã đăng xuất an toàn.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function openPayment(id: string) {
    setPaymentId(id);
    setTab("history");
  }

  async function download() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await api("private-key");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "napas-private-key.pem";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setProfile((current) =>
        current ? { ...current, key_status: "CLAIMED" } : null,
      );
      setConfirmed(false);
      setNotice(
        "Đã gửi tệp khóa đến trình duyệt. Hãy kiểm tra thư mục tải xuống và lưu ở nơi an toàn.",
      );
    } catch (e) {
      setError((e as Error).message);
      try {
        setProfile(await (await api("me")).json());
      } catch {
        setProfile(null);
      }
    } finally {
      setBusy(false);
    }
  }

  async function proveKey() {
    if (!keyFile) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      // 1. Nhập khóa trước để báo lỗi tệp mà không tạo challenge thừa.
      const privateKey = await importPrivateKey(keyFile);
      // 2. Xin challenge gắn với phiên/khóa hiện hành rồi ký đúng byte ASCII của chuỗi.
      const { challenge } = await (await api("key-challenge")).json();
      const signature = await crypto.subtle.sign(
        { name: "Ed25519" },
        privateKey,
        new TextEncoder().encode(challenge),
      );
      // 3. Chỉ gửi challenge và chữ ký; server xác minh bằng public key đã lưu.
      await api(
        "key-registration",
        { challenge, signature: base64(signature) },
        `key-registration:${challenge}`,
      );
      setNotice(
        "Đã xác minh sở hữu khóa. Quản trị viên NAPAS có thể kích hoạt thành viên.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setKeyFile(null);
      setKeyInput((value) => value + 1);
      try {
        setProfile(await (await api("me")).json());
      } catch {
        setProfile(null);
      }
      setBusy(false);
    }
  }

  async function changeKey({ action, fingerprint }: KeyChange) {
    setKeyChange(null);
    setBusy(true);
    setError("");
    setNotice("");
    setConfirmed(false);
    setKeyFile(null);
    setKeyInput((value) => value + 1);
    const operation = `key-${action}`;
    try {
      await api(operation, { fingerprint }, `${operation}:${fingerprint ?? "none"}`);
      setNotice(action === "rotate" ? "Khóa mới đã sẵn sàng để tải một lần." : "Khóa ký đã bị thu hồi.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      try {
        setProfile(await (await api("me")).json());
      } catch {
        setProfile(null);
      }
      setBusy(false);
    }
  }

  if (!profile) {
    return <MemberLogin loading={loading} busy={busy} error={error} notice={notice} onSubmit={login} />;
  }

  const proofPending =
    profile.key_registration_required &&
    profile.key_registered_at === null;
  const proofStatus = profile.key_registered_at
    ? "Đã xác minh"
    : proofPending ? "Chờ xác minh" : "Không yêu cầu xác minh";
  const proofTone: BadgeTone = profile.key_registered_at ? "success" : proofPending ? "warning" : "neutral";
  const verifiedAt = profile.key_registered_at
    ? new Date(profile.key_registered_at).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })
    : null;

  let nextStep;
  if (profile.key_status === "REVOKED") {
    nextStep = { title: "Khóa ký đã thu hồi", detail: "Tạo khóa mới để tổ chức có thể được kích hoạt lại.", target: "member-key-delivery" };
  } else if (profile.key_status === "AVAILABLE") {
    nextStep = { title: "Nhận khóa riêng", detail: "Khóa đã sẵn sàng để tải một lần.", target: "member-key-delivery" };
  } else if (proofPending && profile.key_status === "CLAIMED") {
    nextStep = { title: "Xác minh sở hữu khóa", detail: "Dùng tệp khóa riêng đã nhận để xác minh.", target: "member-key-proof" };
  } else if (proofPending) {
    nextStep = { title: "Chưa thể nhận khóa", detail: "Liên hệ quản trị viên NAPAS để kiểm tra việc bàn giao." };
  } else if (profile.status === "INACTIVE") {
    nextStep = { title: "Đang chờ NAPAS kích hoạt", detail: "Quản trị viên NAPAS sẽ kích hoạt thành viên." };
  }
  const keyTarget = nextStep?.target;

  function openKeySection(target: string) {
    setTab("keys");
    requestAnimationFrame(() => document.getElementById(target)?.focus());
  }

  return (
    <Tabs value={tab === "profile" ? null : tab} onValueChange={(value) => { if (value) { setPaymentId(null); setTab(value); } }} className="portal-shell member-portal gap-0 bg-muted/35">
      <a className="skip-link" href="#main">
        Đến nội dung chính
      </a>
      <header className="portal-topbar member-topbar">
        <Link href="/" className="brand" aria-label="NAPAS, cổng thành viên">
          <span className="brand-mark">
            napas<span>↗</span>
          </span>
          <span className="brand-divider" />
          <span className="brand-caption">CỔNG THÀNH VIÊN</span>
        </Link>
        <TabsList aria-label="Cổng thành viên" className="member-nav">
          <TabsTrigger value="dashboard">Dashboard</TabsTrigger>
          <TabsTrigger value="history" aria-label="Lịch sử giao dịch"><span className="lg:hidden">Lịch sử</span><span className="hidden lg:inline">Lịch sử giao dịch</span></TabsTrigger>
          <TabsTrigger value="clearing" aria-label="Báo cáo bù trừ"><span className="lg:hidden">Bù trừ</span><span className="hidden lg:inline">Báo cáo bù trừ</span></TabsTrigger>
          <TabsTrigger value="keys">Quản lý khóa</TabsTrigger>
        </TabsList>
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label="Menu tài khoản"
            disabled={busy}
            render={<Button variant="ghost" size="icon-lg" className="justify-self-end rounded-full" />}
          >
            <Avatar size="sm">
              <AvatarFallback className="bg-accent text-accent-foreground">
                <UserRound aria-hidden="true" />
              </AvatarFallback>
            </Avatar>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="member-account-menu w-60">
            <DropdownMenuGroup>
              <DropdownMenuLabel>
                <span className="block truncate text-foreground">{profile.legal_name}</span>
                <span className="font-mono text-xs">{profile.code}</span>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => setTab("profile")}>
                <UserRound aria-hidden="true" />
                Xem hồ sơ
              </DropdownMenuItem>
              <DropdownMenuItem onClick={logout}>
                <LogOut aria-hidden="true" />
                Đăng xuất
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>
      <main id="main" className="portal-main">
        <TabsContent value="dashboard">
          <MemberPaymentActivity onOpenPayment={openPayment} />
          {nextStep && (
            <section className="mt-5" aria-labelledby="member-next-step">
              <h2 id="member-next-step" className="mb-3 text-lg font-semibold">Việc cần làm</h2>
              <Alert className="member-next-step">
                <AlertTitle>{nextStep.title}</AlertTitle>
                <AlertDescription>{nextStep.detail}</AlertDescription>
                {keyTarget && (
                  <Button onClick={() => openKeySection(keyTarget)}>
                    Mở quản lý khóa
                    <ArrowRight data-icon="inline-end" />
                  </Button>
                )}
              </Alert>
            </section>
          )}
        </TabsContent>
        <TabsContent value="history">
          <MemberPaymentHistory paymentId={paymentId} onOpen={openPayment} onBack={() => setPaymentId(null)} />
        </TabsContent>
        <TabsContent value="clearing">
          <MemberClearingReport onOpenPayment={openPayment} />
        </TabsContent>
        {tab === "profile" && <section aria-labelledby="member-profile-heading">
          <h1 id="member-profile-heading" className="member-page-title">Hồ sơ tổ chức</h1>
          <Card>
            <CardHeader>
              <div className="section-icon">
                <Building2 aria-hidden="true" />
              </div>
              <CardTitle>{profile.legal_name}</CardTitle>
              <CardDescription>
                Thông tin đã được NAPAS phê duyệt
              </CardDescription>
            </CardHeader>
            <CardContent>
              <dl className="profile-details">
                <div>
                  <dt>Mã thành viên</dt>
                  <dd>{profile.code}</dd>
                </div>
                <div>
                  <dt>Số đăng ký</dt>
                  <dd>{profile.registration_number}</dd>
                </div>
                <div>
                  <dt>Phê duyệt hồ sơ</dt>
                  <dd>
                    <Badge tone="success" dot>
                      Đã phê duyệt
                    </Badge>
                  </dd>
                </div>
                <div>
                  <dt>Trạng thái thành viên</dt>
                  <dd>
                    <Badge
                      tone={
                        profile.status === "ACTIVE" ? "success" : "warning"
                      }
                      dot
                    >
                      {statuses[profile.status] ?? profile.status}
                    </Badge>
                  </dd>
                </div>
              </dl>
            </CardContent>
            <CardFooter>
              <p className="text-sm text-muted-foreground">
                Việc kích hoạt do quản trị viên NAPAS thực hiện sau khi khóa
                được xác minh sở hữu.
              </p>
            </CardFooter>
          </Card>
        </section>}
        <TabsContent value="keys">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="member-page-title mb-1">Quản lý khóa</h1>
              <p className="text-muted-foreground">Khóa dùng để ký lệnh gửi đến NAPAS.</p>
            </div>
            {!profile.key_fingerprint && (
              <Button disabled={busy} onClick={() => setKeyChange({ action: "rotate", fingerprint: null })}>
                <KeyRound data-icon="inline-start" />
                Tạo khóa ký
              </Button>
            )}
          </div>

          <Card id="member-key-delivery" tabIndex={-1} className="gap-0">
            <CardHeader className="border-b pb-3">
              <CardTitle><h2>Khóa ký Ed25519</h2></CardTitle>
              <CardDescription>Tệp khóa riêng PEM chỉ tải được một lần.</CardDescription>
            </CardHeader>
            <CardContent className="grid items-center gap-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto]">
              <div className="flex min-w-0 items-start gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground">
                  <KeyRound className="size-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 space-y-1">
                  <Badge tone={profile.key_status === "REVOKED" ? "danger" : profile.key_status === "AVAILABLE" ? "primary" : "neutral"} dot>
                    {keyStatuses[profile.key_status] ?? profile.key_status}
                  </Badge>
                  {profile.key_fingerprint && (
                    <p className="break-all text-xs text-muted-foreground">
                      SHA-256 <code className="font-mono">{profile.key_fingerprint}</code>
                    </p>
                  )}
                  {profile.key_revoked_at && (
                    <p className="text-xs text-muted-foreground">
                      Thu hồi lúc <time dateTime={profile.key_revoked_at}>
                        {new Date(profile.key_revoked_at).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}
                      </time> (UTC+7)
                    </p>
                  )}
                </div>
              </div>
              {profile.key_fingerprint && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => setKeyChange({ action: "rotate", fingerprint: profile.key_fingerprint })}
                  >
                    <RefreshCw data-icon="inline-start" />
                    Xoay vòng
                  </Button>
                  <Button
                    variant="destructive"
                    disabled={busy}
                    onClick={() => setKeyChange({ action: "revoke", fingerprint: profile.key_fingerprint })}
                  >
                    <Trash2 data-icon="inline-start" />
                    Thu hồi
                  </Button>
                </div>
              )}
            </CardContent>
            {profile.key_status === "AVAILABLE" && (
              <CardFooter className="flex flex-wrap items-center justify-between gap-3">
                <Field orientation="horizontal" data-disabled={busy} className="min-w-0 flex-1">
                  <input
                    id="confirm"
                    type="checkbox"
                    checked={confirmed}
                    disabled={busy}
                    onChange={(event) => setConfirmed(event.target.checked)}
                  />
                  <FieldLabel htmlFor="confirm">
                    Tôi đã chuẩn bị nơi lưu an toàn. Tệp không thể tải lại.
                  </FieldLabel>
                </Field>
                <Button disabled={busy || !confirmed} onClick={download}>
                  <ArrowDownToLine data-icon="inline-start" />
                  Tải khóa riêng
                </Button>
              </CardFooter>
            )}
          </Card>

          {profile.key_status === "CLAIMED" && (
            <Card id="member-key-proof" tabIndex={-1} className="mt-4">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle><h2>Xác minh sở hữu khóa</h2></CardTitle>
                  <Badge tone={proofTone} dot>{proofStatus}</Badge>
                </div>
                <CardDescription>
                  {proofPending ? "Chọn tệp PEM đã lưu. Trình duyệt ký thử thách ngay trên thiết bị của bạn."
                    : verifiedAt ? "Xác minh lúc " + verifiedAt + " (UTC+7)." : "Thành viên được miễn xác minh theo dữ liệu trước đây."}
                </CardDescription>
              </CardHeader>
              {proofPending && (
                <CardContent className="flex flex-wrap items-end gap-3">
                  <Field data-disabled={busy} className="w-full sm:max-w-sm">
                    <FieldLabel htmlFor="key-file">Tệp khóa riêng (.pem)</FieldLabel>
                    <Input
                      key={keyInput}
                      id="key-file"
                      type="file"
                      accept=".pem,application/x-pem-file"
                      disabled={busy}
                      onChange={(event) => setKeyFile(event.target.files?.[0] ?? null)}
                    />
                  </Field>
                  <Button disabled={busy || !keyFile} onClick={proveKey}>
                    <BadgeCheck data-icon="inline-start" />
                    Ký và xác minh
                  </Button>
                </CardContent>
              )}
            </Card>
          )}

          <AlertDialog open={!!keyChange} onOpenChange={(open) => { if (!open) setKeyChange(null); }}>
            <AlertDialogContent className="member-account-menu">
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {keyChange?.action === "revoke" ? "Thu hồi khóa ký?" : keyChange?.fingerprint ? "Xoay vòng khóa ký?" : "Tạo khóa ký mới?"}
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {keyChange?.action === "revoke"
                    ? "Khóa hiện hành sẽ mất hiệu lực. Tổ chức cần tạo và xác minh khóa mới trước khi được NAPAS kích hoạt lại."
                    : keyChange?.fingerprint
                      ? "Khóa hiện hành sẽ mất hiệu lực ngay. Tải khóa mới một lần, xác minh sở hữu rồi chờ NAPAS kích hoạt lại."
                      : "Tải khóa riêng một lần sau khi tạo. Tổ chức cần xác minh sở hữu trước khi được NAPAS kích hoạt."}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Hủy</AlertDialogCancel>
                <Button
                  variant={keyChange?.fingerprint ? "destructive" : "default"}
                  disabled={busy || !keyChange}
                  onClick={() => { if (keyChange) void changeKey(keyChange); }}
                >
                  {keyChange?.action === "revoke" ? "Thu hồi khóa" : keyChange?.fingerprint ? "Xoay vòng khóa" : "Tạo khóa"}
                </Button>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </TabsContent>
        <div className="feedback" aria-live="polite">
          {error && (
            <Alert variant="destructive">
              <AlertTitle>Chưa thể hoàn tất</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {notice && (
            <Alert>
              <Check />
              <AlertTitle>Thông báo</AlertTitle>
              <AlertDescription>{notice}</AlertDescription>
            </Alert>
          )}
        </div>
      </main>
      <footer className="portal-footer">
        <span>NAPAS / CỔNG THÀNH VIÊN</span>
        <span>
          <LockKeyhole aria-hidden="true" /> Bảo vệ thông tin · Kết nối tin cậy
        </span>
      </footer>
    </Tabs>
  );
}
