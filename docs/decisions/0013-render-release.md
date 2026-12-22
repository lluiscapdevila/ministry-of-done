# 0013 — Keep Render metadata separate from Inngest routing

Accepted for local preparation on 22 December 2026. Extends [the Cloud preflight decision](0010-cloud-verification.md).

The selected service is one always-on Render web container in Frankfurt, with Render Postgres and a dedicated Inngest production environment. Fixture clerks remain enabled. The preferred release path is a private image built from a reviewed Git revision. Neither local checks nor this decision authorize a registry upload or a live connection.

## Database identity

Render's [internal database hostname](https://render.com/docs/postgresql-creating-connecting) cannot provide full certificate verification. Pin the external DNS hostname separately from the connection URL for both database roles. The application rejects short internal names, mismatches and TLS query overrides. The driver requires a trusted certificate and matching hostname. The pin catches configuration drift and cannot authenticate the server on its own. Restrict external access at the provider.

## Environment identity

The [Render process environment](https://render.com/docs/environment-variables) supplies an instance ID and may also include Git metadata. Inngest reads the branch directly from the process even if the application has already parsed its own configuration. Preview workers must never attach to production.

In the packaged process with `RENDER=true`, require a non-preview deployment and use the Render instance ID. Image deployments can omit Git metadata. If a branch is present, accept only `main` with the exact packaged commit. Check any supplied commit against the deployment ID. After all checks, remove only `RENDER_GIT_BRANCH` before loading the SDK. Other branch, endpoint, credential and local-mode guards still apply. The generic entrypoint keeps its original restrictions. Only the dedicated environment's keys select the Inngest destination.
