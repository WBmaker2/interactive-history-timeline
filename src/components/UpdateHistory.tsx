import { useEffect, useRef, type KeyboardEvent } from "react";
import { APP_UPDATES } from "../data/appUpdates";

const FOCUSABLE_CONTROL_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[contenteditable='true']",
  "[tabindex]:not([tabindex='-1'])"
].join(",");

type UpdateHistoryProps = {
  isOpen: boolean;
  onRequestClose: () => void;
};

function isActuallyTabbable(element: HTMLElement, dialog: HTMLDialogElement) {
  if (
    element.tabIndex < 0 ||
    element.hasAttribute("disabled") ||
    element.matches(":disabled") ||
    element.closest("[hidden], [inert], [aria-hidden='true']")
  ) {
    return false;
  }

  const view = element.ownerDocument.defaultView;
  for (let current: HTMLElement | null = element; current && current !== dialog; current = current.parentElement) {
    const style = view?.getComputedStyle(current);
    if (style?.display === "none" || style?.visibility === "hidden" || style?.visibility === "collapse") {
      return false;
    }
  }

  return true;
}

function keepTabFocusInsideDialog(event: KeyboardEvent<HTMLDialogElement>) {
  if (event.key !== "Tab") {
    return;
  }

  const dialog = event.currentTarget;
  const controls = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_CONTROL_SELECTOR)).filter(
    (element) => isActuallyTabbable(element, dialog)
  );

  if (controls.length === 0) {
    event.preventDefault();
    dialog.focus();
    return;
  }

  const firstControl = controls[0];
  const lastControl = controls[controls.length - 1];
  const activeElement = document.activeElement;
  const shouldWrap =
    controls.length === 1 ||
    (event.shiftKey
      ? activeElement === firstControl || !dialog.contains(activeElement)
      : activeElement === lastControl || !dialog.contains(activeElement));

  if (shouldWrap) {
    event.preventDefault();
    (event.shiftKey ? lastControl : firstControl).focus();
  }
}

export function UpdateHistory({ isOpen, onRequestClose }: UpdateHistoryProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }

    if (isOpen) {
      previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      if (!dialog.open) {
        dialog.showModal();
      }
      closeButtonRef.current?.focus();
      return;
    }

    if (dialog.open) {
      dialog.close();
    }
    previousFocusRef.current?.focus();
  }, [isOpen]);

  return (
    <dialog
      ref={dialogRef}
      className="update-history-dialog"
      aria-labelledby="update-history-heading"
      tabIndex={-1}
      onCancel={(event) => {
        event.preventDefault();
        onRequestClose();
      }}
      onClose={onRequestClose}
      onKeyDown={keepTabFocusInsideDialog}
    >
      <div className="update-history-dialog-content">
        <div className="update-history-dialog-heading">
          <div>
            <p className="eyebrow">앱 기록</p>
            <h2 id="update-history-heading">업데이트 내역</h2>
          </div>
          <button
            ref={closeButtonRef}
            className="update-history-close"
            type="button"
            aria-label="업데이트 내역 닫기"
            title="업데이트 내역 닫기"
            onClick={onRequestClose}
          >
            <span aria-hidden="true">X</span>
          </button>
        </div>

        <ol className="update-history-list">
          {APP_UPDATES.map((update) => (
            <li key={`${update.date}-${update.title}`}>
              <div className="update-history-meta">
                <time dateTime={update.date}>{update.date}</time>
                <span>{update.kind}</span>
              </div>
              <h3>{update.title}</h3>
              <ul>
                {update.details.map((detail) => (
                  <li key={detail}>{detail}</li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </div>
    </dialog>
  );
}
