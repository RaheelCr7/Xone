"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { establishSession, hashPassword, verifyPassword } from "@/lib/auth";
import { clearLoginFailures, consumeLoginAttempt } from "@/lib/loginThrottle";
import { safeNextPath } from "@/lib/safeNext";

function loginKey(username: string) { return `${username.toLowerCase()}:${process.env.X_FORWARDED_FOR ?? "local"}`; }

function fail(mode: "login" | "setup", message: string, next = ""): never {
  const param = mode === "setup" ? "setup=1&error" : "error";
  const keep = next ? `&next=${encodeURIComponent(next)}` : "";
  redirect(`/login?${param}=${encodeURIComponent(message)}${keep}`);
}

export async function loginAction(formData: FormData) {
  const username = String(formData.get("username") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const next = safeNextPath(String(formData.get("next") ?? ""), "");

  if (!username || !password) {
    fail("login", "Enter your username and password.", next);
  }
  const throttleKey = loginKey(username);
  const attempt = await consumeLoginAttempt(throttleKey);
  if (!attempt.allowed) fail("login", "Too many failed attempts. Try again later.", next);

  const user = await prisma.user.findUnique({ where: { username } });
  if (!user || !user.isActive) {
    fail("login", "Invalid username or password.", next);
  }

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) {
    fail("login", "Invalid username or password.", next);
  }

  if (user.isSuspended) {
    fail("login", "Your account is temporarily suspended. Contact your admin.", next);
  }

  await clearLoginFailures(throttleKey);

  await establishSession(user.id);
  redirect(next || "/home");
}

export async function setupFirstAdminAction(formData: FormData) {

  const fullName = String(formData.get("fullName") ?? "").trim();
  const username = String(formData.get("username") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");

  if (!fullName || !username || !password) {
    fail("setup", "All fields are required.");
  }
  if (password.length < 8) {
    fail("setup", "Password must be at least 8 characters.");
  }
  if (password !== confirmPassword) {
    fail("setup", "Passwords do not match.");
  }

  const passwordHash = await hashPassword(password);

  let userId: number;
  try {
    const user = await prisma.$transaction(async (tx) => {
      if (await tx.user.count() > 0) throw new Error("BOOTSTRAP_ALREADY_COMPLETE");
      return tx.user.create({ data: {
        fullName,
        username,
        passwordHash,
        // Super Admin: manages the system but isn't part of the scored org
        // hierarchy — no role, no department, no manager.
        roleId: null,
        departmentId: null,
        reportsToId: null,
        isAdmin: true,
        isSuperAdmin: true,
        bootstrapKey: "PRIMARY",
      } });
    }, { isolationLevel: "Serializable" });
    userId = user.id;
  } catch (error: unknown) {
    if (error instanceof Error && error.message === "BOOTSTRAP_ALREADY_COMPLETE") redirect("/login");
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      fail("setup", "That username is already taken.");
    }
    throw error;
  }

  await establishSession(userId);
  redirect("/home");
}
