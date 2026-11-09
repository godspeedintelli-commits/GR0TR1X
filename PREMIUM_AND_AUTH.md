# Access control: Premium features and sign-in

This file is the operating manual for two things that are currently **open for
testing** and intended to become **restricted later**:

1. Premium surfaces — `Settings`, `Agent Studio`, `Agent Universe`, `Simulation Studio`
2. Sign-in and account creation — currently bypassed by per-browser guest accounts

Read this before deploying a public instance.

---

## 1. Where the switches live

Both behaviours are environment flags read on the server, plus one per-user
column for the plan.

| Concern | Switch | Current value | Effect |
| --- | --- | --- | --- |
| Premium enforcement | `PREMIUM_TEST_MODE` | `1` (test access) | `1` = everything open. `0` = gate enforced by `users.plan`. |
| Sign-in requirement | `OPEN_MODE` | `1` (open) | `1` = auto guest workspace, sign-in dormant and `/login` redirects home. `0` = sign-in required. |

The variables live in `.env`:

```env
OPEN_MODE=1
PREMIUM_TEST_MODE=1
```

Important defaults in code:

- `PREMIUM_TEST_MODE` is considered **on** unless it is exactly `"0"`
  (`src/lib/premium.ts` → `isPremiumTestMode()`).
- `OPEN_MODE` is considered **on** unless it is exactly `"0"`
  (`src/lib/auth.ts` → `OPEN_MODE`).

So a fresh clone is fully usable with no setup. Both flags must be set
deliberately to turn protection on.

---

## 2. Premium features

### What is gated

Define or change gated surfaces in `src/lib/premium.ts`:

```ts
export const PREMIUM_FEATURES: PremiumFeature[] = [
  { key: "settings",      name: "Settings",      route: "/settings",      ... },
  { key: "agentStudio",   name: "Agent Studio",  route: "/agents/studio", ... },
  { key: "agentUniverse", name: "Agent Universe", route: "/agents",       ... },
  { key: "simulationStudio", name: "Simulation Studio", route: "/sim",      ... },
];
```

Each user has a plan column: `users.plan` (`'free'` by default, `'premium'` when paid).

### How the gate works

- `resolvePremiumAccess(plan, key)` returns `{ locked, testAccess, reason, ... }`.
- The server exposes the resolved map at `GET /api/gx?resource=premium`.
- The client wrapper `src/components/PremiumGate.tsx` fetches that map and either
  renders the page or an upgrade panel. It is already applied to:
  - `src/app/settings/page.tsx`
  - `src/app/agents/studio/page.tsx`
  - `src/app/agents/page.tsx`
  - `src/app/sim/page.tsx` (Simulation Studio)
- Navigation items stay visible in the sidebar so the surfaces can be discovered;
  the page itself shows the upgrade panel.

### To enforce the gate in production

1. Set the environment flag:

   ```env
   PREMIUM_TEST_MODE=0
   ```

2. Restart the app (`npm run build && npm start`, or restart the platform runtime).

3. Grant premium to a specific account:

   ```sql
   UPDATE users SET plan = 'premium' WHERE email = 'you@example.com';
   ```

   List plans:

   ```sql
   SELECT email, plan, created_at FROM users ORDER BY created_at DESC;
   ```

4. Verify:

   - As a free user, `/settings`, `/agents` and `/agents/studio` show the upgrade panel.
   - After the `UPDATE`, reload — the same pages render normally.
   - The free user's other environments (Absorb, Brainstorm, Forge, Review,
     Assessment Lab, Transfer Lab, Simulation Studio, Goals, Missions, Vault,
     Portfolio) keep working.

### Previewing the locked state

**Settings itself is not premium.** It was removed from `PREMIUM_FEATURES` because
AI provider and model configuration must be available to every user, including guests.
The premium list is now `agentStudio`, `agentUniverse`, `simulationStudio`.

Settings → **Access & premium** has a "Preview the locked state" toggle. It only
affects your browser (`localStorage: gr0tr1x_force_locked`) and lets you check the
upgrade UI. **While `PREMIUM_TEST_MODE=1` the toggle is disabled and the client gate
ignores it** — test mode can never be locked, so testing is never blocked by a
paywall. The preview only works once enforcement is on (`PREMIUM_TEST_MODE=0`).

### Adding a new premium feature

