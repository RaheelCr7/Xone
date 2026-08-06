import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createPostAction, toggleAppreciationAction } from "./actions";

export default async function CommentsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const user = await requireUser();
  const { error } = await searchParams;

  const [posts, people] = await Promise.all([
    prisma.post.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        author: true,
        appreciationForUser: true,
        appreciations: true,
      },
    }),
    prisma.user.findMany({ where: { isActive: true }, orderBy: { fullName: "asc" } }),
  ]);

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <h1 className="text-lg font-semibold text-neutral-900">All comments</h1>
      <p className="mt-1 text-sm text-neutral-500">
        The org-wide wall — post updates, photos, or call out a colleague for appreciation.
      </p>

      {error && (
        <div className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>
      )}

      <form
        action={createPostAction}
        className="mt-6 space-y-3 rounded-lg border border-neutral-200 bg-white p-4"
      >
        <textarea
          name="text"
          required
          rows={3}
          placeholder="Share something with the team…"
          className="w-full rounded-md border border-neutral-300 px-3 py-2 text-sm"
        />
        <div className="flex flex-wrap items-center gap-3">
          <select
            name="appreciationForUserId"
            defaultValue=""
            className="rounded-md border border-neutral-300 px-2 py-1.5 text-sm"
          >
            <option value="">Not an appreciation post</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                🎉 Appreciate {p.fullName}
              </option>
            ))}
          </select>
          <input
            type="file"
            name="image"
            accept="image/jpeg,image/png,image/gif,image/webp"
            className="text-sm text-neutral-600"
          />
          <button
            type="submit"
            className="ml-auto rounded-md bg-neutral-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-neutral-800"
          >
            Post
          </button>
        </div>
      </form>

      <div className="mt-6 space-y-4">
        {posts.map((post) => {
          const hasAppreciated = post.appreciations.some((a) => a.userId === user.id);
          return (
            <div key={post.id} className="rounded-lg border border-neutral-200 bg-white p-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-neutral-900">{post.author.fullName}</span>
                <span className="text-xs text-neutral-400">
                  {post.createdAt.toLocaleString()}
                </span>
              </div>

              {post.appreciationForUser && (
                <div className="mt-2 inline-block rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-800">
                  🎉 Appreciation for {post.appreciationForUser.fullName}
                </div>
              )}

              <p className="mt-2 whitespace-pre-wrap text-sm text-neutral-800">{post.text}</p>

              {post.imageMimeType && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={`/comments/image/${post.id}`}
                  alt=""
                  className="mt-3 max-h-96 w-full rounded-md object-contain"
                />
              )}

              <form action={toggleAppreciationAction} className="mt-3">
                <input type="hidden" name="postId" value={post.id} />
                <button
                  type="submit"
                  className={`rounded-full px-3 py-1 text-xs font-medium ${
                    hasAppreciated
                      ? "bg-amber-100 text-amber-800"
                      : "border border-neutral-300 text-neutral-600 hover:bg-neutral-50"
                  }`}
                >
                  👏 Appreciate{post.appreciations.length > 0 ? ` (${post.appreciations.length})` : ""}
                </button>
              </form>
            </div>
          );
        })}
        {posts.length === 0 && <p className="text-sm text-neutral-400">No posts yet — be the first.</p>}
      </div>
    </div>
  );
}
