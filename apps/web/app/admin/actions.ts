import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { readSession, safeStreamUrl, signSession } from "@printcast/contracts";
import { insertAudit, readSettings, writeSettings } from "@printcast/db";
import { loginAddress, signInAdmin } from "../../lib/login-limit";
import { database } from "../../lib/store";

function secureCookie(headerStore: Headers): boolean {
  return headerStore.get("x-forwarded-proto") === "https";
}

async function csrfOk(formData: FormData): Promise<boolean> {
  const jar = await cookies();
  const headerStore = await headers();
  const sent = String(formData.get("csrf") ?? "");
  const cookie = jar.get("printcast_csrf")?.value ?? "";
  const header = headerStore.get("x-printcast-csrf") ?? "";
  return sent.length > 0 && sent === cookie && sent === header;
}

export async function login(formData: FormData) {
  "use server";
  const headerStore = await headers();
  const ip = loginAddress(headerStore);
  if (!(await csrfOk(formData))) redirect("/admin?error=login");
  const username = String(formData.get("username") ?? "");
  const password = String(formData.get("password") ?? "");
  const expectedUser = process.env.ADMIN_USERNAME ?? "";
  const stored = process.env.ADMIN_PASSWORD_HASH ?? "";
  const secret = process.env.ADMIN_SESSION_SECRET ?? "";
  const result = signInAdmin(database(), ip, username, password, expectedUser, stored, secret);
  if (result === "limited") {
    insertAudit(database(), "login_failure", false, "rate limit");
    redirect("/admin?error=login");
  }
  if (result !== "ok") {
    insertAudit(database(), "login_failure", false, "rejected");
    redirect("/admin?error=login");
  }
  const jar = await cookies();
  jar.set("printcast_session", signSession(username, secret), {
    httpOnly: true,
    sameSite: "lax",
    secure: secureCookie(headerStore),
    path: "/",
    maxAge: 60 * 60 * 24,
  });
  insertAudit(database(), "login_success", true, "");
  redirect("/admin");
}

export async function saveDisplay(formData: FormData) {
  "use server";
  const headerStore = await headers();
  const jar = await cookies();
  const session = readSession(jar.get("printcast_session")?.value, process.env.ADMIN_SESSION_SECRET ?? "");
  if (!session) redirect("/admin?error=login");
  if (!(await csrfOk(formData))) redirect("/admin?error=login");
  const title = String(formData.get("title") ?? "").trim();
  const notes = String(formData.get("notes") ?? "");
  const stream = safeStreamUrl(String(formData.get("streamUrl") ?? ""));
  const apiUrl = safeStreamUrl(String(formData.get("mediamtxApiUrl") ?? ""));
  const pathName = String(formData.get("mediamtxPath") ?? "").trim() || "printercam";
  const apiUser = String(formData.get("mediamtxApiUser") ?? "").trim();
  const apiPasswordRaw = String(formData.get("mediamtxApiPassword") ?? "");
  const current = readSettings(database());
  const apiPassword = apiPasswordRaw === "" ? current.mediamtxApiPassword : apiPasswordRaw;
  const alwaysShowCamera = formData.get("alwaysShowCamera") === "on";
  const amsOwnSupply = formData.get("amsOwnSupply") === "on";
  const showAmsGrade = formData.get("showAmsGrade") === "on";
  if (!title || title.length > 80 || notes.length > 4000 || stream === null || apiUrl === null) redirect("/admin?error=form");
  if (!/^[A-Za-z0-9._~-]{1,80}$/.test(pathName) || apiUser.length > 80 || apiPassword.length > 200) redirect("/admin?error=form");
  writeSettings(database(), {
    title,
    notes,
    streamUrl: stream,
    alwaysShowCamera,
    amsOwnSupply,
    showAmsGrade,
    mediamtxApiUrl: apiUrl,
    mediamtxPath: pathName,
    mediamtxApiUser: apiUser,
    mediamtxApiPassword: apiPassword,
  });
  insertAudit(database(), "display_update", true, "display");
  redirect("/admin?saved=1");
}

export async function logout() {
  "use server";
  const jar = await cookies();
  jar.set("printcast_session", "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
  redirect("/admin");
}
