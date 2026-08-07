export function avatarUrl(user: { id: number; profileImageMimeType: string | null }): string | undefined {
  return user.profileImageMimeType ? `/profile/image/${user.id}` : undefined;
}