1. Add an entry to `PREMIUM_FEATURES` in `src/lib/premium.ts` (unique `key`, route, copy).
2. Wrap the page in the gate:

   ```tsx
   import PremiumGate from "@/components/PremiumGate";

   export default function Page() {
     return <PremiumGate feature="yourFeatureKey">{/* page */}</PremiumGate>;
   }
   ```

3. If the feature has server routes, guard them as well — client gating is UX, not
   security:

   ```ts
   const access = resolvePremiumAccess(ctx.user.plan, "yourFeatureKey");
   if (access.locked) throw new HttpError(402, access.reason);
   ```

4. Document the change in this file.

### Before charging real money

The current model has no payment provider. To monetise, integrate a billing
provider (e.g. Stripe) that sets `users.plan = 'premium'` on successful
subscription, and reset it to `'free'` on cancellation or failed payment. Keep
the plan check server-side; never trust a client-supplied plan.

---

## 3. Sign-in and account creation

### Current behaviour (open for testing)

- `GET /api/auth` and every `/api/gx` request resolve the user automatically.
- If there is no session, `ensureGuestUser()` creates one guest account per browser:

  - a stable `gr0tr1x_guest` cookie is issued
  - its value is SHA-256 hashed into the email `guest-<hash16>@local.test`
  - a normal row is created in `users`, with a `preferences` row
  - a normal session cookie (`gr0tr1x_session`) is issued

- Guest workspaces are isolated per browser, persist across reloads, and are
  clearly labelled "Guest workspace · saved on this device" in the sidebar.
- `/login` still works and still registers real accounts. Guests see a sign-in
  icon instead of sign-out.

### To require sign-in again

1. Set:

   ```env
   OPEN_MODE=0
   ```

2. Restart the app.

3. What changes immediately:

   - `/api/gx` returns `401 {"error":"Sign in to continue."}` without a session
   - `/api/auth` returns `{"user":null}` instead of provisioning a guest
   - the client (`src/lib/client.ts` → `api()`) redirects to `/login` on 401
   - `Shell` redirects to `/login` when no user is returned
   - the sidebar shows sign-out instead of the account prompt

4. Create a real account at `/login` (the "Create account" tab). Passwords are
   hashed with scrypt and a per-user salt; sessions are 30-day random tokens in
   the `auth_sessions` table with an httpOnly, sameSite=lax cookie.

### What happens to guest data when you switch

Guest accounts remain valid rows in `users`, but with `OPEN_MODE=0` nobody can
sign in to them (they have no usable password). Their data is not deleted.

Recommended, in order:

```sql
-- 1. Inspect what exists
SELECT email, plan, created_at FROM users WHERE email LIKE 'guest-%@local.test';

-- 2. If you want to keep a tester's work, give that row a real login:
UPDATE users
SET email = 'tester@example.com',
    display_name = 'Tester',
    password_hash = '<scrypt hash produced by hashPassword()>',
    plan = 'premium'
WHERE email = 'guest-XXXXXXXX@local.test';

-- 3. Otherwise remove guest workspaces (cascades to their sessions and data):
DELETE FROM users WHERE email LIKE 'guest-%@local.test';
```

The `password_hash` value must come from `hashPassword()` in `src/lib/auth.ts`
(format: `<saltHex>:<scryptHex>`). The easiest route is to register the account
first, then move the guest's rows across — or simply have testers re-register.

### Checklist before a public launch

- [ ] `OPEN_MODE=0`
- [ ] `PREMIUM_TEST_MODE=0`
- [ ] Strong passwords enforced (currently minimum 8 characters)
- [ ] HTTPS only (session cookies are already `secure` in production)
- [ ] `DELETE FROM users WHERE email LIKE 'guest-%@local.test'` if guest data must not persist
- [ ] Confirm `/api/gx` returns 401 when signed out
- [ ] Confirm premium pages show the upgrade panel on a `free` account
- [ ] Confirm a `premium` account can reach Settings, Agent Studio, Agent Universe and Simulation Studio
- [ ] Confirm a `free` account gets HTTP 402 from `/api/gx?resource=sim` and from Absorb's simulation experiments, while `brain` (shared memory import) and the three modules keep working
- [ ] Review `privacy` controls: export and delete must still work

---

## 4. Quick reference

| Task | Action |
| --- | --- |
| Test everything unlocked | `OPEN_MODE=1`, `PREMIUM_TEST_MODE=1` |
| Require sign-in | `OPEN_MODE=0` + restart |
| Enforce premium | `PREMIUM_TEST_MODE=0` + restart |
| Make someone premium | `UPDATE users SET plan='premium' WHERE email='…';` |
| See their plan | `SELECT email, plan FROM users;` |
| Preview the paywall | Settings → Access & premium → "Preview the locked state" |
| Remove guest workspaces | `DELETE FROM users WHERE email LIKE 'guest-%@local.test';` |

