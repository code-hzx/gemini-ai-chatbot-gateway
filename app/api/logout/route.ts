import { NextResponse } from "next/server";
import { cookieOptions, privateHeaders, sessionName } from "@/lib/shared-login";

export async function POST() {
  const response = NextResponse.json({ ok: true }, { headers: privateHeaders });
  response.cookies.set(sessionName, "", { ...cookieOptions, expires: new Date(0), maxAge: 0 });
  return response;
}
