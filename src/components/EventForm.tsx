import { useEffect, useId, useState } from "react";
import { IMPORT_LIMITS } from "../lib/timeline";
import type { EventInput } from "../types";

const blankInput: EventInput = {
  year: "",
  title: "",
  description: "",
  imageUrl: "",
  groupName: "",
  category: "",
  groupColor: "blue"
};

type EventFormProps = {
  errorMessage?: string;
  mode?: "add" | "edit";
  initialInput?: EventInput;
  resetKey?: string;
  onCancel?: () => void;
  onSubmit: (input: EventInput) => boolean;
};

export function EventForm({
  errorMessage,
  initialInput,
  mode = "add",
  resetKey = "add",
  onSubmit,
  onCancel
}: EventFormProps) {
  const [input, setInput] = useState<EventInput>(blankInput);
  const yearId = useId();
  const titleId = useId();
  const descriptionId = useId();
  const imageUrlId = useId();
  const groupNameId = useId();
  const groupColorId = useId();
  const categoryId = useId();

  useEffect(() => {
    const nextGroupColor = initialInput?.groupColor ?? "blue";
    setInput({
      ...blankInput,
      ...(initialInput ? initialInput : {}),
      groupColor: nextGroupColor
    });
  }, [resetKey]);

  function updateField(field: keyof EventInput, value: string) {
    setInput((current) => ({ ...current, [field]: value }));
  }

  function handleReset() {
    setInput(blankInput);
  }

  function handleCancel() {
    handleReset();
    onCancel?.();
  }

  function toInputField(value: string | undefined) {
    return value ?? "";
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const added = onSubmit(input);

    if (added) {
      setInput(blankInput);
    }
  }

  const submitLabel = mode === "edit" ? "사건 저장" : "사건 추가";
  const heading = mode === "edit" ? "사건 수정" : "새 사건 추가";

  return (
    <form className="event-form" aria-label="역사 사건 추가" onSubmit={handleSubmit}>
      <div className="panel-heading">
        <p className="eyebrow">모둠 조사 입력</p>
        <h2>{heading}</h2>
      </div>

      <label className="field" htmlFor={yearId}>
        <span>연도</span>
        <input
          id={yearId}
          name="year"
          type="number"
          inputMode="numeric"
          autoComplete="off"
          placeholder="예: 1450…"
          value={input.year}
          onChange={(event) => updateField("year", event.target.value)}
        />
      </label>

      <label className="field" htmlFor={titleId}>
        <span>사건 이름</span>
        <input
          id={titleId}
          name="title"
          type="text"
          autoComplete="off"
          maxLength={IMPORT_LIMITS.title}
          placeholder="예: 측우기 정리…"
          value={input.title}
          onChange={(event) => updateField("title", event.target.value)}
        />
      </label>

      <label className="field" htmlFor={descriptionId}>
        <span>설명</span>
        <textarea
          id={descriptionId}
          name="description"
          autoComplete="off"
          maxLength={IMPORT_LIMITS.description}
          placeholder="사건의 뜻과 흐름을 짧게 적어 보세요…"
          value={input.description}
          onChange={(event) => updateField("description", event.target.value)}
        />
      </label>

      <label className="field" htmlFor={imageUrlId}>
        <span>이미지 URL 선택</span>
        <input
          id={imageUrlId}
          name="imageUrl"
          type="url"
          inputMode="url"
          autoComplete="off"
          maxLength={IMPORT_LIMITS.imageSource}
          placeholder="https://example.com/image.jpg…"
          value={input.imageUrl}
          onChange={(event) => updateField("imageUrl", event.target.value)}
        />
      </label>

      <label className="field" htmlFor={groupNameId}>
        <span>그룹 이름</span>
        <input
          id={groupNameId}
          name="groupName"
          type="text"
          autoComplete="off"
          maxLength={IMPORT_LIMITS.groupName}
          placeholder="예: 1조"
          value={toInputField(input.groupName)}
          onChange={(event) => updateField("groupName", event.target.value)}
        />
      </label>

      <label className="field" htmlFor={categoryId}>
        <span>카테고리</span>
        <input
          id={categoryId}
          name="category"
          type="text"
          autoComplete="off"
          maxLength={IMPORT_LIMITS.category}
          placeholder="예: 정치, 문화, 전쟁"
          value={toInputField(input.category)}
          onChange={(event) => updateField("category", event.target.value)}
        />
      </label>

      <label className="field" htmlFor={groupColorId}>
        <span>그룹 색상</span>
        <select
          id={groupColorId}
          name="groupColor"
          value={input.groupColor ?? "blue"}
          onChange={(event) => updateField("groupColor", event.target.value)}
        >
          <option value="blue">파랑</option>
          <option value="green">초록</option>
          <option value="amber">호박</option>
          <option value="rose">핑크</option>
          <option value="violet">보라</option>
          <option value="slate">회색</option>
        </select>
      </label>

      {errorMessage ? (
        <p className="form-message error" role="alert">
          {errorMessage}
        </p>
      ) : null}

      <div className="form-actions">
        <button className="primary-button" type="submit">
          {submitLabel}
        </button>

        {mode === "edit" ? (
          <button className="secondary-button" type="button" onClick={handleCancel}>
            입력 취소
          </button>
        ) : null}
      </div>
    </form>
  );
}
