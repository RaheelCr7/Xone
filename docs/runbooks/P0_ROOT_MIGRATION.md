# P0 root migration policy

The P0 migration intentionally does not convert every legacy `isAdmin = true AND roleId IS NULL` row into a Super Admin. That predicate was also the vulnerable inferred-root condition, so it cannot distinguish the original bootstrap account from an accidentally elevated account.

The migration adds `isSuperAdmin` with a fail-closed default of `false`. Before production enablement, an operator must identify the legitimate bootstrap account through an independent deployment record or offline identity check and set that account explicitly. No application request can manufacture root access: only an existing explicit Super Admin can grant or revoke it through the protected server action.

The chosen invariant is at least one root: a Super Admin cannot revoke their own root access. Multiple explicitly granted roots are allowed; organizational Staff/Admin Role changes never create one.

With no disposable database available in this workspace, the existing local root identity was not attested and no database update was performed.
