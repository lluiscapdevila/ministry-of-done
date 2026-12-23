import type { ClerkView } from "./clerk-contracts.js";
import { element } from "./dom.js";
export function clerkPanel(
  submit: (
    path: string,
    body: { commandId: string; explanationId: string; rating: number },
  ) => void,
) {
  const panel = element("clerk");
  const text = element("clerk-text");
  const evidence = element("clerk-evidence");
  const rating = element<HTMLSelectElement>("clarity");
  const button = element<HTMLButtonElement>("feedback");
  let current: string | undefined, explanationId: string | null | undefined;
  button.addEventListener("click", () => {
    if (current && explanationId)
      submit(`/api/applications/${current}/feedback`, {
        commandId: crypto.randomUUID(),
        explanationId,
        rating: Number(rating.value),
      });
  });
  return (applicationId: string | undefined, view: ClerkView | null, unavailable: boolean) => {
    if (current !== applicationId) rating.value = "3";
    current = applicationId;
    explanationId = view?.id;
    panel.hidden = !current;
    text.textContent =
      view?.text ??
      (view?.status === "failed"
        ? "The clerk could not prepare an explanation. Your completion is unchanged."
        : "The clerk is preparing an explanation of the completed file.");
    evidence.textContent = view
      ? `Deterministic fixture · ${view.variant} · ${view.attributionFailed ? "Evaluation attribution unavailable" : `${view.acceptedScores} score acknowledgements · ${view.failedScores} unconfirmed deliveries`} · ${view.rating === null ? "No clarity feedback yet" : `Clarity: ${view.rating}/5`}`
      : "Deterministic fixture · No evaluation evidence yet";
    button.disabled =
      unavailable || view?.status !== "ready" || !view.attributed || view.rating !== null;
    rating.disabled = button.disabled;
    if (view?.rating != null) rating.value = String(view.rating);
  };
}
