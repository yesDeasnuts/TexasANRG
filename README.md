# TexasARNG.com — Units, Badges, Awards & Personnel Assignment System

A dark, professional personnel-administration application for the Texas Army National Guard
roleplay platform. Units, badges, awards and assignments are **real database entities** — the
admin panel is the only thing anyone needs to touch to add more.

Also includes: Google sign-in alongside password login, a Sonoran-CAD-style dispatch board (unit
status board + active calls), and a real-time radio system with WebRTC push-to-talk voice.

```
texasarng/
├── server/          Express + SQLite REST API (RBAC, audit log, image uploads)
│   ├── src/
│   │   ├── schema.sql          full relational schema
│   │   ├── seed.js             bootstrap units / badges / awards / roles / demo users
│   │   ├── lib/permissions.js  canonical permission catalogue
│   │   └── routes/             auth, users, units, badges, awards, assignments, admin
│   ├── scripts/generate-placeholders.js
│   └── test/e2e.js             43-check end-to-end verification
└── client/          React + Vite SPA
```

## Getting started

```bash
npm run install:all      # installs server + client deps
npm run seed             # creates data/texasarng.db and loads the catalogues
npm --prefix server run  seed        # (same thing, if you prefer)
node server/scripts/generate-placeholders.js   # optional placeholder artwork

npm run dev              # API on :4000, Vite dev server on :5173
```

For a single-process production run:

```bash
npm run build            # builds the SPA into client/dist
npm start                # Express serves the API *and* the built SPA on :4000
```

### Seeded account

Only one bootstrap administrator is seeded — no fake roster of demo soldiers. Everyone else is
added for real by an admin, via Users → Add User (or self-registers with Google, landing as a
plain Member with no unit until an admin assigns one).

| Login      | Password       | Role          |
|------------|----------------|---------------|
| `jdavis`   | `Admin!2345`   | Administrator |

Change this before going anywhere near production, and set `JWT_SECRET`.

### Environment

Copy `server/.env.example` to `server/.env`:

| Variable            | Default                | Purpose                               |
|---------------------|------------------------|---------------------------------------|
| `PORT`              | `4000`                 | API port                              |
| `JWT_SECRET`        | dev placeholder        | **Set this in production**            |
| `JWT_EXPIRES`       | `12h`                  | Session lifetime                      |
| `DB_FILE`           | `server/data/…​.db`     | SQLite database location              |
| `UPLOAD_DIR`        | `server/uploads`       | Where badge/award/unit images land    |
| `MAX_UPLOAD_BYTES`  | `2097152` (2 MB)       | Upload size limit                     |
| `CORS_ORIGIN`       | reflect request origin | Lock down in production               |
| `GOOGLE_CLIENT_ID`  | unset                  | Enables "Sign in with Google". Also set `VITE_GOOGLE_CLIENT_ID` (same value) in `client/.env` — without both, the Google button is simply hidden and password login still works. |
| `TURN_SERVER_URL` / `_USERNAME` / `_CREDENTIAL` | unset | Radio push-to-talk uses public STUN only by default (works for most direct connections, no relay for strict NATs). Set these to add a TURN relay. |

### Google sign-in, radio and CAD

