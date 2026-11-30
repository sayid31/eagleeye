// src/ui/confirmDialogDom.js
/**
 * Plain-DOM confirm dialog for the surfaces that have no React (the landing and the map): a native modal <dialog>
 * (`showModal()` traps focus, makes the page inert and routes Esc to the `cancel` event). Same behaviour as the React
 * ConfirmDialog: starts on Cancel, Cancel/Esc/backdrop do nothing but close and return focus to the opener, confirm
 * runs the action once and shows the pending label. The look is the page's own CSS on `.gev-confirm*`.
 *
 * @module ui/confirmDialogDom
 */

let dialogSeq = 0;

/**
 * The confirm rule, free of the DOM: the action runs at most once, however many times confirm is pressed. A failed
 * action is reported to `onError` and re-arms the flow; a successful one stays pending (the page is about to leave).
 * @param {{run: () => unknown, onError?: (error: Error) => void}} options
 * @returns {{readonly pending: boolean, confirm: () => Promise<boolean>}} `confirm` resolves true when the action ran and succeeded.
 */
export function createConfirmFlow({ run, onError = () => {} }) {
  let pending = false;
  return {
    get pending() { return pending; },
    async confirm() {
      if (pending) return false;
      pending = true;
      try {
        await run();
        return true;
      } catch (error) {
        pending = false;
        onError(error);
        return false;
      }
    },
  };
}

function node(doc, tag, className, text) {
  const element = doc.createElement(tag);
  element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

/**
 * Open the dialog. Nothing runs until the person presses the confirm button.
 * @param {Document} doc
 * @param {{title: string, body: string, cancelLabel: string, confirmLabel: string, pendingLabel: string,
 *   onConfirm: () => unknown, opener?: HTMLElement | null, onError?: (error: Error) => void}} options
 *   `opener` gets focus back when the dialog closes (default: the element focused now).
 * @returns {HTMLDialogElement}
 */
export function openConfirmDialog(doc, { title, body, cancelLabel, confirmLabel, pendingLabel, onConfirm, opener = null, onError }) {
  dialogSeq += 1;
  const returnTo = opener ?? doc.activeElement;
  const dialog = doc.createElement('dialog');
  dialog.className = 'gev-confirm';
  dialog.setAttribute('role', 'alertdialog');
  dialog.setAttribute('aria-labelledby', `gev-confirm-title-${dialogSeq}`);
  dialog.setAttribute('aria-describedby', `gev-confirm-body-${dialogSeq}`);

  const heading = node(doc, 'h2', 'gev-confirm__title', title);
  heading.id = `gev-confirm-title-${dialogSeq}`;
  const text = node(doc, 'p', 'gev-confirm__body', body);
  text.id = `gev-confirm-body-${dialogSeq}`;
  const cancel = node(doc, 'button', 'gev-confirm__btn', cancelLabel);
  cancel.type = 'button';
  const confirm = node(doc, 'button', 'gev-confirm__btn gev-confirm__btn--danger', confirmLabel);
  confirm.type = 'button';
  const actions = node(doc, 'div', 'gev-confirm__actions');
  actions.append(cancel, confirm);
  const panel = node(doc, 'div', 'gev-confirm__panel');
  panel.append(heading, text, actions);
  dialog.append(panel);

  const flow = createConfirmFlow({
    run: onConfirm,
    onError: (error) => {
      confirm.disabled = false;
      cancel.disabled = false;
      confirm.textContent = confirmLabel;
      onError?.(error);
    },
  });
  cancel.addEventListener('click', () => dialog.close());
  confirm.addEventListener('click', () => {
    if (flow.pending) return;
    confirm.disabled = true;
    cancel.disabled = true;
    confirm.textContent = pendingLabel;
    void flow.confirm();
  });
  // Esc belongs to the dialog: a page-level Esc handler (the landing's narrow-screen menu) must not also act on it.
  dialog.addEventListener('keydown', (event) => { if (event.key === 'Escape') event.stopPropagation(); });
  // Esc while the action runs must not dismiss the dialog.
  dialog.addEventListener('cancel', (event) => { if (flow.pending) event.preventDefault(); });
  // The panel fills the dialog, so a click that lands on the <dialog> itself is a click on the backdrop.
  // Clicks stay inside the dialog: it sits in <body>, and a page-level "click outside" handler (the landing's
  // narrow-screen menu) would otherwise collapse the panel that holds the opener, leaving nowhere to return focus.
  dialog.addEventListener('click', (event) => {
    event.stopPropagation();
    if (event.target === dialog && !flow.pending) dialog.close();
  });
  dialog.addEventListener('close', () => {
    dialog.remove();
    if (returnTo?.isConnected) returnTo.focus();
  });

  doc.body.append(dialog);
  dialog.showModal();
  cancel.focus();
  return dialog;
}
