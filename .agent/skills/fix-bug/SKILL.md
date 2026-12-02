---
name: fix-bug
description: Finds the root cause of a bug in the MobiLib workspace and applies the smallest safe fix. Use when the user reports something broken, wrong data, an error message, a failed login, a sync problem, or unexpected behavior.
---

# Fix a bug

## Steps
1. Get the facts: what the user did, what they expected, what happened, which role, which device. If an error code like `permission_denied_*` appears, search for it in `Code.gs`.
2. Trace the path: UI event in `app.js` (section 16) -> state change -> API call (section 15) -> branch in `doPost` -> sheet read or write -> response -> render.
3. Name the root cause with the exact file and function. Do not edit until you can explain why the bug happens. If code alone cannot show it, say what extra information is needed (for example Apps Script execution logs).
4. Apply the smallest fix. No refactor, no renaming, no style cleanup in the same change.
5. Search for the same pattern elsewhere (`grep`). Fix siblings only if clearly the same bug; otherwise list them in the report.
6. Check: syntax check, then walk through the failing case and one normal case by reading the code. Say clearly if you did not run it in a browser.
7. Report: cause, fix, how checked, whether the backend must be redeployed, related risks found.

## Common causes in this project
- Header name mismatch in the sheet (columns are found by header aliases).
- Status string typo (exact strings are in `data-contract.md`).
- Lock timeout returning `server_busy_try_again`.
- Date handled as a `Date` object instead of a `YYYY-MM-DD` string, or a UTC shift.
- Old cached file in the PWA after changing the `sw.js` cache list.
- Frontend role list and backend role list out of sync.
