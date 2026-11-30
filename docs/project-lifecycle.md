# Project lifecycle and ownership

## Archive and restore decision

Project archive and restore are owner-only actions.

- A PM's Project workspace hydrates only estimates created by that signed-in user.
- The All project estimates library may be read by other PMs, but it opens estimates read-only.
- Archive and Restore are disabled when a server-backed project belongs to another user.
- The action handler repeats the ownership check before changing local state.
- The Supabase sync boundary rejects a record whose persisted owner differs from the signed-in user. It must never upsert that record under the viewer's `created_by` value.
- Existing RLS update policies remain the final database boundary: estimators may update only project rows they own.

Legacy browser-only projects created before owner IDs were cached remain manageable. They cannot be cross-user records because the cross-user library does not write those records into the personal workspace.
