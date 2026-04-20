import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <main className="app-shell">
      <h1>타임머신 슝슝 우리 반 디지털 역사 연표</h1>
      <p>역사 사건을 추가하고 흐름을 살펴보는 수업 도구를 준비하고 있습니다.</p>
    </main>
  </StrictMode>
);
