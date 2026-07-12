import { useEffect, useRef } from "react";
import { APP_UPDATES } from "../data/appUpdates";

type UpdateHistoryProps = {
  isOpen: boolean;
  onRequestClose: () => void;
};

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
      onCancel={(event) => {
        event.preventDefault();
        onRequestClose();
      }}
      onClose={onRequestClose}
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
            <li key={update.date}>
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
