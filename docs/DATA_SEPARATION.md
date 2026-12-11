# Data separation: the route list for the two-account check

Every route below that can name an object (an id in the path) or return a list reads the owner from the **verified sign-in token only**, never from the path, query or body. The owner is an internal id (`identities` maps the provider's subject to it). Every database statement on a person's data is scoped by `userId = ?` bound to that value. The following source-level inventory must be checked against the deployed Worker before claiming a production isolation test.

`worker/test/separation.test.ts` runs the whole check automatically (person A stores data; person B tries every route with A's real ids). `worker/test/node/separation.test.ts` keeps this table honest: it fails when a route is added, removed or moved without this file changing, and when any statement on `records`, `user_seq`, `identities` or `feedback_reports` lacks the owner filter (the admin console's, behind its gate, excepted).

## Worker routes (`worker/src/index.ts`)

The owner is set once, in the middleware at line 153 (`c.set('userId', userId)`, line 160), from the verified token. No route reads an owner from anywhere else.

| Method and path | Route at line | Ownership check at line | What the check is |
|---|---|---|---|
| `GET /api/v1/health` | 94 | none, on purpose | No person's data; booleans and the allowed origin only. |
| `POST /api/analytics/events` | 127 | none, on purpose | No person's data: events carry no account id and are stored without one (`analytics_events` has no owner column). Open to visitors, from the app's own address only. |
| `POST /api/feedback` | 169 | 176 | The report is stored under the owner (`VALUES (?, ?, ...`, owner bound at 185); the daily count is `WHERE userId = ?`. |
| `GET /api/feedback/mine` | 192 | 194 | `WHERE userId = ?`. The admin's note is left out. |
| `GET /api/me/admin` | 204 | the sign-in itself | Answers only whether the person signed in may open the admin console (their verified sign-in subject is in `ADMIN_SUBJECTS`). Names no one else and reads no data. |
| `GET /api/admin/analytics` | 240 | admins only, gate at 207 | Analytics carry no owner. Only sign-in subjects in `ADMIN_SUBJECTS` (set at deploy) pass the gate. |
| `GET /api/admin/health` | 246 | admins only, gate at 207 | Web vitals and errors from the same owner-less events. Names no one. |
| `GET /api/admin/feedback` | 252 | admins only, gate at 207 | Every report, on purpose: this is the QA inbox. |
| `PATCH /api/admin/feedback/:id` | 271 | admins only, gate at 207 | Changes status, severity and the admin's note only. |
| `GET /api/sync/pull` | 296 | 301 | `WHERE userId = ? AND seq > ?`, owner bound at 302. |
| `GET /api/me/export` | 318 | 360 | Every page is `WHERE userId = ? AND deleted = 0 AND seq > ?` (`exportPage`), owner bound at 319; the reports are `WHERE userId = ?` (322). |
| `DELETE /api/me` | 363 | 366 | Four deletes, each `WHERE userId = ?` (records, counters, sign-in mapping, reports). |
| `GET /api/:entity/:id` | 377 | 381 | `WHERE userId = ? AND entity = ? AND id = ? AND deleted = 0`. Someone else's id answers 404, the same as an id that does not exist. |
| `PUT /api/:entity/:id` | 433 | 397 | The read (`currentRow`) is `WHERE userId = ? AND entity = ? AND id = ?`. |
| | | 470 | The update is `WHERE userId = ? AND entity = ? AND id = ? AND version = ?`. |
| | | 475 | The insert is keyed `(userId, entity, id)`: the same id under another person is a different row. |
| `DELETE /api/:entity/:id` | 504 | 521 | `WHERE userId = ? AND entity = ? AND id = ? AND deleted = 0 AND version = ?`. Deleting an id you do not own changes nothing and still answers 204. |

Choices worth knowing about:
- The same record id may exist under two people. Ids are chosen by the app, so they are only unique per person; a stranger cannot collide with or overwrite yours.
- A record that points at another record (an event's linked task) stores only the id. Reading it is scoped by owner again, so a forged link reads as "not found" instead of leaking anything.
- Unknown paths and unknown resources answer 404 before any query.

## Legacy Express routes (`server/`), not part of the Cloudflare deploy

All five record routers (`tasks`, `events`, `budgets` and `budget`, `transactions`, `debts`) share `server/routes/createCrudRouter.js`, which passes `req.user.id` from `requireAuth` to the service on every call (lines 12, 20, 30, 40, 50, 59). The scoping is in `server/repositories/entityRepository.js`: list at 104 and 107, get at 113 and 118, replace at 150 and 172, update at 186 and 205, remove at 213 and 218. `ai`, `billing` and `auth/me` take no object id. This server is replaced by the Worker and is kept only until the app is connected to it.

## The manual two-account check (dedicated disposable QA accounts only)

Never use actual personal accounts for this destructive test. On two dedicated, disposable QA accounts, do this from the browser console on `https://gylio.app` while signed in. Paste this helper once per window (it uses the signed-in session; it is not tested against a live Clerk session yet, so if `window.Clerk` is missing, tell me what the console prints):

```js
const api = async (method, path, body) => {
  const token = await window.Clerk.session.getToken();
  const res = await fetch(path, { method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  return [res.status, await res.text()];
};
```

1. Window 1, signed in as person A: `await api('PUT', '/api/tasks/two-acct-1', { title: 'A private plan' })` answers `201`.
2. Window 2 (private window), signed in as person B (a different account; the same email through a different sign-in method counts as a different person):
   - `await api('GET', '/api/tasks/two-acct-1')` answers `404`.
   - `await api('GET', '/api/sync/pull?since=0')` and `await api('GET', '/api/me/export')` show no records.
   - `await api('PUT', '/api/tasks/two-acct-1', { title: 'B text' })` answers `201`: it makes B's own record with the same id.
   - `await api('DELETE', '/api/tasks/two-acct-1')` answers `204` and deletes only B's record.
3. Window 1 again: `await api('GET', '/api/tasks/two-acct-1')` still shows `A private plan`, and `await api('GET', '/api/me/export')` lists it.
4. Clean up **only after confirming both accounts are disposable QA accounts**: in each window, `await api('DELETE', '/api/me')` answers `204` and erases that person's data and sign-in mapping.
