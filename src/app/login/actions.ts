"use server";


import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { establishSession, hashPassword, verifyPassword } from "@/lib/auth";
import { clearLoginFailures, consumeLoginAttempt, consumeLoginIpAttempt, SLOWDOWN_MS } from "@/lib/loginThrottle";
import { safeNextPath } from "@/lib/safeNext";

/**
 * The address the request came from, for the per-address login limit. Uses the LAST X-Forwarded-For entry: nginx
 * (`$proxy_add_x_forwarded_for`) appends the connecting address after whatever the client sent, and Vercel overwrites
 * the header with the client's address, so the last entry is the one a proxy we run wrote. Earlier entries are
 * client-supplied and would let anyone dodge the limit by sending a new fake address each attempt.
 */
async function clientAddress(): Promise<string> {
  const requestHeaders = await headers();
  const forwarded = requestHeaders.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  return forwarded || requestHeaders.get("x-real-ip")?.trim() || "local";
}

// Unknown usernames still cost one bcrypt comparison, so response time does not reveal which usernames exist.
let dummyHash: Promise<string> | null = null;
function getDummyHash(): Promise<string> {
  dummyHash ??= hashPassword("this-password-is-never-accepted");
  return dummyHash;
}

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

  const ipAttempt = await consumeLoginIpAttempt(await clientAddress());
  if (!ipAttempt.allowed) fail("login", "Too many login attempts from your network. Try again in a few minutes.", next);

  const throttleKey = username.toLowerCase();
  const usernameAttempt = await consumeLoginAttempt(throttleKey);
  if (!usernameAttempt.allowed) await new Promise((resolve) => setTimeout(resolve, SLOWDOWN_MS));

  const user = await prisma.user.findUnique({ where: { username } });
  if (!user || !user.isActive) {
    await verifyPassword(password, await getDummyHash());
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
