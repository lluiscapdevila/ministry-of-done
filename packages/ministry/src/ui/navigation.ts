import { element } from "./dom.js";

// Native modal dialogs own focus trapping and inert background content.
export function deskNavigation() {
  const menu = element("desk-menu"),
    toggle = element<HTMLButtonElement>("menu-toggle");
  const dialogs = Array.from(document.querySelectorAll<HTMLDialogElement>("dialog"));
  const returnTargets = new Map<HTMLDialogElement, HTMLElement>();
  let current: string | undefined;
  function closeMenu() {
    menu.hidden = true;
    toggle.setAttribute("aria-expanded", "false");
  }
  function closeAll() {
    closeMenu();
    for (const dialog of dialogs) if (dialog.open) dialog.close();
  }
  function open(id: string, trigger: HTMLElement) {
    closeAll();
    const dialog = element<HTMLDialogElement>(id);
    returnTargets.set(dialog, menu.contains(trigger) ? toggle : trigger);
    dialog.showModal();
    dialog.scrollTop = 0;
    if (trigger.dataset.focus) element(trigger.dataset.focus).focus();
  }
  toggle.addEventListener("click", () => {
    menu.hidden = !menu.hidden;
    toggle.setAttribute("aria-expanded", String(!menu.hidden));
  });
  document.addEventListener("click", (event) => {
    if (
      event.target instanceof Node &&
      !menu.contains(event.target) &&
      !toggle.contains(event.target)
    )
      closeMenu();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !menu.hidden) {
      closeMenu();
      toggle.focus();
    }
  });
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-open]"))
    button.addEventListener("click", () => open(button.dataset.open ?? "case-dialog", button));
  const sign = element<HTMLButtonElement>("sign");
  const shortcuts = dialogs.map((dialog) => {
    const back = document.createElement("button");
    back.className = "return-sign";
    back.type = "button";
    back.textContent = "Return to sign";
    back.hidden = true;
    back.addEventListener("click", () => {
      returnTargets.set(dialog, sign);
      dialog.close();
    });
    dialog.querySelector("[data-close]")?.before(back);
    return back;
  });
  const nudge = element<HTMLButtonElement>("signature-nudge");
  nudge.addEventListener("click", () => {
    sign.focus();
    sign.scrollIntoView({ block: "nearest" });
  });
  // This timer only draws attention. Identical polls must not restart it.
  let reminder: ReturnType<typeof setTimeout> | undefined;
  function offerSignature(ready: boolean) {
    if (ready === (reminder !== undefined)) return;
    for (const back of shortcuts) back.hidden = !ready;
    if (ready) {
      reminder = setTimeout(() => {
        nudge.hidden = false;
      }, 15_000);
    } else {
      clearTimeout(reminder);
      reminder = undefined;
      nudge.hidden = true;
    }
  }
  for (const dialog of dialogs) {
    dialog
      .querySelector<HTMLButtonElement>("[data-close]")
      ?.addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => {
      if (dialogs.some((item) => item.open)) return;
      const target = returnTargets.get(dialog);
      if (
        target?.getClientRects().length &&
        !(target instanceof HTMLButtonElement && target.disabled)
      )
        target.focus();
      else element("application-heading").focus();
    });
  }
  return {
    closeAll,
    offerSignature,
    sync(applicationId?: string) {
      if (current !== applicationId) {
        offerSignature(false);
        closeAll();
      }
      current = applicationId;
    },
  };
}
