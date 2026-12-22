# Befragungen add-on

The survey tool of DigiSucht (Los 6, section 3.6 of delphi's tender) as an ORISO add-on
(contract `oriso-addon/v1`, ADR-034). Runs behind the [AddonService](https://github.com/BITS-GmbH/ORISO-AddonService).

Two uses, agreed with delphi on 2026-12-08:

1. **Questionnaires in counselling.** Global admins maintain a small set of questionnaires
   (currently three). A counsellor releases one to a client, the client fills it in, the
   counsellor reads the answers. Global admins see the results and export them.
2. **Evaluations.** Global admins build a survey of their own, address it to clients and/or
   counsellors for a period, optionally filtered (Träger, agency, postcode of clients, and the
   criteria below), and export the answers. Träger admins can do the same
   for their own Träger where `TENANT_ADMINS` is on (off by default).

| Who | Where (slot) | What |
|---|---|---|
| Client | own page (`asker.navigation`) | Released questionnaires and evaluations addressed to them: fill in page by page, drafts saved on the way, review, send; earlier answers read only |
| Counsellor | own page (`consultant.navigation`) | Evaluations addressed to counsellors |
| Counsellor | case view (`consultant.session`), client profile (`consultant.asker-profile`) | Release a questionnaire or withdraw an unfinished release, follow its state, read submitted answers; preview without saving |
| Global admin | ORISO-Admin (`admin.navigation`, `admin.page` on older hosts), app `editor` | Editor for questionnaires and evaluations (pages, question types, conditions, audience, period), publish and close, results per question, CSV export |
| Träger admin, only with `TENANT_ADMINS=true` | ORISO-Admin (`admin.navigation`, `admin.page`), app `tenant-editor` | The same for evaluations of their own Träger; questionnaires for counselling stay with the global admins |

## The questionnaire model (`src/survey.mjs`, shared with the UI)

- Pages with questions. Types: short text, long text, single choice (radio buttons), dropdown,
  multiple choice (checkboxes, or as a drop-down list with check boxes; optional least and most
  options, the least also when not required, an exclusive option alone is enough), matrix
  (several statements on one scale, one answer per row), number (optional range, unit and
  decimals), slider (range with labelled ends; unanswered until moved), date, time (`HH:MM`),
  ranking (all options in an order; exported as one column per option with its place), and an
  info text without answer.
- Choice options can have a free text field ("Sonstiges: …", stored as `<question>.<option>`);
  an option of a multiple choice can be exclusive ("none of these" stands alone).
- Questions and pages can depend on earlier answers: "show only if question X has one of these
  options" (for a matrix: in row R), or a comparison for numbers and sliders (`=`, `≠`, `<`, `≤`,
  `>`, `≥`). Up to five conditions must all hold. A condition holds only when question X is itself
  shown; answers to hidden questions are dropped.
- For statistics each question, matrix row and multiple-choice option can have a variable name,
  each option a code, a multiple choice its codes for selected / not selected, and the
  questionnaire missing-value codes per kind of answer, a file name, a separator and a
  measurement point (`timepoint`, e.g. t0, t1: a column of both exports).
- A closing text (`outro`) is shown after sending; `closings` replace it when their condition holds
  (e.g. the thanks for agreeing to a second survey). A question can have text `variants` with a
  condition, e.g. worded for relatives; the first that holds replaces its text (and help, if given),
  the export keeps the main text. `privacyLink` shows a link to the platform's
  privacy policy (`/datenschutz` of the ORISO frontend, the Träger's text) under the introduction.
- Several numbers can add up to an extra export column (`total`): each row has a `weight`, the
  column holds the sum of value × weight, rounded to one decimal (the grams of pure alcohol per
  day in the *Einstiegsbefragung*).
- Pages the counsellor fills in at the release (`byCounsellor`, questionnaires for counselling
  only): e.g. "the client ended the counselling early" or "counselling for the person affected or
  a relative". They lead the questionnaire, the client never sees them, and later questions and
  pages can depend on their answers like on any other. The client cannot give or change those
  answers; they are stored with the release and become part of the response and the export.
- A multiple choice on such a page can be prefilled with the tools the client was given in the
  Beratungstools add-on (`prefill: "released-tools"`): options whose text is a tool's title (or
  whose code is its id) are chosen, also for withdrawn tools; the counsellor can change them.
- A choice on such a page can also be prefilled from the client's answers to an earlier
  questionnaire (`prefillFrom`: its id or preset key): options with a source `question=option` that
  those answers hold are chosen. Used are the newest release of it: the client's answers once sent
  and readable by the counsellor (`shareIf`), otherwise only the counsellor's answers of that release.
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
  `OFF` for tenant 0 (e.g. `ON_HIDDEN`).
- **Träger admin** = `adminLevel: "tenant"` (`tenant-admin`, `single-tenant-admin` of a Träger).
  Off by default: without `TENANT_ADMINS=true` they do not see the editor and the API answers 403.
  Evaluations a Träger already built stay and are managed by the global admins.
  The app `tenant-editor` (`"admin": "tenant"`) is listed for them where the add-on is on for the
  Träger. They build evaluations only; an evaluation they build belongs to their Träger
  (`owner_tenant_id`) and reaches only that Träger, whatever the audience says, also after a
  global admin changes it. They see, change, evaluate and export only their Träger's evaluations;
  global admins see all, marked with the Träger. Agency admins (`adminLevel: "agency"`) get 403.
- API
  - Participants: `GET /api/me`, `GET`/`PUT /api/me/{key}` (draft), `POST /api/me/{key}/submit`,
    `POST /api/me/{key}/decline` (evaluations). Keys: `a-<assignment>` for released
    questionnaires, `e-<questionnaire>` for evaluations.
  - Counsellors (session context, `askerId` verified by the AddonService): `GET /api/case`,
    `POST /api/case/assignments` (`answers`: the counsellor's pages), `GET`/`DELETE /api/case/assignments/{id}`,
    `POST /api/case/assignments/{id}/remind`, `GET /api/case/preview/{questionnaire}`,
    `GET /api/case/release/{questionnaire}` (the counsellor's pages and the client profile).
  - Global and Träger admins (`scope` in the list says which): `GET`/`POST /api/admin/questionnaires`, `GET`/`PUT`/`DELETE …/{id}`,
    `POST …/{id}/status` (`active`, `closed`), `GET …/{id}/results`, `GET …/{id}/export` (CSV; `?format=codes` for variables and codes).
- Counsellors see answers only once submitted; a draft is the client's. With `shareIf` (editor:
  "Einsicht der Beratung", e.g. a consent question at the end) they see them only when the client
  chose that answer; otherwise the case shows "Keine Einsicht freigegeben" and the notification has
  no answers button. The export holds them either way. A submitted questionnaire
  stays, an unfinished release can be withdrawn. The same questionnaire can be released again
  later (e.g. to repeat it). If the client has not sent it 7 days after the release, the
  counsellor can remind them once (button "Erinnern": important notification with the same
  button as the release, audit). With `remindAfterDays` in the questionnaire (editor: "Automatisch
  erinnern"; the *Nachbefragung* has 7) the add-on sends that one reminder itself
  (`src/schedule.mjs`): checked once an hour, sent between 8:00 and 20:00 German time with the
  add-on's own token, tried again for 7 days when it could not be delivered; releases older than
  that are left alone. The release form shows what the registration says the
  counselling is for as a hint.
- Evaluations are not pushed: the add-on decides on each `/visibility` call whether a running
  evaluation matches the person, and the menu entry appears with a "new" badge. Agency filters ask
  the host API `/context` (cached for a minute).
- Host capabilities (calls never fail the user's action): release → audit and important
  notification to the client with a button "Jetzt ausfüllen" (param `item`, the release); submitted →
  audit and notification to the counsellors with a button "Antworten ansehen" (param `assignment`);
  withdrawn, published, closed, exported → audit. A host without notification buttons answers 400;
  the notification then goes out once more without them. Before a new release the Träger's DPA
  gate is checked.
- Registration data: the manifest asks for `context: ["client.profile"]`. On a release the add-on
  reads the client profile of the case from the host (`/context?subject=asker`) and keeps it with
  the release; a client's own `/context` holds `registration` per session, which the postcode filter
  of evaluations uses and whose newest session is kept with an evaluation response. Kept are
  consulting type, topic, postcode, the codes for age and Bundesland, age in years, gender and
  counselling relation (no username, no display name); they go into the export. Counsellors have
  none, so a postcode filter never reaches them.
- Beratungstools (optional, `BERATUNGSTOOLS_URL`, e.g. `http://addon-beratungstools.addons.svc:8080`):
  for the release form the add-on reads `GET /internal/case/released-tools` of that add-on inside
  the cluster with its own token of the counsellor's request, like Beratungstools' `dokumentation`
  reader (ADR-034 has no add-on to add-on route yet). Beratungstools must list `befragungen` in its
  `TRUSTED_READERS`, and the NetworkPolicy must allow the connection. Without it nothing is
  prefilled.
- Location and history: the participant page (path `<key>`) and the case panel (paths
  `answers/<release>`, `preview/<questionnaire>`) keep their view in the browser URL and history
  when the host passes `location` and `navigateApp`; notification params open the view and become a
  path. Without them (older hosts, `consultant.asker-profile`, ORISO-Admin) the view is kept in state.
- Export: CSV, UTF-8 with BOM, or Windows-1252 ("ANSI", `?encoding=windows-1252`, choice next to
  the download buttons; characters it cannot hold become `?`), one row per submitted **or begun**
  response (`status` submitted / draft; delphi wants begun ones too, the participants are told so)
  with release, start and submit dates, role, Träger, agencies, user id,
  release id and, for clients, the registration data (consulting type, topic, topic id, postcode,
  age and Bundesland codes, age, gender, relation; coded: `consulting_type`, `topic`, `topic_id`,
  `postcode`, `age_code`, `state_code`, `age_years`, `gender`, `counselling_relation`). Two forms: with question and answer texts (semicolons, for Excel), or with variable
  names and codes (`?format=codes`): one column per single choice (option code, its free text in
  an own column), per multiple-choice option (selected / not selected code, or its free text), per
  matrix row (code of the column) and per other question; not shown or not answered gives the
  missing code. File name and separator as set in the questionnaire. As delphi decided on
  2026-12-17: all registration data and the user id (to link a client's questionnaires, e.g.
  *Einstiegsbefragung* and *Nachbefragung*), but no user name or e-mail address (the add-on keeps
  neither). A begun response has the registration data from its
  first save. Free text that could start a formula is prefixed with `'`.
- Presets (`src/presets`): questionnaires the add-on brings along are created and published once
  at start (table `presets`); admins change or close them like any other, a deleted one does not
  come back. A later change of the file updates the preset at start as a new revision, as long
  as no admin changed it (table `presets` keeps the definition it was last seeded with). Now: the
  DigiSucht *Elternfragebogen*, *Einstiegsbefragung* and *Nachbefragung (t1)* with the variable
  names and codes of delphi's specification; decisions where it leaves something open are marked
  "Decision" in the file. The *Nachbefragung* shows the counsellor its answers only with the
  client's consent (`einwilligung_datenweitergabe`, `shareIf`); the counsellor states at the release
  whether the counselling was ended early, for whom it was, the problem areas (prefilled with the
  registration topic and the problem areas of the client's *Einstiegsbefragung*) and the tools given (prefilled from Beratungstools), which steer the client's
  questions.
- For the *Einstiegsbefragung* the model also knows: several numbers in one question (`numbers`),
  options and rows with their own condition (one row per substance chosen before), groups,
  conditions of which one is enough (`{ any: [...] }`), numbered export variables (`slots`:
  `subcode01` …), matrix rows "n days ago" shown with their date (kept from the first answer, stored
  as `<question>.day`), numbering in the order shown, and counsellor answers prefilled from the
  registration. The editor keeps these; all but the numbered variables, the rows "n days ago" and
  conditions on options and rows can be changed there.
- Deletion: `user.deleted` removes everything a person answered or was given; deleted
  counsellors and admins are replaced in `released_by` / `created_by`.
- Data: MariaDB, own schema `befragungen` in the platform's MariaDB (created by a job in the infra,
  like the other add-ons). The service applies the numbered SQL migrations in `src/db/migrations`
  at start, under a named lock (same scheme as the Beratungstools add-on).
- UI: `ui/entry.js` routes by slot to `participant.js`, `case.js`, `admin.js`; `runner.js` fills
  in a questionnaire and lists answers. No build step, React from the host
  (`globalThis.__ORISO_ADDON_SHARED__`), colours from the Träger's `--m3-*` tokens. Buttons,
  notices, headings, cards and the spinner are the host's web kit (`kit` on the same global,
  Storybook "Add-ons/Web kit"), wrapped in `common.js`; without a kit (ORISO-Admin, older hosts,
  the local preview) the wrappers use the add-on's own styles. Input fields are still our own.

## Evaluations: audience and invitation (`src/audience.mjs`, `src/criteria.mjs`)

- An evaluation is not sent: a person sees it in the add-on (navigation entry with a badge) while it
  runs and they belong to its audience. The first time it is shown is the **invitation**
  (`invitations`): from then on the person keeps it, also when their data changes; its date is the
  "received" date, the date of the release column in the exports and the start of its validity.
- **Criteria** besides role, Träger, agency and postcode, in groups of "all" or "one is enough"
  (nested twice at most), each including or excluding (`not`): age, gender, relation and topic from
  the registration (clients only, any of their sessions); invited to / took part in evaluations
  (number), days since the last participation, declined an evaluation (the add-on's own records);
  a tool released (for at least n days) or used, from the Beratungstools add-on
  (`GET /internal/me/tools` with the client's own token). Unknown data never matches, also not
  when excluded, and neither does a criterion of the other role.
- **Criteria from the platform** (`src/platform.mjs`, `source: 'platform'`): date of registration,
  last use of the platform, e-mail given, first enquiry and its date, accepted, status of the case, appointments, group chat,
  first and last use of a tool, topics, target group and postcode of the agency, and for counsellors
  their active and closed cases and whether they release tools or questionnaires or document. With its own token the
  add-on asks for the user ids a criterion holds for: the core (`GET /addons/host/audience`),
  Beratungstools (`BERATUNGSTOOLS_URL`) and Dokumentation (`DOKUMENTATION_URL`, both
  `GET /internal/audience`, which need `befragungen` in their `TRUSTED_READERS`). Answers are used
  for 15 minutes. A person who opens the add-on waits 1.5 seconds at most; what is not known by then
  counts as unknown until their next visit.
- **Preview** (`POST /api/admin/audience/count`): how many people the audience in the editor has, and
  how many of them would still be invited. Numbers only, for at most 20 named Träger; if a source
  does not answer there is no number instead of a wrong one.
- **Sample** (`sample.percent`): a random share, stable per person (hash of evaluation and user id).
  **Limit**: at most this many invitations, the first who come by. **Validity** (`validDays`): days
  from the invitation; afterwards it is gone unless sent.
- **Opt-out**: a client or counsellor can ask for no further evaluations in their list
  (`opt_outs`); invitations already received stay. Questionnaires of the counselling are not
  affected. `user.deleted` removes invitations and the opt-out.

## Open

- **Registration data needs** UserService and AddonService with the registration data of a
  client's own sessions (`/users/addon-context/registration`); older ones send none, and a postcode
  filter then reaches nobody. Gender, age and relation are only there if the Träger's registration
  asks for them.
- **Push for evaluations** (e-mail or push to everyone in the audience): the host API only
  notifies the token's user, a session's client or its counsellors. Needs a host API extension.
  The same for the other ways to show one (chat system message, banner, notice after login).
- **Criteria still missing**: numbers of messages and video sessions and channels used (the core
  collects them for anonymous statistics only) and so the date of the last message,
  Bundesland of the agency (the AgencyService has none; its postcode is there). Absolute dates (only
  days ago so far), a random sample of a fixed size, and several points in time per person.
- **E-mail with delphi's own text and link**: for add-on notifications UserService sends only a
  neutral text with the login link, never the add-on's text.
- **Permission per admin level** (tender): only global admins for now, Träger admins with
  `TENANT_ADMINS=true` for the whole platform. Agency admins get no access (decided 2026-12-22).
- *Einstiegsbefragung*, decided on 2026-12-17 and to confirm with delphi: missing code 9999 for
  `dauer_angeho01`–`14`; `ktbegpg01`–`15` list only the games chosen before, numbered by game;
  `suizid` is only stored for now; the privacy link is the platform's; grams of pure alcohol per
  day as `alktag1gramm` … `alktag7gramm` (0.8 g/ml).
- *Nachbefragung*: the invitation to t2 after 6 months waits for delphi's t2 questionnaire, which
  their document only announces. The consent (`einwilligung_nachbefragung`) and the date are stored.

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
| `TENANT_ADMINS` | `false` | `true`: Träger admins build and evaluate evaluations of their own Träger |
| `SERVICE_TOKEN_FILE` | `/var/run/secrets/oriso/addonservice/token` | Projected service account token (audience `oriso-addonservice`, service account `befragungen`) for the add-on's own token, to notify users on its own schedule |
| `ADDON_SERVICE_SECRET` | | Instead of the file outside the cluster: the secret configured in the AddonService (`ADDONS_SERVICEACCESS_STATICSECRETS_BEFRAGUNGEN`) |
| `PORT` | `8080` | |

Images: `harbor.mybits.dev/digisucht/addon-befragungen:<version>-<sha>`, built on every push to
`main` and `feat/**`.
