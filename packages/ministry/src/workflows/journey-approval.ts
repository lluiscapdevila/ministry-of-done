import type { Application } from "../domain/model.js";
import { correlationV2 } from "./contracts.js";
import { signedV2 } from "./events.js";
import { journeyNotice } from "./journey-events.js";
import { awaitEvidence, type JourneyFlow } from "./journey-flow.js";

async function monitorApproval(f: JourneyFlow): Promise<void> {
  for (let n = 0; n < 160; n++) {
    const snapshot = await f.step.run(`check-signature-${n}`, async () => {
      await f.recovery.observe(f.data.applicationId);
      return f.api.inspect({ applicationId: f.data.applicationId, workflowVersion: "v2" });
    });
    if (snapshot.application.status !== "awaiting_signature") {
      // Give a healthy outbox its normal delivery window; lost signals still recover from truth.
      await f.step.sleep({ id: "allow-signature-delivery", parallelMode: "race" }, "2s");
      return;
    }
    if (
      snapshot.now >= (snapshot.application.signatureDueAt ?? snapshot.application.overallDueAt)
    ) {
      await f.step.run("expire-approval", () =>
        f.api.perform(
          {
            applicationId: f.data.applicationId,
            workflowVersion: "v2",
            effectName: "journey-expire",
          },
          { kind: "expire" },
        ),
      );
      return;
    }
    await f.step.sleep({ id: `wait-evidence-approval-${n}`, parallelMode: "race" }, "2s");
  }
  throw new Error("Signature wait budget exhausted");
}
async function acknowledgeListener(f: JourneyFlow) {
  await f.step.sleep({ id: "acknowledge-signature-listener", parallelMode: "race" }, "1s");
  await f.step.run("record-signature-ready", () =>
    f.log.fact(f.data.applicationId, f.runId, "signature-ready"),
  );
}
export async function signJourney(f: JourneyFlow): Promise<Application> {
  const { step, data, api, log } = f;
  const context = { applicationId: data.applicationId, workflowVersion: "v2" as const };
  let app = await step.run("read-approval-state", () => f.ledger.application(data.applicationId));
  if (app.status === "reflecting" || app.status === "completed") return app;
  if (app.status === "reviewing") {
    await step.sendEvent("prepare-overdue-notice", journeyNotice.create(data));
    await awaitEvidence(f, "notice-ready", () => log.has(data.applicationId, "notice-ready"));
    app = (
      await step.run("finish-review", () =>
        api.perform({ ...context, effectName: "journey-finish-review" }, { kind: "finish_review" }),
      )
    ).application;
  }
  if (app.status !== "awaiting_signature") return app;
  const wait = step.waitForEvent(
    { id: "wait-signature", parallelMode: "race" },
    {
      event: signedV2,
      timeout: new Date(app.signatureDueAt ?? app.overallDueAt),
      if: correlationV2,
    },
  );
  await Promise.all([acknowledgeListener(f), Promise.race([wait, monitorApproval(f)])]);
  return step.run("read-signed-application", () => f.ledger.application(data.applicationId));
}
