"use client";

import SearchableSelect from "@/components/ui/SearchableSelect";
import Toggle from "@/components/ui/Toggle";
import ConfirmSubmitButton from "@/components/ConfirmSubmitButton";

/** Shared user-management action controls — used by both the User Management list page
 * (quick actions on each card) and a person's detail page (full controls). Every action
 * these post to accepts an optional hidden `returnTo` field; omit it to return to the list. */

export function AdminAccessToggle({
  userId,
  isAdmin,
  updateSuperAdminAccessAction,
  label,
  returnTo,
}: {
  userId: number;
  isAdmin: boolean;
  updateSuperAdminAccessAction: (formData: FormData) => void;
  label: string;
  returnTo?: string;
}) {
  return (
    <form action={updateSuperAdminAccessAction} className="contents">
      <input type="hidden" name="userId" value={userId} />
      {returnTo && <input type="hidden" name="returnTo" value={returnTo} />}
      <Toggle
        name="isAdmin"
        defaultChecked={isAdmin}
        label={label}
        onChange={(_, e) => e.currentTarget.form?.requestSubmit()}
      />
    </form>
  );
}

export function AdminRoleControl({
  userId,
  adminRoleId,
  adminRoleOptions,
  updateUserAdminRoleAction,
  returnTo,
}: {
  userId: number;
  adminRoleId: number | null;
  adminRoleOptions: { value: string; label: string }[];
  updateUserAdminRoleAction: (formData: FormData) => void;
  returnTo?: string;
}) {
  return (
    <form action={updateUserAdminRoleAction} className="flex items-center gap-1.5">
      <input type="hidden" name="userId" value={userId} />
      {returnTo && <input type="hidden" name="returnTo" value={returnTo} />}
      <span className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Admin role</span>
      <SearchableSelect
        name="adminRoleId"
        defaultValue={adminRoleId ? String(adminRoleId) : ""}
        emptyOptionLabel="No admin access"
        options={adminRoleOptions}
        className="w-40"
      />
      <button type="submit" className="text-xs font-medium text-[#16213e] hover:underline">
        Save
      </button>
    </form>
  );
}

export function SuspendControl({
  userId,
  isSuspended,
  suspendUserAction,
  unsuspendUserAction,
  returnTo,
}: {
  userId: number;
  isSuspended: boolean;
  suspendUserAction: (formData: FormData) => void;
  unsuspendUserAction: (formData: FormData) => void;
  returnTo?: string;
}) {
  if (isSuspended) {
    return (
      <form action={unsuspendUserAction}>
        <input type="hidden" name="userId" value={userId} />
        {returnTo && <input type="hidden" name="returnTo" value={returnTo} />}
        <button type="submit" className="text-xs font-medium text-sky-600 hover:text-sky-800">
          Unsuspend
        </button>
      </form>
    );
  }

  return (
    <form action={suspendUserAction}>
      <input type="hidden" name="userId" value={userId} />
      {returnTo && <input type="hidden" name="returnTo" value={returnTo} />}
      <ConfirmSubmitButton
        confirmMessage="Suspend this account? They won't be able to log in until you unsuspend them — this is reversible at any time."
        className="text-xs font-medium text-amber-600 hover:text-amber-800"
      >
        Suspend
      </ConfirmSubmitButton>
    </form>
  );
}

export function RemoveControl({
  userId,
  fullName,
  deactivateUserAction,
  returnTo,
}: {
  userId: number;
  fullName: string;
  deactivateUserAction: (formData: FormData) => void;
  returnTo?: string;
}) {
  return (
    <form action={deactivateUserAction}>
      <input type="hidden" name="userId" value={userId} />
      {returnTo && <input type="hidden" name="returnTo" value={returnTo} />}
      <ConfirmSubmitButton
        confirmMessage={`Remove ${fullName}? They'll be deactivated and hidden from the active roster. You can reactivate them later from the Deactivated tab.`}
        className="text-xs font-medium text-rose-600 hover:text-rose-800"
      >
        Remove
      </ConfirmSubmitButton>
    </form>
  );
}

export function ProfileEditControl({
  user,
  updateUserProfileAction,
  returnTo,
}: {
  user: { id: number; email: string | null; phoneNumber: string | null; profileImageMimeType: string | null };
  updateUserProfileAction: (formData: FormData) => void;
  returnTo?: string;
}) {
  return (
    <details>
      <summary className="cursor-pointer list-none text-xs font-medium text-sky-600 hover:text-sky-800">
        Edit profile
      </summary>
      <form
        action={updateUserProfileAction}
        className="mt-2 flex w-56 flex-col gap-1.5 rounded-xl bg-slate-50 p-2"
      >
        <input type="hidden" name="userId" value={user.id} />
        {returnTo && <input type="hidden" name="returnTo" value={returnTo} />}
        <input
          name="email"
          type="email"
          placeholder="Email address"
          defaultValue={user.email ?? ""}
          className="rounded-full border border-slate-200 px-2.5 py-1 text-xs"
        />
        <input
          name="phoneNumber"
          type="tel"
          placeholder="Phone number"
          defaultValue={user.phoneNumber ?? ""}
          className="rounded-full border border-slate-200 px-2.5 py-1 text-xs"
        />
        <input
          name="image"
          type="file"
          accept="image/jpeg,image/png,image/gif,image/webp"
          className="text-[11px] text-slate-500"
        />
        {user.profileImageMimeType && (
          <Toggle name="removeImage" label={<span className="text-[11px]">Remove current picture</span>} />
        )}
        <button
          type="submit"
          className="rounded-full bg-gradient-to-r from-[#38bdf8] to-[#14b8a6] px-2.5 py-1 text-xs font-medium text-white"
        >
          Save profile
        </button>
      </form>
    </details>
  );
}

export function ResetPasswordControl({
  userId,
  resetPasswordAction,
  returnTo,
}: {
  userId: number;
  resetPasswordAction: (formData: FormData) => void;
  returnTo?: string;
}) {
  return (
    <details>
      <summary className="cursor-pointer list-none text-xs font-medium text-sky-600 hover:text-sky-800">
        Reset password
      </summary>
      <form
        action={resetPasswordAction}
        className="mt-2 flex w-48 flex-col gap-1.5 rounded-xl bg-slate-50 p-2"
      >
        <input type="hidden" name="userId" value={userId} />
        {returnTo && <input type="hidden" name="returnTo" value={returnTo} />}
        <input
          name="password"
          type="password"
          placeholder="New password"
          required
          minLength={8}
          className="rounded-full border border-slate-200 px-2.5 py-1 text-xs"
        />
        <input
          name="confirmPassword"
          type="password"
          placeholder="Confirm password"
          required
          minLength={8}
          className="rounded-full border border-slate-200 px-2.5 py-1 text-xs"
        />
        <button
          type="submit"
          className="rounded-full bg-gradient-to-r from-[#38bdf8] to-[#14b8a6] px-2.5 py-1 text-xs font-medium text-white"
        >
          Set password
        </button>
      </form>
    </details>
  );
}
