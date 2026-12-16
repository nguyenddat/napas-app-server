"use client";

import { useState, type FormEventHandler } from "react";
import Link from "next/link";
import { ArrowRight, CircleAlert, CircleCheck, LoaderCircle } from "lucide-react";
import { LiveEyeIcon } from "@/components/icons/live-eye";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";

type MemberLoginProps = {
  loading: boolean;
  busy: boolean;
  error: string;
  notice: string;
  onSubmit: FormEventHandler<HTMLFormElement>;
};

export function MemberLogin({ loading, busy, error, notice, onSubmit }: MemberLoginProps) {
  const [passwordVisible, setPasswordVisible] = useState(false);
  const disabled = loading || busy;

  return (
    <div className="member-login">
      <a className="skip-link" href="#main">Đến nội dung chính</a>
      <aside className="member-login-cover">
        <div>
          <p className="member-login-cover-title">Hồ sơ<br />thành viên</p>
          <p className="member-login-cover-description">
            Xem hồ sơ, trạng thái kết nối và quản lý khóa bảo mật của tổ chức.
          </p>
        </div>
      </aside>
      <div className="member-login-panel">
        <header>
          <Link href="/" className="brand" aria-label="NAPAS, cổng thành viên">
            <span className="brand-mark">napas<span>↗</span></span>
            <span className="brand-divider" />
            <span className="member-login-brand-caption">Cổng thành viên</span>
          </Link>
        </header>
        <main id="main" className="member-login-main">
          <div className="member-login-form">
            <div>
              <h1>Đăng nhập</h1>
              <p>Sử dụng tài khoản do quản trị viên NAPAS cấp.</p>
            </div>
            <form id="login-form" onSubmit={onSubmit} aria-busy={disabled}>
              <FieldGroup className="gap-5">
                <Field data-invalid={!!error} data-disabled={disabled}>
                  <FieldLabel htmlFor="code">Mã thành viên</FieldLabel>
                  <Input
                    id="code"
                    name="code"
                    autoComplete="username"
                    autoCapitalize="characters"
                    spellCheck={false}
                    placeholder="Nhập mã thành viên"
                    required
                    maxLength={64}
                    pattern="[A-Z0-9][A-Z0-9_\x2D]*"
                    aria-invalid={!!error}
                    aria-describedby={error ? "member-login-error" : undefined}
                    disabled={disabled}
                  />
                </Field>
                <Field data-invalid={!!error} data-disabled={disabled}>
                  <FieldLabel htmlFor="password">Mật khẩu</FieldLabel>
                  <InputGroup>
                    <InputGroupInput
                      id="password"
                      name="password"
                      type={passwordVisible ? "text" : "password"}
                      autoComplete="current-password"
                      placeholder="Nhập mật khẩu"
                      required
                      maxLength={128}
                      aria-invalid={!!error}
                      aria-describedby={error ? "member-login-error" : undefined}
                      disabled={disabled}
                    />
                    <InputGroupAddon align="inline-end">
                      <InputGroupButton
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        aria-label="Hiện mật khẩu"
                        aria-pressed={passwordVisible}
                        aria-controls="password"
                        title={passwordVisible ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                        disabled={disabled}
                        onPointerDown={(event) => event.preventDefault()}
                        onClick={() => setPasswordVisible((visible) => !visible)}
                      >
                        <LiveEyeIcon active={passwordVisible} />
                      </InputGroupButton>
                    </InputGroupAddon>
                  </InputGroup>
                </Field>
                {error && (
                  <Alert id="member-login-error" variant="destructive" role="alert">
                    <CircleAlert aria-hidden="true" />
                    <AlertDescription>{error}</AlertDescription>
                  </Alert>
                )}
                {notice && (
                  <Alert role="status">
                    <CircleCheck aria-hidden="true" />
                    <AlertDescription>{notice}</AlertDescription>
                  </Alert>
                )}
                <Button type="submit" size="lg" disabled={disabled} className="member-login-submit">
                  {loading ? "Đang kiểm tra phiên…" : busy ? "Đang xác thực…" : "Đăng nhập"}
                  {disabled ? (
                    <LoaderCircle data-icon="inline-end" className="motion-safe:animate-spin" />
                  ) : (
                    <ArrowRight data-icon="inline-end" />
                  )}
                </Button>
              </FieldGroup>
            </form>
            <p className="member-login-support">
              <strong>Cần hỗ trợ đăng nhập?</strong>{" "}
              Liên hệ đầu mối quản trị NAPAS của tổ chức.
            </p>
          </div>
        </main>
      </div>
    </div>
  );
}
