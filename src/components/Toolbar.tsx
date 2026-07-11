import { useId, useRef } from "react";
import type { ViewMode } from "../types";

const TEACHER_GUIDE_URL =
  "https://github.com/WBmaker2/interactive-history-timeline/blob/main/docs/teacher/classroom-activity-guide.md";

type ToolbarProps = {
  starterPackId: string;
  starterPacks: { id: string; title: string }[];
  viewMode: ViewMode;
  onViewModeChange: (viewMode: ViewMode) => void;
  onExportStarter: (packId: string) => void;
  onApplyStarter: (packId: string) => void;
  onExport: () => void;
  onImportFile: (file: File) => void;
  onReset: () => void;
  onStarterPackChange: (packId: string) => void;
};

export function Toolbar({
  starterPackId,
  starterPacks,
  viewMode,
  onViewModeChange,
  onExportStarter,
  onApplyStarter,
  onExport,
  onImportFile,
  onReset,
  onStarterPackChange
}: ToolbarProps) {
  const importInputId = useId();
  const starterPackSelectId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];

    if (file) {
      onImportFile(file);
      event.target.value = "";
    }
  }

  return (
    <section className="toolbar" aria-label="연표 보기 설정">
      <div className="segmented-control" aria-label="연표 방향">
        <button
          type="button"
          className="segment-button"
          aria-pressed={viewMode === "horizontal"}
          onClick={() => onViewModeChange("horizontal")}
        >
          가로 보기
        </button>
        <button
          type="button"
          className="segment-button"
          aria-pressed={viewMode === "vertical"}
          onClick={() => onViewModeChange("vertical")}
        >
          세로 보기
        </button>
      </div>
      <details className="teacher-tools">
        <summary>교사 도구</summary>
        <div className="teacher-tools-content">
          <a className="teacher-guide-link" href={TEACHER_GUIDE_URL} target="_blank" rel="noreferrer" aria-label="교사용 수업 가이드 바로가기">
            교사용 수업 가이드
          </a>
          <p className="collaboration-roadmap-note">
            현재 버전은 연표 데이터가 이 기기의 브라우저(localStorage)에만 저장됩니다. 다음 단계에서는 교사방 생성 후 조인 코드로 실시간 공동 연표 협업을 제공할 예정입니다.
          </p>
          <div className="toolbar-actions">
            <input
              id={importInputId}
              ref={fileInputRef}
              className="file-input-hidden"
              type="file"
              name="timelineImport"
              accept="application/json,.json"
              aria-hidden="true"
              aria-label="JSON 파일 선택"
              autoComplete="off"
              tabIndex={-1}
              onChange={handleFileChange}
            />
            <label htmlFor={starterPackSelectId} className="sr-only">
              예시 JSON 주제
            </label>
            <select
              id={starterPackSelectId}
              className="starter-pack-select secondary-button"
              value={starterPackId}
              onChange={(event) => onStarterPackChange(event.target.value)}
            >
              {starterPacks.map((pack) => (
                <option key={pack.id} value={pack.id}>
                  {pack.title}
                </option>
              ))}
            </select>
            <button type="button" className="primary-button teacher-apply-button" onClick={() => onApplyStarter(starterPackId)}>
              예시 수업팩 적용
            </button>
            <button type="button" className="secondary-button" onClick={onExportStarter ? () => onExportStarter(starterPackId) : undefined}>
              예시 JSON 받기
            </button>
            <button type="button" className="secondary-button" onClick={() => fileInputRef.current?.click()}>
              JSON 가져오기
            </button>
            <button type="button" className="secondary-button" onClick={onExport}>
              JSON 내보내기
            </button>
            <button type="button" className="danger-button" onClick={onReset}>
              오늘 수업 초기화
            </button>
          </div>
        </div>
      </details>
    </section>
  );
}
