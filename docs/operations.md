# Local release preparation and operations

Status as of 23 December 2026 — [P12 local acceptance](p12-evidence.md) and [P13 verification with a local worker and Inngest Production](p13-evidence.md#production-rerun-on-22-december-2026) passed on the respective revisions in those reports. The [signed-out Render journey](hosted-journey.md) passed with managed PostgreSQL and Inngest Production. The [packaging decision](decisions/0008-p6-local-release.md) and [verification decision](decisions/0010-cloud-verification.md) explain the boundaries.

## Reproduce the local release

Use Node 22.23.5, pnpm 9.15.0 and PostgreSQL 16 client/server tools. The course and dependency pins are unchanged. Run from a clean checkout:

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
pnpm check
```

The aggregate already builds the package. To rebuild it separately, run `pnpm release:pack`. It compiles the project and [installs the required Node dependencies offline from the frozen lockfile](decisions/0011-frozen-package.md) into ignored `.local/release-app`. It does not publish to a registry or hosting service. The package includes compiled browser modules, HTML/CSS, migrations 0001–0007, the lockfile, the [MIT license](../LICENSE) and [upstream notices](../THIRD_PARTY_NOTICES.md). The packer includes JavaScript and declarations only for current TypeScript modules, so deleted files left in an incremental build stay out. It writes the manifest in staging before replacing the previous package. The release manifest covers both notices. The package check compares their contents with the checkout and the image check verifies their hashes.

`release-manifest.json` records the full source SHA, dirty status when Git is available, Node version, fixture mode and hashes of application/build inputs. `MINISTRY_BUILD_REVISION` supplies a SHA when building a clean archive/container without Git; it is an assertion by the build caller, not proof of source provenance. A release must have a clean source checkout and an independently recorded tested SHA. The manifest excludes dependency-file hashes: frozen lockfile integrity and the container image identity cover different parts of provenance.

`pnpm check:release` runs the release-specific PostgreSQL, local native Connect, package-isolation and browser checks. `pnpm check` includes them with all prior phase gates. Tests use disposable loopback services and synthetic data; no Cloud keys are needed. Never import an application entrypoint as a configuration test: use the inert runtime factories instead.

With a clean checkout and a running local Docker engine, repeat the image build and offline verification:

```sh
pnpm check:container
```

The multi-stage recipe pins the Node base index by digest, installs with the frozen lockfile, copies an explicit context allowlist and runs as the non-root `node` user. It exposes port 8080; `HEALTHCHECK` uses `/healthz`. Image construction, non-root/read-only package execution and rejection of missing configuration have passed locally. Full configured startup against managed services, other target architectures and dependency vulnerability assessment remain release checks. Nothing here authorizes uploading an image or starting Cloud work.

`pnpm check:container` is the explicit image gate (separate from `pnpm check`, which does not require Docker). It requires a clean checkout and an already-running local Unix-socket engine. Set `MINISTRY_DOCKER_CONTEXT` to select a local context explicitly. It builds a clean Git archive, labels/tags the image with that SHA, and checks image configuration, package hashes/dependency links/runtime imports and the default entrypoint's rejection of incomplete configuration. Test containers have no network, run as `node`, use a read-only filesystem, drop capabilities and prohibit privilege escalation. No Cloud credentials are supplied. Only its owned containers/archive are removed; the local image and ignored `.local/ministry-check-*/` evidence remain. A container smoke check does not establish managed TLS, Cloud execution or a public release.

### Render image check

With a local Docker engine capable of running Linux AMD64 containers, run `pnpm check:render` from the exact clean commit. This builds and loads a [Render-compatible image](https://render.com/docs/deploying-an-image#linuxamd64-platform) locally. Its tag is `ministry-of-done:render-amd64-<first 12 SHA characters>`. The original `pnpm check:container` is still available for the native build.

The check requires both Docker's AMD64 metadata and an executing x64 Node process. In a network-disabled container it supplies synthetic Render production metadata and verifies the pinned SDK client has no implicit branch. It also checks the package hashes, internal links, non-root user and fail-closed startup. No registry upload, provider login, live connection or Cloud verification occurs. A local image ID is distinct from a registry digest.

## Proposed hosting contract

Choose an always-running Node/container service with HTTPS termination, an outbound WebSocket connection to Inngest and verified TLS to Postgres. Do not select request-only/serverless hosting for this process. Begin with one replica; recheck current Cloud connection limits and account/environment settings before adding replicas. Every replica consumes up to 12 DB connections and advertises 20 worker execution slots; these are initial limits, not a capacity measurement. Reserve connections for migration, recovery and administration.

The same process hosts HTTP, the native Connect worker and serial outbox/recovery/clerk jobs. `dist/server.js` is the explicit Cloud entrypoint **inside the release package**. There is no public Serve endpoint. Stable application/function/step IDs and both v1/v2 histories are retained. The source-local `desk.js` remains an isolated loopback development runtime; it must never be used as the production command.

Use [the environment template](../deploy/cloud.env.example) as field documentation. Inject populated values through the host's secret store, never Docker build arguments, source files or committed configuration. Keep migration credentials out of the web/worker environment. The entrypoint validates configuration before importing the Cloud runtime. Incomplete configuration exits with code 1 and a redacted error before the database and worker modules load.

| Field | Contract |
|---|---|
| `MINISTRY_MODE` | Exactly `cloud`; explicit opt-in. |
| `MINISTRY_PUBLIC_ORIGIN` | Exact canonical HTTPS origin, without trailing slash/path/query. |
| `MINISTRY_DEPLOYMENT_ID` | Full 40-character tested Git SHA; passed as Inngest app version. |
| `MINISTRY_INSTANCE_ID` | Unique per concurrently live replica, including rollout overlap. Omit on Render, which supplies `RENDER_INSTANCE_ID`. |
| `MINISTRY_RENDER_DATABASE_HOST` | On Render, set the exact external Postgres hostname for the app and migrator. Also set it when running a migration outside Render. |
| `MINISTRY_ACCEPT_INTAKE` | Defaults `false`; explicitly enable only after dependency/release checks. |
| `MINISTRY_PORT` | Defaults 8080; non-privileged port. |
| `MINISTRY_DATABASE_URL` | Runtime role, explicit host/user/database. URL query options are rejected. |
| `MINISTRY_DATABASE_CA` | PEM CA if the DB certificate is not trusted by system roots; verification stays enabled. |
| `MINISTRY_MIGRATION_DATABASE_URL` | Separate DDL role, only for the migration command. |
| `INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY` | Use both keys from the same dedicated Inngest environment. Keep them out of source control. |
| `INNGEST_SIGNING_KEY_FALLBACK` | Optional overlap during documented key rotation. |

Ambient `INNGEST_*` endpoint/dev/environment overrides, hosting branch-inference variables, test hooks, schema and workflow-version overrides are rejected. Database URL `sslmode`/certificate parameters and ambient TLS-disable options are rejected to prevent overriding the explicit TLS object. A local plaintext DB test does not prove managed certificate validation; verify the selected CA, hostname and credential scope on the managed service.

The ingress must preserve the canonical `Host` header and route only the expected hostname. Browser mutations require same-origin requests. No implicit `trust proxy` setting is used. Keep the application socket behind that ingress, configure request/connection limits and verify Secure/HttpOnly/SameSite cookies, CSP and private no-store responses at the public HTTPS boundary. Anonymous sessions are demo ownership, not an identity or tenant-authentication system. Apply ingress rate/connection controls as well as the existing database workload admission limits; internet abuse/load behavior remains untested.

## Render configuration

Use the [Render release decision](decisions/0013-render-release.md) and [template](../deploy/cloud.env.example). The target is a Hobby workspace, a single Starter web service and Free PostgreSQL 16 with 1 GB storage in Frankfurt. The [free database](https://render.com/docs/free) expires after 30 days and has no managed backups. Arrange an encrypted export before expiry to meet the retention window. Leave autoscaling off. Confirm actual pricing, alerts and access controls before provisioning.

1. Copy the **external** database hostname from Render's Connect menu into `MINISTRY_RENDER_DATABASE_HOST`. Use the same hostname in both role URLs. The driver enforces certificate and hostname verification. Omit query parameters, including `sslmode`. Never disable TLS verification. The default trust store should suffice for a publicly trusted endpoint.
2. Replace the default allow-all external database access rule with the web service's [outbound ranges](https://render.com/docs/outbound-ip-addresses) and the approved migration source. These ranges are shared. Remove temporary operator access after the migration. Keep the migration URL and database admin credentials out of the web service.
3. Set `PORT=8080` and `MINISTRY_PORT=8080`, use the exact HTTPS service origin without a trailing slash and set `MINISTRY_DEPLOYMENT_ID` to the image's full Git revision. Start with intake closed. Do not copy Render's built-in metadata into custom variables. Disable previews and automatic deploys. Never inject production secrets into a preview.
4. Use the role instructions below and the [private rehearsal](#p13--private-cloud-verification). A closed intake still permits reads and starts Connect. Restrict ingress independently until public release is authorized. Check the real server certificate, role grants, worker identity and Cloud scores before opening public intake.

## Database roles and additive rollout

Provision a dedicated database and two non-superuser roles: migration owner and runtime app. The runtime role must not own the schema/tables, be a member of the migration role, or have schema/database CREATE privileges. The migration role owns the `ministry` schema. Using the release package, run the migration job with only its DDL credentials, then remove those credentials from that job environment:

```sh
node dist/manage.js migrate
```

Migration 0007 is the latest: it permits the versioned default journey and adds its execution journal with application/run indexes. Migration 0006 adds five indexes for admission and stalled-delivery reads without changing records, limits or authority. The migration runner uses a transactional advisory lock and checks immutable SQL checksums. The runtime only verifies required receipts/checksums and fails startup for missing or changed migrations. Verification permits extra later migration receipts to support additive rollback; it cannot establish that an unknown migration was compatible.

These are ordinary transactional index builds, not concurrent online builds. Before a managed rollout, measure build time and lock impact on representative retained data and arrange a maintenance window; existing workers may still write while intake is closed. Keep normal autovacuum/analyze maintenance enabled. The indexes add storage and write-maintenance cost; readiness still counts all relevant outstanding work exactly, so its work can grow with the actual backlog. [Local query-plan evidence](admission-scalability-evidence.md) is not a production throughput or zero-downtime guarantee.

As the migration owner/admin, grant the runtime role (example role name `ministry_app`):

```sql
GRANT USAGE ON SCHEMA ministry TO ministry_app;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA ministry TO ministry_app;
REVOKE INSERT, UPDATE ON ministry.schema_migrations FROM ministry_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA ministry TO ministry_app;
```

Reapply reviewed grants after each additive migration; do not grant default DDL or DELETE access. Run `node dist/manage.js check` using runtime credentials. The local role test verifies read-only migration inspection, application writes and denied DDL; it does not provision managed roles for you.

Rollout order: back up and rehearse recovery, apply additive migrations, deploy compatible handlers with intake closed, verify checksums/readiness/Cloud registration and old in-flight work, then enable intake on each replica. Retain the prior image, schema and handlers through the supported replay/drain window. Rollback chooses a compatible prior release and preserves schema; it is not a destructive down-migration. Never remove v1 functions or rename step IDs while old histories can resume.

## Readiness, pause and shutdown

`/healthz` is process liveness and reports fixture mode, execution mode and revision. `/readyz` checks DB delivery/recovery state, last background-job outcomes, active Connect state and drain state. It returns 503 for dependency errors, blocked/stalled messages or exhausted recovery. It also reports whether new intake is enabled. Intake being deliberately closed does not make an otherwise ready worker unhealthy: existing applications still need reads and completion. A historical successful job tick alone does not establish worker readiness.

New application insertion checks intake after receipt replay. A previously committed request can replay while intake is closed; a new request receives `503 intake_unavailable`. Reads, signatures, withdrawal and existing workflow work remain available. On a Cloud deployment, pause **all** replicas by setting `MINISTRY_ACCEPT_INTAKE=false` and rolling them; this is a per-process maintenance setting, not a globally atomic switch. During a rolling change, still-open replicas may admit requests. Do not claim a drain until every live revision reports closed intake.

SIGTERM/SIGINT immediately mark the process draining, close HTTP, stop job scheduling and drain Connect. The DB pool closes after those consumers settle. Shutdown has a 25-second budget; configure at least 30 seconds termination grace and observe actual host behavior. On budget failure the process exits nonzero and leaves recovery to durable records/leases. Local tests observe exit code 0 without SIGKILL and resume a waiting signature after restart; this is not evidence of Cloud or orchestrator drain behavior.

Use readiness for ingress routing, not repeated liveness restarts during a database outage. Infrastructure alerts should cover readiness failures, generic `unavailable`/`shutdown_incomplete` logs, active applications beyond their lifetime and blocked outbox/recovery counts. Avoid logging environment values, cookies, full events or personal inputs.

### Investigate a disconnect

Correlate the instance, revision and UTC time in host logs with database events, worker state and a readiness sample. Keep the incident record free of raw connection strings, SQL, tokens, cookies and payloads.

| Signal | Interpretation and next action |
| --- | --- |
| `database / unavailable` | `idle` means the pool lost an unused client. `acquire` means checkout failed, which may include capacity pressure. Repeated checkout failures are coalesced. Check connection counts, service events and reachability. |
| `database / unavailable` during `begin`, `work` or `rollback` | The transaction lost a leased connection. Check the original operation and durable state. `rollback_failed` means cleanup also failed and the adapter discarded the client. |
| `database / unavailable` during `commit` | Treat the outcome as unknown. Look up the original receipt and outbox state. Replay only through the supported command or effect path with the same identity. Never manually mint another completion. |
| `database / recovered` | One transaction on this pool committed after a failure. Confirm readiness, the expected revision, worker connection and backlog separately. |
| `runtime / startup_failed` | Check the reported phase, one of `configuration`, `dependencies`, `services`, `migrations`, `http`, `worker` or `jobs`. Correct the failed prerequisite before restarting. |
| `runtime / worker_closed` or `shutdown_incomplete` | Check termination events and the supervisor restart. Confirm the new worker is active and old leases settle. A deliberate SIGTERM should never produce a worker-loss alert. |

If readiness stays down, pause new intake using the procedure above and preserve the original database. Check for blocked work before redrive. A healthy process can still have an unavailable dependency. See [ADR 0020](decisions/0020-database-disconnects.md) and [the verification and rollback plan](p30-evidence.md).

## Recovery and original-message redrive

Run private operator commands from the same package and DB configuration, never expose them as web routes:

```sh
node dist/manage.js status
node dist/manage.js redrive <original-blocked-message-uuid>
```

Pause intake, restore the failing dependency, inspect the retained message and application, then redrive the original blocked message. Redrive retains event identity/attempt history and writes the operator audit. Do not create a replacement event, reset terminal application state or reset a clerk budget. The command's status reports migration versions, aggregate delivery health and active applications, without secrets. Clerk attribution/score uncertainty may require investigation; no automatic post-budget model repair has been added.

Keep application records, command/effect receipts, reports and feedback for at least 30 days after terminal state; the supported operator replay window is seven days. Automatic purge remains disabled. Source/database backups and Cloud workflow history have separate retention; verify the provider's actual policy before release.

For managed recovery, prefer the provider's documented consistent snapshot/PITR procedure. A manual rehearsal can use PostgreSQL 16 `pg_dump --format=custom --no-owner --no-acl --schema=ministry` with credentials supplied privately, and `pg_restore --exit-on-error --no-owner --no-acl` into a **new isolated recovery database**. Restrict/encrypt backups; they contain session and application data. Recreate approved roles/grants, verify migration checksums, compare certificates/receipts/active applications and replay identities, then test workers against a separate Inngest environment before any traffic switch. Never restore an old snapshot over a live database while Cloud runs can still write; reconciling DB recovery with remote history is an explicit release rehearsal, not guaranteed by pg_restore.

The local P6 rehearsal dumps and restores only its own random schema and verifies terminal certificates, pending applications and original command receipts. It does not measure RPO/RTO, test managed backups or prove recovery across Cloud history.

## P13 — Private Cloud verification

Start with the [local rehearsal and results](p13-evidence.md). Hosted verification is a separate operation. Keep intake closed until the private target and its costs have been approved. A single operator should have access to the private ingress and the matching Inngest dashboard. No public repository is needed for these checks.

### Before provisioning

1. Confirm a dedicated Inngest environment and a private, always-on host with HTTPS ingress. Record the region, budget, account quotas, alert recipient, shutdown date and rollback revision privately. Confirm the [Connect requirements](https://www.inngest.com/docs/durable-execution/deploying-functions/connect) for the chosen account. Check that the host allows outbound worker connections and does not inject a forbidden branch override.
2. Select a dedicated PostgreSQL database. Follow the [role and migration procedure](#database-roles-and-additive-rollout). The migrator needs permission to create the schema. Inject the migration URL and optional CA into that job alone. Use the runtime URL and CA for `node dist/manage.js check`.
3. Place the Event Key and Signing Key from the same dedicated environment in the worker's secret store. Use the [environment template](../deploy/cloud.env.example) for names. No model key is needed. Keep keys, database URLs, certificates, session cookies, and trace exports out of Git and chat.

### Boot and restart

Run `node dist/manage.js preflight` inside the packaged release with the worker environment and closed intake. It checks configuration and the manifest revision offline. It cannot authenticate keys, inspect grants or verify a remote certificate. Run `node dist/server.js` only after authorization for live Cloud traffic. Verify the app `ministry-of-done`, expected version, worker and registered functions in the intended environment.

From a trusted workstation with access to the private ingress, run the following command using the origin and full SHA of the approved build. This command makes two HTTPS GET requests. It sends no app credentials, follows no redirects and has a shared ten-second deadline.

```sh
pnpm check:cloud probe "$ORIGIN" "$REVISION" closed
```

Record the worker identity privately. Send SIGTERM using the host control plane, observe a clean exit and confirm replacement registration. Repeat the closed probe. Enable intake for the controlled run and repeat with `open`. Both endpoints must report the expected revision. A passing probe alone cannot establish function registration or graceful replacement.

### One controlled fixture journey

Use a fresh browser session to request completion and sign once. Inspect **How it works**. Save only the JSON response body of the owned `GET /api/applications/{id}/evidence` to an ignored directory. Avoid HAR files, request headers and copied cookies. Save `before.json` after 12/12 with both objective scores acknowledged and no feedback. Confirm the original `clerk-explanation-v1` run and its `clerk-v1` variant in Cloud. Inspect both objective scores before rating.

Submit one test rating of 4/5. Save `after.json` from the same application once all three scores are acknowledged. Inspect the original run again. Transcribe the three **observed** Cloud values for that run into `observed.json`. This example illustrates the file shape only.

```json
{
  "experimentName": "clerk-v1",
  "runId": "ORIGINAL_EXPLANATION_RUN_ID",
  "variant": "formal-v1",
  "scores": { "schema-valid": 1, "concise": 0, "clarity": 0.75 }
}
```

```sh
pnpm check:cloud compare .local/p13/before.json .local/p13/after.json .local/p13/observed.json
```

The comparator reads three local files. It checks the original evaluation run across the two dossiers, the explanation, variant, objective values and the normalized rating `(rating - 1) / 4`. A zero value is valid. A match cannot establish the provenance of a transcription. If only aggregate analytics are visible, leave attribution unverified. Inspect the stored experiment reference, original run, pending or failed score deliveries and the `clerk-score-v1` trace. Do not substitute the score publisher’s run ID. See [the upstream Day 12 example](https://github.com/inngest/12-days-of-workflows/blob/main/days/12-measure-what-works/README.md).

Close intake after the test. Recheck readiness, drain existing jobs, and record the revision, environment, restart outcome and sanitized trace references privately. Follow the agreed stop date and remove temporary access. No single command marks Cloud acceptance complete.

## Public release

The [public preview](https://ministry-of-done.onrender.com/) serves the [personal repository](https://github.com/lluiscapdevila/ministry-of-done). Auto-deploy is off. For each new release verify the reviewed main commit, set both `REVISION` and `MINISTRY_DEPLOYMENT_ID` to that SHA and rebuild. Verify the served SHA, intake state and worker after rollout. Keep the two settings aligned for rollback too.

See [hosted evidence and remaining limits](hosted-journey.md) and the [submission draft](submission.md). Keep billing, participant information, Cloud identifiers, credentials and raw evidence private.
