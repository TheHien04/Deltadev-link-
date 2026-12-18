/**
 * Shared clipboard and accessible manual order handoff UI.
 * @module components/OrderHandoffDialog
 */

let dialogSequence = 0;

export async function copyTextToClipboard(value) {
  const text = String(value ?? '');
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Use the selection-based fallback below.
  }

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();

  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  } finally {
    textarea.remove();
  }
  return copied;
}

export function showOrderHandoffFallback({ message, zaloUrl, language, title, helpText }) {
  const isVietnamese = language === 'vi';
  const dialogId = `order-handoff-${++dialogSequence}`;
  const returnFocusTo = document.activeElement;
  const dialog = document.createElement('div');
  dialog.className = 'fixed inset-0 z-[10000] flex items-center justify-center bg-black/60 p-4';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', `${dialogId}-title`);
  dialog.setAttribute('aria-describedby', `${dialogId}-help`);

  const panel = document.createElement('div');
  panel.className = 'w-full max-w-xl rounded-2xl bg-white p-6 shadow-2xl';
  const heading = document.createElement('h2');
  heading.id = `${dialogId}-title`;
  heading.className = 'text-xl font-bold text-gray-900';
  heading.textContent = title;

  const help = document.createElement('p');
  help.id = `${dialogId}-help`;
  help.className = 'mt-2 text-sm text-gray-600';
  help.textContent = helpText;

  const details = document.createElement('textarea');
  details.className = 'mt-4 w-full rounded-lg border border-gray-300 p-3 text-sm';
  details.rows = 10;
  details.readOnly = true;
  details.value = message;
  details.setAttribute('aria-label', isVietnamese ? 'Nội dung yêu cầu đặt hàng' : 'Order request details');

  const actions = document.createElement('div');
  actions.className = 'mt-4 flex flex-wrap justify-end gap-3';
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'rounded-lg bg-gray-100 px-4 py-2 font-semibold text-gray-700';
  close.textContent = isVietnamese ? 'Đóng' : 'Close';

  const open = document.createElement('a');
  open.href = zaloUrl;
  open.target = '_blank';
  open.rel = 'noopener noreferrer';
  open.className = 'rounded-lg bg-primary px-4 py-2 font-semibold text-white';
  open.textContent = isVietnamese ? 'Mở Zalo' : 'Open Zalo';

  const closeDialog = () => {
    dialog.removeEventListener('keydown', handleDialogKeydown);
    dialog.remove();
    if (returnFocusTo instanceof HTMLElement && returnFocusTo.isConnected) returnFocusTo.focus();
  };
  close.addEventListener('click', closeDialog);

  const handleDialogKeydown = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeDialog();
      return;
    }
    if (event.key !== 'Tab') return;

    const focusable = Array.from(dialog.querySelectorAll(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )).filter((node) => node.getClientRects().length > 0);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) {
      event.preventDefault();
    } else if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
      event.preventDefault();
      first.focus();
    }
  };

  actions.append(close, open);
  panel.append(heading, help, details, actions);
  dialog.append(panel);
  dialog.addEventListener('keydown', handleDialogKeydown);
  document.body.append(dialog);
  details.focus();
  details.select();
  return dialog;
}
