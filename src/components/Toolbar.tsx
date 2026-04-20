import type { ViewMode } from "../types";

type ToolbarProps = {
  viewMode: ViewMode;
  onViewModeChange: (viewMode: ViewMode) => void;
};

export function Toolbar({ viewMode, onViewModeChange }: ToolbarProps) {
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
    </section>
  );
}
