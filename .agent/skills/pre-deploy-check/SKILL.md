---
name: pre-deploy-check
description: Runs a pre-release checklist for the MobiLib workspace without deploying. Use when the user says they are about to deploy, push, release, or asks if the code is ready.
---

# Pre-deploy check (never deploys)

Run these and report pass or fail for each. Do not run deploy.cmd, clasp push, or git push.

1. Syntax: `node --check app.js`, `node --check sw.js`, and `Code.gs` via a temp `.js` copy.
2. Leftovers: search changed files for `console.log`, `debugger`, `TODO`, `FIXME`.
3. Secrets and identity: search for tokens, private keys, passwords, and new `@gmail.com` mappings. List any found.
4. Repeated values in sync: `API_URL` (app.js, login.html), `GOOGLE_CLIENT_ID` (app.js, login.html, Code.gs), deployment id in deploy.cmd, and `C_LEVEL_ROLES` vs `LEADERSHIP_ROLES`.
5. Safety: in changed code, every dynamic value in `innerHTML` uses `escapeHtml`, links use `safeUrl`.
6. UI rules: no emoji in new UI text, `dark:` variants present, Thai text.
7. PWA: new static files are in `ASSETS_TO_CACHE`; `CACHE_NAME` bumped if the list changed.
8. Line endings: `app.js`, `index.html`, `package.json` still CRLF; other files LF. Count bytes with a script; `grep` is unreliable here.
9. `git status`: list changed files and any file that should not be committed (`Code.gs` and `.clasp.json` must stay ignored).
10. Docs: MANUAL.md updated if user-visible behavior changed.

## Output
A Thai table: item, result (pass, fail, not checked), note. Then say whether Code.gs changed (needs `deploy.cmd` or `push-gas.cmd` plus a deployment update). The user decides when to deploy.
