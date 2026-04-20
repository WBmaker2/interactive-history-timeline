import { useId, useState } from "react";
import type { EventInput } from "../types";

const initialInput: EventInput = {
  year: "",
  title: "",
  description: "",
  imageUrl: ""
};

type EventFormProps = {
  errorMessage?: string;
  onSubmit: (input: EventInput) => boolean;
};

export function EventForm({ errorMessage, onSubmit }: EventFormProps) {
  const [input, setInput] = useState<EventInput>(initialInput);
  const yearId = useId();
  const titleId = useId();
  const descriptionId = useId();
  const imageUrlId = useId();

  function updateField(field: keyof EventInput, value: string) {
    setInput((current) => ({ ...current, [field]: value }));
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const added = onSubmit(input);

    if (added) {
      setInput(initialInput);
    }
  }

  return (
    <form className="event-form" aria-label="역사 사건 추가" onSubmit={handleSubmit}>
      <div className="panel-heading">
        <p className="eyebrow">모둠 조사 입력</p>
        <h2>새 사건 추가</h2>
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
          placeholder="https://example.com/image.jpg…"
          value={input.imageUrl}
          onChange={(event) => updateField("imageUrl", event.target.value)}
        />
      </label>

      {errorMessage ? (
        <p className="form-message error" role="alert">
          {errorMessage}
        </p>
      ) : null}

      <button className="primary-button" type="submit">
        사건 추가
      </button>
    </form>
  );
}
