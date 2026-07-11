import { useState } from "react";
import { ROOM_CODE_LENGTH, ROOM_CODE_PATTERN_SOURCE, sanitizeRoomCodeInput } from "../collaboration/protocol";
import { isWebSocketCollaborationConfigured } from "../collaboration/transport";
import type { CollaborationController } from "../collaboration/useCollaboration";

type CollaborationPanelProps = CollaborationController;

export function CollaborationPanel({
  roomCode,
  role,
  presence,
  status,
  error,
  createRoom,
  joinRoom,
  leaveRoom,
  endRoom
}: CollaborationPanelProps) {
  const [joinCode, setJoinCode] = useState("");
  const [copyMessage, setCopyMessage] = useState("");
  const isConnected = status === "connected";
  const isConnecting = status === "connecting";
  const modeLabel = isWebSocketCollaborationConfigured() ? "여러 기기 연결" : "이 브라우저에서 시연";

  async function copyRoomCode() {
    if (!roomCode) {
      return;
    }
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard API unavailable");
      }
      await navigator.clipboard.writeText(roomCode);
      setCopyMessage("방 코드를 복사했습니다.");
    } catch {
      setCopyMessage("방 코드를 복사하지 못했습니다.");
    }
  }

  return (
    <section className="collaboration-panel" aria-labelledby="collaboration-heading">
      <div className="collaboration-panel-heading">
        <h3 id="collaboration-heading">협업 연표</h3>
        <span className="collaboration-mode">{modeLabel}</span>
      </div>
      <p className="collaboration-status" aria-live="polite">
        {statusLabel(status, presence, role)}
      </p>

      {isConnected && roomCode ? (
        <div className="collaboration-room-actions">
          <p className="collaboration-room-code" aria-label={`방 코드 ${roomCode}`}>
            <span>방 코드</span>
            <strong>{roomCode}</strong>
          </p>
          <button type="button" className="secondary-button" onClick={() => void copyRoomCode()}>
            코드 복사
          </button>
          {role === "teacher" ? (
            <button type="button" className="danger-button" onClick={endRoom}>
              방 종료
            </button>
          ) : (
            <button type="button" className="secondary-button" onClick={leaveRoom}>
              방 나가기
            </button>
          )}
        </div>
      ) : (
        <div className="collaboration-join-actions">
          <button type="button" className="primary-button teacher-apply-button" disabled={isConnecting} onClick={() => void createRoom()}>
            방 만들기
          </button>
          <label className="sr-only" htmlFor="collaboration-join-code">
            참여 코드
          </label>
          <input
            id="collaboration-join-code"
            className="collaboration-code-input"
            type="text"
            inputMode="text"
            autoComplete="off"
            maxLength={ROOM_CODE_LENGTH}
            pattern={ROOM_CODE_PATTERN_SOURCE}
            value={joinCode}
            placeholder="6자리 코드"
            onChange={(event) => setJoinCode(sanitizeRoomCodeInput(event.target.value))}
          />
          <button type="button" className="secondary-button" disabled={isConnecting || joinCode.length !== ROOM_CODE_LENGTH} onClick={() => void joinRoom(joinCode)}>
            참여
          </button>
        </div>
      )}

      {copyMessage ? <p className="collaboration-feedback" role="status">{copyMessage}</p> : null}
      {error ? <p className="collaboration-error" role="alert">{error}</p> : null}
    </section>
  );
}

function statusLabel(status: CollaborationController["status"], presence: number, role: CollaborationController["role"]): string {
  if (status === "connecting") {
    return "협업방에 연결하는 중입니다.";
  }
  if (status === "connected") {
    return `${role === "teacher" ? "교사로" : "학생으로"} 연결됨 · ${presence}명 참여`;
  }
  if (status === "error") {
    return "협업방 연결을 확인해 주세요.";
  }
  return "방을 만들거나 참여 코드를 입력해 주세요.";
}
