"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { establishSession, hashPassword, verifyPassword } from "@/lib/auth";

function fail(mode: "login" | "setup", message: string): never {
  const param = mode === "setup" ? "setup=1&error" : "error";
  redirect(`/login?${param}=${encodeURIComponent(message)}`);
}

export async function loginAction(formData: FormData) {
  const username = String(formData.get("username") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (!username || !password) {
    fail("login", "Enter your username and password.");
  }

  const user = await prisma.user.findUnique({ where: { username } });
  if (!user || !user.isActive) {
    fail("login", "Invalid username or password.");
  }

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) {
    fail("login", "Invalid username or password.");
  }

  await establishSession(user.id);
  redirect("/");
}

export async function setupFirstAdminAction(formData: FormData) {
  const existingCount = await prisma.user.count();
  if (existingCount > 0) {
    redirect("/login");
  }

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

  const deliveryHeadDesignation = await prisma.designation.findUnique({
    where: { name: "Delivery Head" },
  });

  const passwordHash = await hashPassword(password);

  let userId: number;
  try {
    const user = await prisma.user.create({
      data: {
        fullName,
        username,
        passwordHash,
        role: "DELIVERY_HEAD",
        isAdmin: true,
        reportsToId: null,
        designationId: deliveryHeadDesignation?.id ?? null,
      },
    });
    userId = user.id;
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      fail("setup", "That username is already taken.");
    }
    throw error;
  }

  await establishSession(userId);
  redirect("/");
}
