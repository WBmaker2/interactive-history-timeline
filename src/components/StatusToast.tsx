import { useEffect } from "react";

type StatusToastProps = {
  tone: "success" | "neutral" | "error";
  message: string;
  onDismiss: () => void;
};

export function StatusToast({ tone, message, onDismiss }: StatusToastProps) {
  useEffect(() => {
    if (tone === "error") {
      return;
    }

    const timeoutId = window.setTimeout(onDismiss, 4000);
    return () => window.clearTimeout(timeoutId);
  }, [message, onDismiss, tone]);

  return (
    <div className={`status-toast ${tone}`} role={tone === "error" ? "alert" : "status"}>
      <p>{message}</p>
      <button type="button" className="status-toast-close" onClick={onDismiss} aria-label="상태 메시지 닫기">
        닫기
      </button>
    </div>
  );
}