Relevant files:

```
src/lib/premium.ts              premium feature registry + access resolution
src/lib/auth.ts                 OPEN_MODE, guest provisioning, sessions, password hashing
src/components/PremiumGate.tsx   client-side gate + upgrade panel
src/app/api/auth/route.ts        register / login / logout / guest
src/app/api/gx/route.ts          authenticated dispatcher (401 when locked down)
src/app/settings/page.tsx        Settings (gated)
src/app/agents/page.tsx          Agent Universe (gated)
src/app/sim/page.tsx             Simulation Studio (gated; API also returns 402 when locked)
src/app/agents/studio/page.tsx   Agent Studio (gated)
```


---

## 5. Simulation Studio is premium (open while testing)

Simulation Studio is registered as the `simulationStudio` premium feature and is
enforced in **three** places, so hiding the page is never the only protection:

1. **Page** — `src/app/sim/page.tsx` is wrapped in `PremiumGate`.
2. **API** — `dispatch()` returns `402` for every `/api/gx?resource=sim…` call when
   `resolvePremiumAccess(plan, "simulationStudio").locked`.
3. **Absorb experiments** — `intuitiveExperiment()` runs a user's saved simulations,
   so it applies the same `402` guard.

While `PREMIUM_TEST_MODE=1` (the current default) none of this blocks anything.
The sidebar shows a small **PRO** tag next to every premium surface.

### What deliberately stays free

The **shared memory** (`resource=brain`) is *not* premium. Absorb, Brainstorm and
Forge can import any of the user's own sessions on the free plan; only building
simulations is gated. A free user can therefore still import a *simulation they
created earlier* into a lesson, thinking session or project as read-only context.

### Verifying enforcement locally

```bash
PREMIUM_TEST_MODE=0 npx next start -p 3100     # isolated instance
# free guest  -> /api/gx?resource=sim            => 402
# free guest  -> /api/gx?resource=brain          => 200
psql "$DATABASE_URL" -c "UPDATE users SET plan='premium' WHERE email='…';"
# same guest  -> /api/gx?resource=sim            => 200
```


## Personal agents in debates

Prebuilt-agent debates inside Absorb, Brainstorm and Forge do not require Premium.
Creating, editing or using **personally created agents** requires `users.plan =
'premium'`, except while the existing `PREMIUM_TEST_MODE` bypass is enabled. This is
checked in `src/lib/agent-runtime.ts` at creation and on every continued debate
execution, not just in the UI. Personal agents are private to their owning user;
a foreign ID returns 404. A disabled/deleted agent or revoked tool permission blocks
new turns without deleting the previous transcript. Existing premium switches and
sign-in behavior remain unchanged.

---

## 6. Dormant sign-in (current testing state)

Sign-in is **disabled but preserved**. `OPEN_MODE=1` (the default here):

- `/login` renders nothing itself — `src/app/login/page.tsx` is a server component that
  `redirect("/")`s while open mode is on.
- The former form is intact at `src/app/login/AuthForm.tsx` and is imported
  dynamically only when `OPEN_MODE=0`.
- `POST /api/auth` rejects `register`/`login` with **423** and `{"status":"login-dormant"}`
  so nothing can half-create an account; `logout`, `guest` and sessions still work.
- No client code redirects to `/login`. `/api/gx` 401s trigger a single guest
  re-provision and retry (`src/lib/client.ts`), so a cleared cookie self-heals.
- The sidebar hides account/sign-out affordances; Memory & Privacy offers "Release this
  device workspace" instead of "Sign out".

### To re-enable sign-in

1. Set `OPEN_MODE=0` in `.env` and restart. `/login` then loads `AuthForm`,
   register/login work again, and the shell redirects unauthenticated visitors there.
2. `AuthForm` needs no edits; it is the component that shipped before.

### Provider key storage note for multi-instance deployments

Set `APP_ENCRYPTION_KEY` (64 hex chars) — see `.env.example`. Without it, keys are
encrypted with `.gr0tr1x/master.key`, which must be shared or the deployment must use
one node; otherwise Settings will warn that keys need re-entering after a restart.
Set `ALLOW_PRIVATE_PROVIDER_HOSTS=1` only on a deployment you control, to permit
LAN-hosted OpenAI-compatible endpoints.
