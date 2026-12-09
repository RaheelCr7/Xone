import "server-only";
import { cache } from "react";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { sessionCookieSecure } from "@/lib/sessionCookie";
import {
  createSessionToken,
  verifySessionToken,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
} from "@/lib/session";
import type { User, Role, AdminRole } from "@/generated/prisma/client";

/**
 * The signed-in person as every page and action sees them. The password hash and the profile image blob are never
 * loaded here: code that needs them (login, password change, the image route) queries them explicitly.
 */
export type SessionUser = Omit<User, "passwordHash" | "profileImage">;
export type UserWithRole = SessionUser & { role: Role | null; adminRole: AdminRole | null };

import { APP_ADMIN_CAPABILITIES, type AdminCapability } from "@/lib/capabilities";
export type { AdminCapability } from "@/lib/capabilities";

const BCRYPT_ROUNDS = 12;

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function establishSession(userId: number): Promise<void> {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { sessionVersion: true } });
  const token = await createSessionToken(userId, user.sessionVersion);
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: sessionCookieSecure(),
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function clearSession(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}

/**
 * Verifies the session cookie and loads the person. Wrapped in React's per-request cache, so the layout (Nav), the
 * page and its actions share one lookup instead of each hitting the database.
 */
export const getCurrentUser = cache(async (): Promise<UserWithRole | null> => {
  const cookieStore = await cookies();
  const session = await verifySessionToken(cookieStore.get(SESSION_COOKIE_NAME)?.value);
  if (!session) return null;

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    include: { role: true },
    omit: { passwordHash: true, profileImage: true },
  });
  if (!user || !user.isActive || user.isSuspended || session.sessionVersion !== user.sessionVersion) return null;

  return { ...user, adminRole: null, isAdmin: user.isSuperAdmin || APP_ADMIN_CAPABILITIES.some(key => user.role?.[key]) };
});

export async function requireUser(): Promise<UserWithRole> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/** Gate for the /admin area: any capability of this app. Service-desk-only roles do not count (see APP_ADMIN_CAPABILITIES). */
export async function requireAdmin(): Promise<UserWithRole> {
  const user = await requireUser();
  if (!APP_ADMIN_CAPABILITIES.some((capability) => hasCapability(user, capability))) redirect("/");
  return user;
}

/** Explicit root privilege; organizational role changes never affect it. */
export function isSuperAdmin(user: UserWithRole): boolean {
  return user.isSuperAdmin === true;
}

export function hasCapability(user: UserWithRole, capability: AdminCapability): boolean {
  if (isSuperAdmin(user)) return true;
  return user.role?.[capability === "canManageAdminRoles" ? "canManageStaffRoles" : capability] ?? false;
}

/** Gate for a specific admin action/page — redirects home if the user lacks this capability. */
export async function requireCapability(capability: AdminCapability): Promise<UserWithRole> {
  const user = await requireUser();
  if (!hasCapability(user, capability)) redirect("/");
  return user;
}

/** Page-level gate where any one of several capabilities is enough to reach the page. */
export async function requireAnyCapability(capabilities: AdminCapability[]): Promise<UserWithRole> {
  const user = await requireUser();
  if (!capabilities.some((c) => hasCapability(user, c))) redirect("/");
  return user;
}

/**
 * Staff Role ("Level" — what drives KPI scoring) is admin-only visible everywhere outside the
 * admin Employee Management screens. Job Title (free text) is shown to everyone instead. A person's
 * title never grants access on its own — this only ever gates what's *displayed*.
 */
export function canViewStaffLevel(viewer: UserWithRole): boolean {
  return isSuperAdmin(viewer) || hasCapability(viewer, "canManageStaffRoles");
}