- **Google sign-in** — `POST /api/auth/google` verifies the Google ID token server-side and either links it to
  an existing account (matching verified email) or self-registers a new `Member` with no unit (an admin assigns
  rank/unit/callsign afterward, same as any other roster addition). Create credentials at
  [console.cloud.google.com/apis/credentials](https://console.cloud.google.com/apis/credentials).
- **Radio** (`/radio`) — channels are seeded `radio_channels` rows. Joining opens a WebSocket
  (`server/src/lib/realtime.js`) for presence and WebRTC signaling; push-to-talk (button or hold Space) unmutes
  the mic and transmits peer-to-peer audio to everyone else on the channel.
- **CAD / MDT** (`/cad`) — a Sonoran-CAD-style board: a unit status board (10-8/10-6/10-7/10-11/10-23/10-97/10-100,
  self-service) and an active-calls board (`cad_calls`/`cad_call_units`) with live updates over the same WebSocket
  layer. Creating/closing calls and assigning other units needs `manage_cad`; anyone with `view_cad` can self-attach
  and update their own status.

## Data model

```
users ──┬── primary_unit_id ──► units
        ├── role_id ──► roles ──► role_permissions ──► permissions
        ├── user_badges ──► badges          (many-to-many, UNIQUE(user,badge))
        ├── user_awards ──► awards          (many-to-many, ordered, repeat-aware)
        └── unit_command ──► units          (command appointments)

audit_logs — actor, target, action, entity, item, timestamp, notes
```

* **Soft delete everywhere.** `DELETE /api/units/:id`, `/api/badges/:id` and `/api/awards/:id`
  set `active = 0` and report how many records still reference the row. Nothing referenced is
  ever destroyed.
* **Duplicate protection.** `user_badges` has a `UNIQUE(user_id, badge_id)` constraint. Awards
  use a database trigger that blocks repeats unless the award's `allow_multiple` flag is set
  (oak-leaf-cluster style awards), so no code path — API or direct SQL — can create a duplicate.
* **Award order.** `user_awards.sort_order` lets administrators arrange awards in order of
  precedence; the profile renders them in that order.

## Permissions

Defined once in `server/src/lib/permissions.js` and enforced by `requirePermission()` on every
route:

```
view_units  manage_units  assign_units
view_badges manage_badges assign_badges
view_awards manage_awards assign_awards
view_user_awards  remove_user_awards
view_personnel    manage_personnel
manage_roles  view_audit_logs  manage_settings  view_cad  view_radio  manage_announcements
```

The frontend hides navigation and buttons using the same keys, but **that is cosmetic only** —
the API re-checks every request, and the e2e suite asserts that a Member account receives `403`
on assign, create and delete operations even though the UI never offers them.

## The assignment workflow

`POST /api/assignments` is the single entry point behind the "Assign to User" panel:

```json
{ "user_id": 5, "type": "badge" | "award" | "unit", "item_id": 12, "notes": "Class 04-26" }
```

One request: validates the permission, checks for duplicates, writes the assignment, writes the
audit-log row **in the same transaction**, and returns the user's complete refreshed badge/award/
unit state so the panel and profile update without a page reload.

```
Admin → Awards & Badges → select user → Badge/Award/Unit → select item → ASSIGN
      → DB row + audit entry → profile, directory, unit roster and CAD context all reflect it
```

## Images

Badge, award and unit artwork is uploaded through the admin panel. Uploads are validated by MIME
type (PNG, WebP, SVG, JPEG), capped at 2 MB, and raster images are normalised to a 512×512
transparent-safe WebP so every badge renders at a consistent size. Filenames are randomised and
the path is stored on the database row.

`server/scripts/generate-placeholders.js` draws simple original SVG marks for everything in the
catalogue so the UI has consistent artwork out of the box. Nothing is downloaded or scraped —
replace them with official imagery through the upload control when you have it.

## Extending it

Adding a unit, badge, award, role or permission grant is an admin-panel action, not a code change:

* **New unit** → Units → Manage Units → Add Unit
* **New badge / award** → Awards & Badges → Add Badge / Add Award (pick a type or category)
* **New role** → Roles & Permissions
* **New badge type or award category** → add the string to the `categories` array in
  `server/src/routes/badges.js` / `awards.js` and the matching list in the client. The
  catalogue router itself (`routes/catalog.js`) is generic — calling `makeCatalogRouter()` again
  gives you a whole new catalogue (qualifications, ribbons, personnel categories) with CRUD,
  search, filtering, image upload, soft delete and audit logging already wired.

## Verification

```bash
npm --prefix server run test:e2e
```

Boots against a running API and asserts 43 behaviours: authentication, catalogue loading, search
and filters, badge/award/unit assignment, duplicate rejection, repeat-award allowance, permission
denial for non-admins, profile/directory/roster propagation, audit-log contents, removal, soft
delete and runtime extensibility.
