import { NextResponse } from "next/server";
import { cookieOptions, createSession, loginSecret, privateHeaders, sessionName, sessionSeconds, validCredentials } from "@/lib/shared-login";

export async function POST(request: Request) {
  const secret = loginSecret();
  if (!secret) return NextResponse.json({ error: "登录服务尚未配置。" }, { status: 503, headers: privateHeaders });
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return NextResponse.json({ error: "登录请求格式无效。" }, { status: 415, headers: privateHeaders });
  }
  const form = await request.json().catch(() => null);
  if (!await validCredentials(form?.username, form?.password, secret)) {
    return NextResponse.json({ error: "账号或密码不正确。" }, { status: 401, headers: privateHeaders });
  }
  const response = NextResponse.json({ ok: true }, { headers: privateHeaders });
  response.cookies.set(sessionName, await createSession(secret), { ...cookieOptions, maxAge: sessionSeconds });
  return response;
}
