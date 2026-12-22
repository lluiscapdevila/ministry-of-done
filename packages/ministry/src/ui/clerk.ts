import type { ClerkView } from "./clerk-contracts.js";
export function clerkPanel(
  submit: (
    path: string,
    body: { commandId: string; explanationId: string; rating: number },
  ) => void,
) {
  const panel = document.getElementById("clerk");
  const text = document.getElementById("clerk-text");
  const evidence = document.getElementById("clerk-evidence");
  const rating = document.getElementById("clarity") as HTMLSelectElement;
  const button = document.getElementById("feedback") as HTMLButtonElement;
  if (!panel || !text || !evidence || !rating || !button) throw new Error("Missing clerk panel");
  let current: string | undefined,
    view: ClerkView | null = null,
    unavailable = true;
  function render() {
    if (!panel || !text || !evidence) return;
    panel.hidden = !current;
    text.textContent =
      view?.text ??
      (view?.status === "failed"
        ? "The clerk could not prepare an explanation. Your completion is unchanged."
        : "The clerk is preparing an explanation of the completed file.");
    evidence.textContent = view
      ? `Deterministic fixture · ${view.variant} · ${view.attributionFailed ? "Evaluation attribution unavailable" : `${view.acceptedScores} local score acknowledgements · ${view.failedScores} unconfirmed deliveries`} · ${view.rating === null ? "No clarity feedback yet" : `Clarity: ${view.rating}/5`}`
      : "Deterministic fixture · No evaluation evidence yet";
    button.disabled =
      unavailable || view?.status !== "ready" || !view.attributed || view.rating !== null;
    rating.disabled = button.disabled;
    if (view?.rating !== null && view?.rating !== undefined) rating.value = String(view.rating);
  }
  button.addEventListener("click", () => {
    if (current && view?.id)
      submit(`/api/applications/${current}/feedback`, {
        commandId: crypto.randomUUID(),
        explanationId: view.id,
        rating: Number(rating.value),
      });
  });
  return (applicationId: string | undefined, value: ClerkView | null, disabled: boolean) => {
    unavailable = disabled;
    if (current !== applicationId) rating.value = "3";
    current = applicationId;
    view = value;
    render();
  };
}
