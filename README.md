# Befragungen add-on

The survey tool of DigiSucht (Los 6, section 3.6 of delphi's tender) as an ORISO add-on
(contract `oriso-addon/v1`, ADR-034). Runs behind the [AddonService](https://github.com/BITS-GmbH/ORISO-AddonService).

Two uses, agreed with delphi on 2026-12-08:

1. **Questionnaires in counselling.** Global admins maintain a small set of questionnaires
   (currently three). A counsellor releases one to a client, the client fills it in, the
   counsellor reads the answers. Global admins see the results and export them.
2. **Evaluations.** Global admins build a survey of their own, address it to clients and/or
   counsellors for a period, optionally filtered (Träger, agency, later postcode), and export the
   answers.

| Who | Where (slot) | What |
|---|---|---|
| Client | own page (`asker.navigation`) | Released questionnaires and evaluations addressed to them: fill in page by page, drafts saved on the way, review, send; earlier answers read only |
| Counsellor | own page (`consultant.navigation`) | Evaluations addressed to counsellors |
| Counsellor | case view (`consultant.session`), client profile (`consultant.asker-profile`) | Release a questionnaire or withdraw an unfinished release, follow its state, read submitted answers; preview without saving |
| Global admin | ORISO-Admin (`admin.navigation`, `admin.page` on older hosts) | Editor for questionnaires and evaluations (pages, question types, conditions, audience, period), publish and close, results per question, CSV export |

## The questionnaire model (`src/survey.mjs`, shared with the UI)

- Pages with questions. Types: short text, long text, single choice (radio buttons), dropdown,
  multiple choice (checkboxes), matrix (several statements on one scale, one answer per row),
  number (optional range), slider (range with labelled ends; unanswered until moved), date, and
  an info text without answer.
- Choice options can have a free text field ("Sonstiges: …", stored as `<question>.<option>`);
  an option of a multiple choice can be exclusive ("none of these" stands alone).
- Questions and pages can depend on earlier answers: "show only if question X has one of these
  options" (for a matrix: in row R), or a comparison for numbers and sliders (`=`, `≠`, `<`, `≤`,
  `>`, `≥`). Up to five conditions must all hold. A condition holds only when question X is itself
  shown; answers to hidden questions are dropped.
- For statistics each question, matrix row and multiple-choice option can have a variable name,
  each option a code, a multiple choice its codes for selected / not selected, and the
  questionnaire missing-value codes per kind of answer, a file name and a separator.
- A closing text (`outro`) is shown after sending.
- Required questions are checked per page and again on submit (server side).
- Definitions are versioned. A draft is changed in place; once a questionnaire was handed out,
  each changed save becomes a new revision. Responses keep the revision they started with, the
  export has a column for every question of every revision.

## How it works

- The AddonService forwards `/service/addons/befragungen/api/**` to `/api/**` with its own
  short-lived token, verified against the AddonService JWKS (`src/auth.mjs`).
- **Global admin** = `adminLevel: "platform"` in the AddonService token. The editor is a platform
  admin page (`"admin": "platform"`): the AddonService lists it for SuperAdmins once the add-on is
  on globally. Older AddonServices send no `adminLevel`; then a `tenant-admin` in the platform
  tenant (`tenantId` 0, `GLOBAL_TENANT_ID`) counts, and the add-on must have a mode other than
  `OFF` for tenant 0 (e.g. `ON_HIDDEN`). Träger admins get 403 and do not see the app.
- API
  - Participants: `GET /api/me`, `GET`/`PUT /api/me/{key}` (draft), `POST /api/me/{key}/submit`,
    `POST /api/me/{key}/decline` (evaluations). Keys: `a-<assignment>` for released
    questionnaires, `e-<questionnaire>` for evaluations.
  - Counsellors (session context, `askerId` verified by the AddonService): `GET /api/case`,
    `POST /api/case/assignments`, `GET`/`DELETE /api/case/assignments/{id}`,
    `GET /api/case/preview/{questionnaire}`.
  - Global admins: `GET`/`POST /api/admin/questionnaires`, `GET`/`PUT`/`DELETE …/{id}`,
    `POST …/{id}/status` (`active`, `closed`), `GET …/{id}/results`, `GET …/{id}/export` (CSV; `?format=codes` for variables and codes).
- Counsellors see answers only once submitted; a draft is the client's. A submitted questionnaire
  stays, an unfinished release can be withdrawn. The same questionnaire can be released again
  later (e.g. to repeat it).
- Evaluations are not pushed: the add-on decides on each `/visibility` call whether a running
  evaluation matches the person, and the menu entry appears with a "new" badge. Agency filters ask
  the host API `/context` (cached for a minute).
- Host capabilities (calls never fail the user's action): release → audit and important
  notification to the client; submitted → audit and notification to the counsellors; withdrawn,
  published, closed, exported → audit. Before a new release the Träger's DPA gate is checked.
- Export: CSV (UTF-8 BOM), one row per submitted response with role, Träger, agencies, user id and
  release id. Two forms: with question and answer texts (semicolons, for Excel), or with variable
  names and codes (`?format=codes`): one column per single choice (option code, its free text in
  an own column), per multiple-choice option (selected / not selected code, or its free text), per
  matrix row (code of the column) and per other question; not shown or not answered gives the
  missing code. File name and separator as set in the questionnaire. **Not anonymised yet**: delphi
  decides what the export may contain. Free text that could start a formula is prefixed with `'`.
- Presets (`src/presets`): questionnaires the add-on brings along are created and published once
  at start (table `presets`); admins change or close them like any other, a deleted one does not
  come back. Now: the DigiSucht *Elternfragebogen* with the variable names and codes of delphi's
  specification.
- Deletion: `user.deleted` removes everything a person answered or was given; deleted
  counsellors and admins are replaced in `released_by` / `created_by`.
- Data: MariaDB, own schema `befragungen` in the platform's MariaDB (created by a job in the infra,
  like the other add-ons). The service applies the numbered SQL migrations in `src/db/migrations`
  at start, under a named lock (same scheme as the Beratungstools add-on).
- UI: `ui/entry.js` routes by slot to `participant.js`, `case.js`, `admin.js`; `runner.js` fills
  in a questionnaire and lists answers. No build step, React from the host
  (`globalThis.__ORISO_ADDON_SHARED__`), colours from the Träger's `--m3-*` tokens.

## Open

- **Registration data** (postcode, age, gender, topic, relation): stored in the core's session,
  but `/users/addon-context` does not offer it yet. `src/audience.mjs` reads `postcode` and
  `registration` per session from `/context` once the core adds them; the postcode filter matches
  nobody until then.
- **Push for evaluations** (e-mail or push to everyone in the audience): the host API only
  notifies the token's user, a session's client or its counsellors. Needs a host API extension.
- **Reminders** for unfinished questionnaires: same limitation, needs a host-side trigger.
- **Anonymisation of the export** and which metadata it may hold: delphi.
- **Permission per admin level** for evaluations (tender): today only global admins.
- *Einstiegsbefragung* and *Nachbefragung* from delphi: need per-option follow-up questions (one
  row per substance chosen before), the last seven days with dates and computed amounts, and
  registration data (affected person or relative, problems, gender) for their conditions; the
  Nachbefragung also e-mail invitations with a reminder, the tools a client was given and consent
  for the counsellor to see the answers.
- Exporting unfinished questionnaires, which delphi's specification asks for: the participants
  are told their answers count once sent, so this needs a decision first.

## Development

```sh
npm install
npm run db:up     # MariaDB on localhost:3308 (compose.yaml): befragungen and befragungen_test
npm test          # Node 24, against befragungen_test (TEST_DATABASE_URL)
npm run preview   # http://localhost:5180: real backend on befragungen with example questionnaires;
                  # switch between counsellor + client, counsellor evaluation and global admin
```

| Variable | Default | |
|---|---|---|
| `ADDONSERVICE_URL` | `http://addonservice:8090` | JWKS and host API |
| `DATABASE_URL` | (required) | `mariadb://user:password@host:3306/befragungen` |
| `GLOBAL_TENANT_ID` | `0` | Tenant whose `tenant-admin`s are global admins |
| `PORT` | `8080` | |

Images: `harbor.mybits.dev/digisucht/addon-befragungen:<version>-<sha>`, built on every push to
`main` and `feat/**`.
