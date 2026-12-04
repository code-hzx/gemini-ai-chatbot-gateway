"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function LoginPage() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const fields = new FormData(event.currentTarget);
    setError("");
    setPending(true);
    try {
      const response = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: fields.get("username"),
          password: fields.get("password"),
        }),
      });
      if (response.ok) {
        window.location.replace("/");
        return;
      }
      if (response.status === 401 || response.status === 403) {
        setError("账号或密码不正确，请重新输入。");
      } else if (response.status === 429) {
        setError("尝试次数较多，请稍后再登录。");
      } else {
        setError("暂时无法登录，请稍后重试。");
      }
    } catch {
      setError("未能连接到服务器，请检查网络后重试。");
    }
    setPending(false);
  }

  return (
    <main className="grid min-h-dvh place-items-center px-5 py-8">
      <section aria-labelledby="login-title" className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 text-card-foreground sm:p-8">
        <p className="mb-1 text-sm font-medium text-muted-foreground">Gemini AI Chatbot</p>
        <h1 id="login-title" className="text-2xl font-semibold tracking-tight">登录</h1>
        <form action="/api/login" method="post" onSubmit={login} className="mt-6 grid gap-4">
          <div className="grid gap-2">
            <label htmlFor="username" className="text-sm font-medium">账号</label>
            <Input id="username" name="username" autoComplete="username" autoCapitalize="none"
              autoCorrect="off" spellCheck={false} required />
          </div>
          <div className="grid gap-2">
            <label htmlFor="password" className="text-sm font-medium">密码</label>
            <Input id="password" name="password" type="password" autoComplete="current-password" required />
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" className="mt-2" disabled={pending}>{pending ? "正在登录…" : "登录"}</Button>
        </form>
      </section>
    </main>
  );
}
