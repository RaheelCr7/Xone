import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createPostAction, deletePostAction, editPostAction, toggleAppreciationAction } from "./actions";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import Avatar from "@/components/ui/Avatar";
import ConfirmSubmitButton from "@/components/ConfirmSubmitButton";
import { avatarUrl } from "@/lib/avatarUrl";

const PAGE_SIZE = 10;

export default async function CommentsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; count?: string }>;
}) {
  const user = await requireUser();
  const { error, count } = await searchParams;

  const take = Math.max(PAGE_SIZE, Number(count) || PAGE_SIZE);

  const [fetchedPosts, people] = await Promise.all([
    prisma.post.findMany({
      orderBy: { createdAt: "desc" },
      take: take + 1,
      include: {
        author: true,
        appreciationForUser: true,
        appreciations: true,
      },
    }),
    prisma.user.findMany({ where: { isActive: true }, orderBy: { fullName: "asc" } }),
  ]);

  const hasMore = fetchedPosts.length > take;
  const posts = fetchedPosts.slice(0, take);

  return (
    <div className="mx-auto max-w-2xl px-6 py-8">
      <h1 className="text-3xl font-bold text-[#16213e]">All comments</h1>
      <p className="mt-1 text-sm text-slate-500">
        The org-wide wall — post updates, photos, or call out a colleague for appreciation.
      </p>

      {error && (
        <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}

      <Card className="mt-6">
        <form action={createPostAction} className="space-y-3">
          <textarea
            name="text"
            required
            rows={3}
            placeholder="Share something with the team…"
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
          />
          <div className="flex flex-wrap items-center gap-3">
            <select
              name="appreciationForUserId"
              defaultValue=""
              className="rounded-full border border-slate-200 px-3 py-1.5 text-sm text-slate-600"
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
              className="text-sm text-slate-500"
            />
            <Button type="submit" className="ml-auto">
              Post
            </Button>
          </div>
        </form>
      </Card>

      <div className="mt-6 space-y-4">
        {posts.map((post) => {
          const hasAppreciated = post.appreciations.some((a) => a.userId === user.id);
          const isOwnPost = post.authorId === user.id;
          return (
            <Card key={post.id}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Avatar name={post.author.fullName} size={32} imageUrl={avatarUrl(post.author)} />
                  <span className="text-sm font-semibold text-[#16213e]">{post.author.fullName}</span>
                </div>
                <span className="text-xs text-slate-400">{post.createdAt.toLocaleString()}</span>
              </div>

              {post.appreciationForUser && (
                <div className="mt-3 inline-block rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-800">
                  🎉 Appreciation for {post.appreciationForUser.fullName}
                </div>
              )}

              <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{post.text}</p>

              {post.imageMimeType && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={`/comments/image/${post.id}`}
                  alt=""
                  className="mt-3 max-h-96 w-full rounded-xl object-contain"
                />
              )}

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <form action={toggleAppreciationAction}>
                  <input type="hidden" name="postId" value={post.id} />
                  <button
                    type="submit"
                    className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                      hasAppreciated
                        ? "bg-gradient-to-r from-[#38bdf8] to-[#14b8a6] text-white"
                        : "border border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    👏 Appreciate{post.appreciations.length > 0 ? ` (${post.appreciations.length})` : ""}
                  </button>
                </form>

                {isOwnPost && (
                  <>
                    <details className="group">
                      <summary className="cursor-pointer list-none rounded-full border border-slate-200 px-3.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50">
                        Edit
                      </summary>
                      <form action={editPostAction} className="mt-3 space-y-2 rounded-xl bg-slate-50 p-3">
                        <input type="hidden" name="postId" value={post.id} />
                        <textarea
                          name="text"
                          required
                          rows={3}
                          defaultValue={post.text}
                          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                        />
                        <div className="flex flex-wrap items-center gap-3">
                          <input
                            type="file"
                            name="image"
                            accept="image/jpeg,image/png,image/gif,image/webp"
                            className="text-xs text-slate-500"
                          />
                          {post.imageMimeType && (
                            <label className="flex items-center gap-1.5 text-xs text-slate-500">
                              <input type="checkbox" name="removeImage" />
                              Remove current image
                            </label>
                          )}
                        </div>
                        <Button type="submit" variant="secondary" className="text-xs">
                          Save changes
                        </Button>
                      </form>
                    </details>

                    <form action={deletePostAction}>
                      <input type="hidden" name="postId" value={post.id} />
                      <ConfirmSubmitButton
                        confirmMessage="Delete this post? This can't be undone."
                        className="rounded-full border border-rose-200 px-3.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
                      >
                        Delete
                      </ConfirmSubmitButton>
                    </form>
                  </>
                )}
              </div>
            </Card>
          );
        })}
        {posts.length === 0 && (
          <Card>
            <p className="text-sm text-slate-400">No posts yet — be the first.</p>
          </Card>
        )}
        {hasMore && (
          <a
            href={`/comments?count=${take + PAGE_SIZE}`}
            className="block rounded-2xl border border-slate-200 py-3 text-center text-sm font-medium text-slate-600 hover:bg-slate-50"
          >
            Load more
          </a>
        )}
      </div>
    </div>
  );
}
