# Step 1: http:// → https:// redirect

Reported: every plain `http://` URL on posfincapital.com returned HTTP 500
instead of redirecting, breaking `http://posfincapital.com/apply` (a live
Meta-form thank-you target).

## Finding (verified live, 2026-12-04)

```
curl -sI http://posfincapital.com/apply
HTTP/1.0 308 Permanent Redirect
Location: https://posfincapital.com/apply
```

Every path tested (`/`, `/apply`, `/bank-bridge`, `/equitable-charges`,
`/privacy.html`, `/speed-desk`, `/fact-find`, `/thank-you.html`) now returns a
`308` to its `https://` equivalent, and the `https://` version returns `200`.

This redirect is **not** configured anywhere in this repo — there is no
`vercel.json` rule for it, and no middleware/serverless code touches the
request protocol. It is Vercel's automatic platform-level HTTP→HTTPS upgrade
for custom domains, which only works once the domain's SSL certificate is
correctly issued and attached. That is a **Vercel dashboard / domain-level
setting**, not something fixable in this repository.

**If this regresses again**, the fix is in the Vercel dashboard, not the
codebase: Project → Settings → Domains → posfincapital.com → check the SSL
certificate status (re-issue if it shows an error) and confirm the domain is
not stuck in a "Pending"/misconfigured DNS state. No code or `vercel.json`
change is required or possible for this behaviour.

Re-verified again just before merge/deploy at the end of this PR (see final
report for curl output).
