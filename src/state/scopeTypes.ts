/** File workspaces that each keep their own scope. Scan, Plan and Duplicates share "cleanup". */
export type ScopeWorkspace = "cleanup";

/**
 * What a workspace works with.
 * - `all`: every authorised location. The backend lists files one scan (one location) at a time, so `folderId`
 *   is the location currently shown; null when none is indexed yet.
 * - `folder`: one authorised folder (picked with the native picker, nested folders included).
 */
export type WorkspaceScope = { kind: "all"; folderId: string | null } | { kind: "folder"; folderId: string };
