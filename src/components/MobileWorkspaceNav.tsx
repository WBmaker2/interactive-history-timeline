export type MobileWorkspaceTab = "input" | "timeline" | "detail";

type MobileWorkspaceNavProps = {
  activeTab: MobileWorkspaceTab;
  onTabChange: (tab: MobileWorkspaceTab) => void;
};

const tabs: { id: MobileWorkspaceTab; label: string }[] = [
  { id: "input", label: "입력" },
  { id: "timeline", label: "연표" },
  { id: "detail", label: "상세" }
];

export function MobileWorkspaceNav({ activeTab, onTabChange }: MobileWorkspaceNavProps) {
  function moveFocus(currentTab: MobileWorkspaceTab, direction: 1 | -1) {
    const currentIndex = tabs.findIndex((tab) => tab.id === currentTab);
    const nextTab = tabs[(currentIndex + direction + tabs.length) % tabs.length];
    onTabChange(nextTab.id);
    document.getElementById(`workspace-tab-${nextTab.id}`)?.focus();
  }

  return (
    <nav className="mobile-workspace-nav" aria-label="작업 공간">
      <div role="tablist" aria-label="작업 공간 보기">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            id={`workspace-tab-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            aria-controls={`workspace-${tab.id}`}
            tabIndex={activeTab === tab.id ? 0 : -1}
            onClick={() => onTabChange(tab.id)}
            onKeyDown={(event) => {
              if (event.key === "ArrowRight") {
                event.preventDefault();
                moveFocus(tab.id, 1);
              }

              if (event.key === "ArrowLeft") {
                event.preventDefault();
                moveFocus(tab.id, -1);
              }
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>
    </nav>
  );
}
