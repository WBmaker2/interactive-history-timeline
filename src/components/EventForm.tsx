import { useEffect, useId, useRef, useState } from "react";
import { EventImage } from "./EventImage";
import { compressImageFile } from "../lib/imageProcessing";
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
  yearInputRef?: React.RefObject<HTMLInputElement | null>;
};

const groupColors = [
  { value: "blue", label: "파랑" },
  { value: "green", label: "초록" },
  { value: "amber", label: "호박" },
  { value: "rose", label: "핑크" },
  { value: "violet", label: "보라" },
  { value: "slate", label: "회색" }
] as const;

export function EventForm({
  errorMessage,
  initialInput,
  mode = "add",
  resetKey = "add",
  onSubmit,
  onCancel,
  yearInputRef
}: EventFormProps) {
  const [input, setInput] = useState<EventInput>(blankInput);
  const yearId = useId();
  const titleId = useId();
  const descriptionId = useId();
  const imageFileId = useId();
  const imageUrlId = useId();
  const imageHelpId = useId();
  const imageStatusId = useId();
  const groupNameId = useId();
  const groupColorId = useId();
  const categoryId = useId();
  const [isImageProcessing, setIsImageProcessing] = useState(false);
  const [imageMessage, setImageMessage] = useState("");
  const imageOperationGenerationRef = useRef(0);

  useEffect(() => {
    imageOperationGenerationRef.current += 1;
    const nextGroupColor = initialInput?.groupColor ?? "blue";
    setInput({
      ...blankInput,
      ...(initialInput ? initialInput : {}),
      groupColor: nextGroupColor
    });
    setIsImageProcessing(false);
    setImageMessage("");

    return () => {
      imageOperationGenerationRef.current += 1;
    };
  }, [resetKey]);

  function updateField(field: keyof EventInput, value: string) {
    setInput((current) => ({ ...current, [field]: value }));
  }

  function cancelImageProcessing() {
    imageOperationGenerationRef.current += 1;
    setIsImageProcessing(false);
  }

  function handleReset() {
    cancelImageProcessing();
    setInput(blankInput);
    setImageMessage("");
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
    if (isImageProcessing) {
      return;
    }

    const added = onSubmit(input);

    if (added) {
      cancelImageProcessing();
      setInput(blankInput);
      setImageMessage("");
    }
  }

  async function handleImageFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      return;
    }

    const operationGeneration = imageOperationGenerationRef.current + 1;
    imageOperationGenerationRef.current = operationGeneration;
    setIsImageProcessing(true);
    setImageMessage("");
    const result = await compressImageFile(file);

    if (operationGeneration !== imageOperationGenerationRef.current) {
      return;
    }

    setIsImageProcessing(false);

    if (!result.ok) {
      setImageMessage(result.message);
      return;
    }

    updateField("imageUrl", result.value);
    setImageMessage("이미지를 준비했습니다.");
  }

  function handleRemoveImage() {
    cancelImageProcessing();
    updateField("imageUrl", "");
    setImageMessage("이미지를 제거했습니다.");
  }

  const submitLabel = mode === "edit" ? "사건 저장" : "사건 추가";
  const heading = mode === "edit" ? "사건 수정" : "새 사건 추가";
  const imageStatusMessage = isImageProcessing ? "이미지 처리 중…" : imageMessage;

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
          ref={yearInputRef}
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

      <details className="optional-event-fields" role="group" aria-label="모둠·이미지 추가 정보">
        <summary>모둠·이미지 추가 정보</summary>
        <div className="optional-event-fields-content">
          <div
            className="image-upload-field"
            role="group"
            aria-labelledby={imageFileId}
            aria-busy={isImageProcessing}
          >
            <span id={imageFileId}>사건 이미지</span>
            <label className="image-upload-button" data-processing={isImageProcessing}>
              <span>이미지 파일 선택</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                aria-describedby={`${imageHelpId} ${imageStatusId}`}
                onChange={handleImageFile}
              />
            </label>
            <p id={imageHelpId} className="image-upload-help">
              JPEG, PNG, WebP · 원본 5MB 이하 · 자동으로 180KB 이하로 저장
            </p>
            {input.imageUrl ? (
              <div className="image-upload-preview">
                <EventImage
                  src={input.imageUrl}
                  alt="선택한 이미지 미리보기"
                  width={160}
                  height={96}
                  fallbackClassName="image-preview-badge"
                />
                <button className="secondary-button image-remove-button" type="button" onClick={handleRemoveImage}>
                  이미지 제거
                </button>
              </div>
            ) : null}
          </div>
          <p
            id={imageStatusId}
            className="image-upload-status"
            role={imageStatusMessage ? "status" : undefined}
            aria-label="이미지 처리 상태"
            aria-live="polite"
            aria-atomic="true"
          >
            {imageStatusMessage}
          </p>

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
              onChange={(event) => {
                cancelImageProcessing();
                updateField("imageUrl", event.target.value);
                setImageMessage("");
              }}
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

          <fieldset className="group-color-fieldset" aria-labelledby={groupColorId}>
            <legend id={groupColorId}>그룹 색상</legend>
            <div className="color-swatch-list" role="radiogroup" aria-label="그룹 색상">
              {groupColors.map((color) => (
                <label className={`color-swatch token-${color.value}`} key={color.value}>
                  <input
                    type="radio"
                    name="groupColor"
                    value={color.value}
                    checked={(input.groupColor ?? "blue") === color.value}
                    onChange={(event) => updateField("groupColor", event.target.value)}
                  />
                  <span className="color-swatch-dot" aria-hidden="true" />
                  <span>{color.label}</span>
                </label>
              ))}
            </div>
          </fieldset>
        </div>
      </details>

      {errorMessage ? (
        <p className="form-message error" role="alert">
          {errorMessage}
        </p>
      ) : null}

      <div className="form-actions">
        <button
          className="primary-button"
          type="submit"
          disabled={isImageProcessing}
          aria-disabled={isImageProcessing}
        >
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
