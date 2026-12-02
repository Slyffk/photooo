---
name: add-feature
description: Adds a new feature or screen change to the MobiLib workspace across frontend and Apps Script backend. Use when the user asks to add, build, or extend something visible in the app, such as a new button, filter, field, menu section, or report.
---

# Add a feature

## Steps
1. Restate the goal in one or two Thai sentences. If role permissions, deletion, or sheet structure are unclear, ask one question. Otherwise state assumptions and continue.
2. Locate the code. Search `app.js` for the matching section (Menu 1-4, drawer and modals, API integration) and read only that part. Read the related `doPost` branch if data changes.
3. Decide with this tree:
   - Display only, data already loaded: change `app.js` and maybe `index.html` or `style.css`. No backend redeploy.
   - New or changed data: use the `new-api-action` skill, and follow `data-contract.md` for the field checklist.
   - New permission or visibility: stop and explain the risk first (see `security-rbac.md`).
4. Write a short plan: files to change, backend change yes or no.
5. Implement backend first, then frontend. Keep edits small and in the existing style.
6. Check: `node --check app.js`; for `Code.gs` check a temp `.js` copy. Re-read your own diff for escaping, dark mode, mobile layout, Thai text, and no emoji.
7. If users see the change, update the affected section of MANUAL.md (it says version 2.0 while the app says 4.0, so edit only what you changed).
8. Report using the format in GEMINI.md. Do not deploy.

## Done means
No syntax errors, no unescaped dynamic output, dark mode works, permissions checked in the backend, report written.
