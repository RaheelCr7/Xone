import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { updateProfileAction } from "@/app/profile/actions";

vi.mock("@/lib/auth", () => ({ requireUser: vi.fn(async () => ({ id: 7 })) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn((url: string) => { throw new Error(`REDIRECT:${url}`); }) }));

function profileForm(image: File) {
   const form = new FormData();
   form.set("fullName", "Example User");
   form.set("email", "user@example.com");
   form.set("image", image);
   return form;
}

describe("profile image upload boundary", () => {
   beforeEach(() => {
      vi.clearAllMocks();
      vi.mocked(prisma.$transaction).mockImplementation(async (operation) => {
         const tx = { user: { update: vi.fn(async () => ({ id: 7 })) }, auditLog: { create: vi.fn(async () => ({ id: 1 })) } };
         return (operation as unknown as (client: typeof tx) => Promise<unknown>)(tx) as never;
      });
   });

   it("accepts an allowed image at exactly 5 MB and audits the update", async () => {
      const bytes = new Uint8Array(5 * 1024 * 1024);
      bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]); // real PNG signature
      const image = new File([bytes], "avatar.png", { type: "image/png" });
      await expect(updateProfileAction(profileForm(image))).rejects.toThrow("REDIRECT:/profile?saved=1");
      expect(prisma.$transaction).toHaveBeenCalledOnce();
   });

   it("rejects a file whose bytes are not an image even when the browser calls it PNG", async () => {
      const image = new File([new Uint8Array(1024)], "avatar.png", { type: "image/png" });
      await expect(updateProfileAction(profileForm(image))).rejects.toThrow("JPEG%2C%20PNG%2C%20GIF%2C%20or%20WebP");
      expect(prisma.$transaction).not.toHaveBeenCalled();
   });

   it("rejects an image above 5 MB before writing", async () => {
      const image = new File([new Uint8Array(5 * 1024 * 1024 + 1)], "avatar.png", { type: "image/png" });
      await expect(updateProfileAction(profileForm(image))).rejects.toThrow("5MB%20max");
      expect(prisma.$transaction).not.toHaveBeenCalled();
   });

   it("rejects an unsupported MIME type before writing", async () => {
      const image = new File([new Uint8Array(12)], "avatar.svg", { type: "image/svg+xml" });
      await expect(updateProfileAction(profileForm(image))).rejects.toThrow("JPEG%2C%20PNG%2C%20GIF%2C%20or%20WebP");
      expect(prisma.$transaction).not.toHaveBeenCalled();
   });
});
