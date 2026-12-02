---
name: new-api-action
description: Adds or changes an action in the Google Apps Script doPost handler and the matching frontend call. Use when a feature needs new data, a new write operation, or a changed response from Code.gs.
---

# Add or change an API action

## Backend (Code.gs)
1. Read the auth section of `doPost` and one existing action of the same kind to copy its shape.
2. Add the branch after authentication: `if (req.action === "yourAction") { ... }`.
3. Permission: use `caller.role`, `LEADERSHIP_ROLES`, `isExecutiveRole`, and task ownership. Return `permission_denied_*` codes.
4. Validate input: required fields, max length, allowed status values, links through `isSafeHttpUrl`.
5. Write actions: take the script lock with `waitLock(10000)`, release in `finally`, return `server_busy_try_again` if the lock fails.
6. Sheets: find columns by header (`findHeaderIndex`), add rows with `appendRowSafely`, reset `_cachedMembers` after Member writes.
7. Email (if needed): `safeSendEmail` + `logEmailDelivery`, escape all values.
8. Return `jsonOut({ status: "success", ... })` or `{ status: "error", msg: "snake_case_code" }`.

## Frontend (app.js, sections 15 and 16)
1. Send POST with `Content-Type: text/plain;charset=utf-8` and `idToken`, like existing calls.
2. Use the optimistic pattern: update state and UI, send in background, roll back and show a Thai message on error.
3. Add Thai text for each new error code where other codes are handled.

## Finish
- Check syntax (temp `.js` copy for Code.gs).
- List the permission matrix you implemented (role vs allowed) in the report so the user can confirm it.
- Remind the user: Code.gs changes need a redeploy before the frontend can use them.
