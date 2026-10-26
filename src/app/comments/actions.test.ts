import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";

vi.mock("@/lib/auth", () => ({ requireUser: vi.fn(async () => ({ id: 5 })) }));
vi.mock("next/navigation", () => ({ redirect: vi.fn((path: string) => { throw new Error(`REDIRECT:${path}`); }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { createPostAction, deletePostAction, editPostAction } from "./actions";

const form = (values: Record<string, string | File>) => { const f = new FormData(); for (const [k, v] of Object.entries(values)) f.set(k, v); return f; };
const tx = { post: { create: vi.fn(async () => ({ id: 31 })), updateMany: vi.fn(async () => ({ count: 1 })), deleteMany: vi.fn(async () => ({ count: 1 })) }, auditLog: { create: vi.fn(async () => ({ id: 1 })) } };

describe("comments actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.$transaction).mockImplementation(async (operation) => (operation as unknown as (client: typeof tx) => Promise<unknown>)(tx) as never);
  });

  it("creates a post and its audit row in one transaction", async () => {
    await expect(createPostAction(form({ text: " Great sprint " }))).rejects.toThrow("REDIRECT:/comments");
    expect(tx.post.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ authorId: 5, text: "Great sprint", appreciationForUserId: null }) }));
    expect(tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ action: "POST_CREATED", actorId: 5 }) }));
  });

  it("only appreciates an active person", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ isActive: false } as never);
    await expect(createPostAction(form({ text: "Thanks!", appreciationForUserId: "8" }))).rejects.toThrow(/not%20an%20active%20member/);
    expect(tx.post.create).not.toHaveBeenCalled();
    await expect(createPostAction(form({ text: "Thanks!", appreciationForUserId: "abc" }))).rejects.toThrow(/Choose%20a%20person/);
  });

  it("rejects a file that is not an image even when declared as one", async () => {
    await expect(createPostAction(form({ text: "Pic", image: new File([new Uint8Array(64)], "x.png", { type: "image/png" }) }))).rejects.toThrow(/JPEG%2C%20PNG/);
    expect(tx.post.create).not.toHaveBeenCalled();
  });

  it("edits and deletes only the author's own posts", async () => {
    vi.mocked(prisma.post.findUnique).mockResolvedValue({ authorId: 6 } as never);
    await expect(editPostAction(form({ postId: "31", text: "x" }))).rejects.toThrow(/only%20edit%20your%20own/);
    await expect(deletePostAction(form({ postId: "31" }))).rejects.toThrow(/only%20delete%20your%20own/);
    expect(tx.post.updateMany).not.toHaveBeenCalled();
    expect(tx.post.deleteMany).not.toHaveBeenCalled();

    vi.mocked(prisma.post.findUnique).mockResolvedValue({ authorId: 5 } as never);
    await expect(editPostAction(form({ postId: "31", text: "Edited" }))).rejects.toThrow("REDIRECT:/comments");
    expect(tx.post.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 31, authorId: 5 } }));
    await expect(deletePostAction(form({ postId: "31" }))).rejects.toThrow("REDIRECT:/comments");
    expect(tx.post.deleteMany).toHaveBeenCalledWith({ where: { id: 31, authorId: 5 } });
    expect(tx.auditLog.create).toHaveBeenCalledTimes(2);
  });
});
