import { clerkPanel } from "./clerk.js";
import type { DeskResult, DeskSnapshot } from "./contracts.js";
import { renderDesk } from "./desk-view.js";
import { element, text } from "./dom.js";
import type { Dossier } from "./dossier-contracts.js";
import { officeGame } from "./game.js";
import { signatureAvailable } from "./journey-model.js";
import { deskNavigation } from "./navigation.js";
import { paperFor, terminalStatus } from "./paper-model.js";
import { type Pending, parsePending, uuidPattern } from "./pending.js";
import { dossierPoller, pollInterval } from "./polling.js";
import { deskProfiles, profile } from "./scenarios.js";

const requestButton = element<HTMLButtonElement>("request");
const signButton = element<HTMLButtonElement>("sign");
const withdrawButton = element<HTMLButtonElement>("withdraw");
const replayButton = element<HTMLButtonElement>("replay");
const retryButton = element<HTMLButtonElement>("retry");
const inquiryButton = element<HTMLButtonElement>("inquire");
const selector = element<HTMLSelectElement>("scenario");
for (const id of deskProfiles) {
  const option = document.createElement("option");
  option.value = id;
  option.textContent = profile(id).label;
  selector.append(option);
}
function storage(key: string, value?: string | null): string | null {
  try {
    if (value === undefined) return localStorage.getItem(key);
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    notice =
      "Browser storage is unavailable. Keep this tab open to retain your file and retry details.";
  }
  return null;
}
let snapshot: DeskSnapshot | undefined;
let dossier: Dossier | undefined;
let busy = false;
let ready = false;
let generation = 0;
let notice = "";
let readNotice = "";
let readFailures = 0;
let pending = parsePending(storage("ministry.pending"));
if (!pending) storage("ministry.pending", null);
let selected = storage("ministry.application");
if (selected && !uuidPattern.test(selected)) selected = null;
const navigation = deskNavigation();
const renderOffice = officeGame();
const renderClerk = clerkPanel((path, body) => void submit({ path, body }));
const polling = dossierPoller(refresh, () =>
  ready && selected && !busy ? pollInterval(dossier, readFailures) : null,
);
function render() {
  navigation.sync(snapshot?.id);
  renderDesk(snapshot, dossier);
  renderOffice(snapshot, dossier);
  renderControls();
  const message = notice || readNotice;
  text("notice", message);
  for (const dialog of document.querySelectorAll(".dialog-notice")) dialog.textContent = message;
  renderClerk(
    snapshot?.status === "completed" ? snapshot.id : undefined,
    dossier?.clerk ?? null,
    !ready || busy || !!pending,
  );
}
function renderControls() {
  const status = snapshot?.status;
  const terminal = terminalStatus(status);
  const unavailable = requestUnavailable();
  element("try-tick").hidden = unavailable || !!snapshot;
  requestButton.disabled = unavailable || !!(status && !terminal);
  signButton.disabled =
    unavailable || status !== "awaiting_signature" || !signatureAvailable(dossier);
  replayButton.disabled = unavailable || status !== "completed";
  withdrawButton.disabled = unavailable || !status || !!terminal;
  inquiryButton.disabled = unavailable || !status;
  selector.disabled = requestButton.disabled;
  navigation.offerSignature(!signButton.disabled);
  renderActions();
}
function requestUnavailable() {
  return !ready || busy || !!pending || !!(selected && !snapshot);
}
function renderActions() {
  const action = pending ? "retry" : paperFor(snapshot).primary;
  requestButton.hidden = action !== "request";
  signButton.hidden = action !== "sign";
  replayButton.hidden = action !== "collect";
  element("collect").hidden = action !== "collect";
  element<HTMLButtonElement>("collect").disabled = requestUnavailable() || !dossier?.certificate;
  withdrawButton.hidden = !snapshot || terminalStatus(snapshot.status) || !!pending;
  element<HTMLButtonElement>("start-case").disabled = requestButton.disabled;
  text("request", snapshot ? "New application" : "Mark as done");
  const active = deskProfiles.find((id) => id === dossier?.scenario);
  text("selected-scenario", active && active !== deskProfiles[0] ? profile(active).label : "");
  retryButton.hidden = action !== "retry";
  retryButton.disabled = !ready || busy;
  const focused = document.activeElement;
  if (focused instanceof HTMLElement && focused.closest("[hidden]"))
    element("application-heading").focus();
}
async function json(path: string, body?: unknown) {
  return fetch(path, {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? {} : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: "same-origin",
    cache: "no-store",
    signal: AbortSignal.timeout(3000),
  });
}
function remember(value: DeskSnapshot) {
  if (snapshot?.id === value.id && snapshot.version > value.version) return false;
  if (selected !== value.id || dossier?.application.version !== value.version) dossier = undefined;
  snapshot = value;
  // A poll from another tab must not restore a file after Play again.
  if (selected !== value.id) {
    selected = value.id;
    storage("ministry.application", selected);
  }
  return true;
}
function clearFile() {
  generation++;
  if (storage("ministry.application") === selected) storage("ministry.application", null);
  readFailures = 0;
  readNotice = "";
  selected = null;
  snapshot = undefined;
  dossier = undefined;
}
function clearPending() {
  // A sibling tab may have replaced our envelope while the request was in flight.
  if (
    pending &&
    parsePending(storage("ministry.pending"))?.body.commandId === pending.body.commandId
  )
    storage("ministry.pending", null);
  pending = undefined;
}
function forget() {
  clearFile();
  clearPending();
  notice = "This session cannot access the saved application.";
}
async function send(value: Pending) {
  const response = await json(value.path, value.body);
  const body = (await response.json()) as Partial<DeskResult> & { error?: string };
  if (
    (response.status >= 500 || response.status === 429) &&
    !["limit_exhausted", "intake_unavailable"].includes(body.error ?? "")
  )
    throw new Error("Unconfirmed command");
  return { response, body };
}
async function submit(value: Pending) {
  if (!ready || busy) return;
  // Invalidate any read started before this mutation, including same-revision clerk changes.
  generation++;
  pending = value;
  storage("ministry.pending", JSON.stringify(value));
  busy = true;
  notice = "";
  render();
  try {
    const { response, body } = await send(value);
    clearPending();
    if (response.status === 401) {
      await recoverSession();
      return;
    }
    if (body.application) remember(body.application);
    if (!response.ok)
      notice =
        body.error === "intake_unavailable"
          ? "The Ministry is temporarily closed to new applications. Please try again later."
          : (body.error ?? body.receipt?.outcome ?? "Request could not be accepted.");
  } catch {
    notice = "The response could not be confirmed. Retry uses the same command ID.";
  } finally {
    busy = false;
    if (pending) navigation.closeAll();
    render();
    polling.wake();
  }
}
async function refresh() {
  if (!selected || busy) return;
  const requestedId = selected,
    requestedGeneration = generation;
  const isCurrent = () => selected === requestedId && requestedGeneration === generation;
  try {
    const response = await json(`/api/applications/${requestedId}/evidence`);
    const value = response.ok ? ((await response.json()) as Dossier) : undefined;
    if (!isCurrent()) return;
    readNotice = "";
    readFailures = response.ok ? 0 : readFailures + 1;
    if (response.status === 401) return recoverSession();
    if (response.status === 404) forget();
    else if (value && remember(value.application)) dossier = value;
    else if (!response.ok)
      readNotice = "The dossier is temporarily unavailable. The desk will reconnect.";
    render();
  } catch {
    if (isCurrent()) {
      readFailures++;
      readNotice = "Connection interrupted. The desk will reconnect.";
      render();
    }
  }
}
element<HTMLFormElement>("application-form").addEventListener("submit", (event) => {
  event.preventDefault();
  if (!requestButton.disabled) {
    const scenario = event.submitter?.id === "start-case" ? selector.value : deskProfiles[0];
    navigation.closeAll();
    void submit({
      path: "/api/applications",
      body: { commandId: crypto.randomUUID(), scenario },
    });
  }
});
element("cases-dialog").addEventListener("close", () => {
  selector.value = deskProfiles[0];
});
function command(action: string) {
  if (selected)
    void submit({
      path: `/api/applications/${selected}/${action}`,
      body: { commandId: crypto.randomUUID() },
    });
}
element("try-tick").addEventListener("click", () => {
  element("portrait").setAttribute("aria-pressed", "false");
  text("journey-quote", "Absolutely not. That’s how the Incident of 1987 started. Use the form.");
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
    element("goal").animate(
      [{ translate: "0" }, { translate: "-5px" }, { translate: "5px" }, { translate: "0" }],
      180,
    );
});
signButton.addEventListener("click", () => command("signature"));
withdrawButton.addEventListener("click", () => command("withdrawal"));
inquiryButton.addEventListener("click", () => command("inquiries"));
replayButton.addEventListener("click", () => {
  if (requestUnavailable() || snapshot?.status !== "completed") return;
  notice = "";
  clearFile();
  selector.value = deskProfiles[0];
  render();
  polling.wake();
  requestButton.focus();
});
retryButton.addEventListener("click", () => {
  if (pending) void submit(pending);
});
element("print-certificate").addEventListener("click", () => window.print());
async function openSession() {
  const response = await json("/api/session", {});
  if (!response.ok) throw new Error("Session admission unavailable");
  const result = (await response.json()) as { created: boolean };
  if (!(await json("/api/session")).ok)
    throw new Error("The browser did not retain the secure session");
  if (result.created && (selected || pending)) {
    forget();
    notice =
      "The session changed. Start a new application; previous requests cannot be retried under a new identity.";
  }
}
async function recoverSession() {
  ready = false;
  forget();
  render();
  try {
    await openSession();
    ready = true;
    notice =
      "This session cannot access the saved application. A new session is ready for a new application.";
  } catch {
    notice = "The session could not be restored. Reload to try again.";
  }
  render();
  return ready;
}
async function initialize() {
  await openSession();
  if ((await refresh()) === false) return;
  ready = true;
  render();
  polling.wake();
}
render();
void initialize().catch(() => {
  notice = "The desk could not establish a session. Reload to try again.";
  render();
});
