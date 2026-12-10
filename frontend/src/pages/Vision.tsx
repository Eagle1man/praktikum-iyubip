import { type ChangeEvent, type DragEvent, type FormEvent, useEffect, useId, useRef, useState } from "react";
import { DEMO_MODE, analyzeImage } from "../api/client";
import { Badge, Button, Callout, EmptyState, Field, SectionHeader } from "../components/ui";
import type { VisionResult } from "../types";
import "./Vision.css";

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ACCEPTED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const ACCEPT_ATTR = "image/jpeg,image/png,image/webp";
const MAX_QUESTION_LENGTH = 500;

const QUESTION_PRESETS = [
  "Опиши, что видно на схеме",
  "Есть ли подписи и стрелки?",
  "Какие структуры обозначены?",
  "Какие элементы и надписи можно прочитать?",
] as const;

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} КБ`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

function validateFile(selected: File): string | null {
  if (!ACCEPTED_MIME_TYPES.has(selected.type)) {
    return "Поддерживаются только JPEG, PNG и WebP.";
  }
  if (selected.size > MAX_FILE_BYTES) {
    return "Файл больше 5 МБ. Выберите изображение меньшего размера.";
  }
  return null;
}

function UploadIcon() {
  return (
    <svg
      className="vision-dropzone__icon"
      width="32"
      height="32"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M12 3v10m0-10 4 4m-4-4-4 4M5 15v2a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-2"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="square"
      />
      <path d="M4 12h2m12 0h2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="square" />
    </svg>
  );
}

export default function Vision() {
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState<VisionResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const clearSelectedFile = () => {
    setFile(null);
    setResult(null);
    setFileError(null);
    setError(null);
    if (inputRef.current) {
      inputRef.current.value = "";
    }
  };

  const applySelectedFile = (selected: File | null) => {
    setResult(null);
    setError(null);

    if (!selected) {
      setFile(null);
      setFileError(null);
      return;
    }

    const validationError = validateFile(selected);
    if (validationError) {
      setFile(null);
      setFileError(validationError);
      if (inputRef.current) {
        inputRef.current.value = "";
      }
      return;
    }

    setFileError(null);
    setFile(selected);
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0] ?? null;
    applySelectedFile(selected);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!busy) {
      setDragOver(true);
    }
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) {
      return;
    }
    setDragOver(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOver(false);
    if (busy) {
      return;
    }
    const selected = event.dataTransfer.files?.[0] ?? null;
    applySelectedFile(selected);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedQuestion = question.trim();
    if (!file) {
      setFileError("Сначала выберите изображение.");
      return;
    }
    if (!trimmedQuestion) {
      setError("Введите вопрос по изображению.");
      return;
    }

    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setResult(await analyzeImage(file, trimmedQuestion));
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Не удалось получить предварительный ответ.",
      );
    } finally {
      setBusy(false);
    }
  };

  const questionLength = question.length;
  const canSubmit = Boolean(file) && question.trim().length > 0 && !busy;

  return (
    <div className="vision-page">
      <header className="vision-header">
        <p className="kicker">VISION · ВСПОМОГАТЕЛЬНО</p>
        <h1 className="vision-title">Анализ учебных изображений</h1>
        <p className="vision-lead">
          Лаборатория помогает разобрать учебную схему или изображение: описать видимые элементы,
          подписи и структуру. Результат — опора для разбора, а не готовое заключение.
        </p>
        <div className="vision-header__notices">
          <Callout tone="warning" title="Предварительный ответ">
            Учебная симуляция, не медицинское изделие. Результат предварительный и не является диагнозом. Окончательное решение принимает преподаватель/квалифицированный специалист.
          </Callout>
          <p className="vision-mode-note mono" aria-label="Режим работы">
            <span className="vision-mode-note__label">Режим</span>
            <span className="vision-mode-note__value">
              {DEMO_MODE ? "mock · реальные модели не подключены" : "серверный · ответ зависит от подключённой модели"}
            </span>
          </p>
        </div>
      </header>

      <div className="vision-layout">
        <div className="vision-workspace">
          <form className="vision-form panel" onSubmit={handleSubmit} noValidate>
            <div className="panel__header">
              <div className="panel__heading">
                <p className="kicker">01 / ВВОД</p>
                <h2 className="panel__title">Изображение и вопрос</h2>
                <p className="panel__subtitle">
                  Загрузите учебный материал и уточните, что нужно проверить.
                </p>
              </div>
              <Badge tone="neutral" variant="outline" mono>
                ЛОКАЛЬНО
              </Badge>
            </div>

            <div className="panel__body vision-form__body">
              <div className="vision-field">
                <div className="vision-field__header">
                  <span className="vision-field__label">Изображение</span>
                  <span className="vision-field__meta mono">JPEG, PNG, WebP · до 5 МБ</span>
                </div>

                <div
                  className={[
                    "vision-dropzone",
                    dragOver ? "is-dragover" : "",
                    file ? "has-file" : "",
                    busy ? "is-busy" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                >
                  <input
                    ref={inputRef}
                    id={inputId}
                    className="sr-only vision-dropzone__input"
                    type="file"
                    accept={ACCEPT_ATTR}
                    onChange={handleFileChange}
                    disabled={busy}
                    aria-describedby={`${inputId}-hint`}
                  />
                  <label htmlFor={inputId} className="vision-dropzone__label">
                    <UploadIcon />
                    <span className="vision-dropzone__text">
                      <span className="vision-dropzone__title">
                        Перетащите изображение или выберите файл
                      </span>
                      <span className="vision-dropzone__hint" id={`${inputId}-hint`}>
                        Учебная схема, фото макета или снимок для разбора. Файл обрабатывается только для ответа.
                      </span>
                    </span>
                    <span className="vision-dropzone__cta" aria-hidden="true">
                      Выбрать файл
                    </span>
                  </label>
                </div>

                {fileError ? (
                  <Callout tone="danger" role="alert" className="vision-inline-alert">
                    {fileError}
                  </Callout>
                ) : null}

                {file && previewUrl ? (
                  <div className="vision-preview">
                    <div className="vision-preview__frame">
                      <img
                        src={previewUrl}
                        alt="Предпросмотр загруженного учебного изображения"
                        className="vision-preview__image"
                      />
                    </div>
                    <div className="vision-preview__meta">
                      <div className="vision-preview__file">
                        <span className="vision-preview__name" title={file.name}>
                          {file.name}
                        </span>
                        <span className="vision-preview__size mono">{formatBytes(file.size)}</span>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={clearSelectedFile}
                        disabled={busy}
                      >
                        Убрать
                      </Button>
                    </div>
                  </div>
                ) : null}
              </div>

              <div className="vision-field">
                <Field
                  label="Что проверить на изображении?"
                  htmlFor={`${inputId}-question`}
                  hint={<span className="mono">{questionLength}/{MAX_QUESTION_LENGTH}</span>}
                >
                  <textarea
                    id={`${inputId}-question`}
                    className="vision-textarea"
                    rows={4}
                    maxLength={MAX_QUESTION_LENGTH}
                    placeholder="Например: какие элементы схемы подписаны и как они связаны?"
                    value={question}
                    onChange={(event) => setQuestion(event.target.value)}
                    disabled={busy}
                  />
                </Field>

                <div className="vision-presets" aria-label="Примеры вопросов">
                  <span className="vision-presets__label mono">Примеры</span>
                  <div className="vision-presets__list">
                    {QUESTION_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        className="vision-preset"
                        onClick={() => setQuestion(preset)}
                        disabled={busy}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {error ? (
                <Callout tone="danger" role="alert" title="Не удалось выполнить анализ">
                  {error}
                </Callout>
              ) : null}

              <div className="vision-actions">
                <Button type="submit" variant="primary" loading={busy} disabled={!canSubmit}>
                  Проанализировать
                </Button>
                <p className="vision-actions__note mono">
                  Изображение обрабатывается в памяти и не сохраняется.
                </p>
              </div>
            </div>
          </form>
        </div>

        <aside className="vision-result-column" aria-label="Результат анализа">
          <section className="panel vision-result-panel">
            <div className="panel__header">
              <div className="panel__heading">
                <p className="kicker">02 / РЕЗУЛЬТАТ</p>
                <h2 className="panel__title">Предварительный ответ</h2>
                <p className="panel__subtitle">Ответ модели по загруженному изображению.</p>
              </div>
              {result ? (
                <Badge tone="accent" variant="soft" mono>
                  ПРЕДВАРИТЕЛЬНО
                </Badge>
              ) : null}
            </div>

            <div className="panel__body">
              <div className="vision-result" aria-live="polite" aria-busy={busy}>
                {busy ? (
                  <div className="vision-result__loading" role="status">
                    <span className="vision-result__spinner" aria-hidden="true" />
                    <p className="vision-result__loading-text">Готовим предварительный ответ…</p>
                  </div>
                ) : null}

                {!busy && !result ? (
                  <EmptyState
                    title="Результата пока нет"
                    text="Выберите изображение, задайте вопрос и нажмите «Проанализировать»."
                  />
                ) : null}

                {!busy && result ? (
                  <div className="vision-result__content">
                    <p className="vision-result__answer">{result.answer}</p>

                    <dl className="vision-result__meta">
                      <div className="vision-result__meta-item">
                        <dt>Провайдер</dt>
                        <dd className="mono">{result.provider}</dd>
                      </div>
                      <div className="vision-result__meta-item">
                        <dt>Модель</dt>
                        <dd className="mono">{result.model}</dd>
                      </div>
                    </dl>

                    {result.limitations.length > 0 ? (
                      <div className="vision-result__limitations">
                        <h3 className="vision-result__subheading">Ограничения</h3>
                        <ul className="vision-result__list">
                          {result.limitations.map((limitation) => (
                            <li key={limitation}>{limitation}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    <div className="vision-result__disclaimer">
                      <p className="vision-result__disclaimer-label mono">Дисклеймер</p>
                      <p className="vision-result__disclaimer-text">{result.disclaimer}</p>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          </section>
        </aside>
      </div>

      <section className="vision-boundaries" aria-labelledby="vision-boundaries-title">
        <SectionHeader
          eyebrow="ГРАНИЦЫ ИНСТРУМЕНТА"
          title="Что делает и чего не делает лаборатория"
          lead="Инструмент помогает в учебном разборе изображения. Он не заменяет клиническую оценку и проверку преподавателем."
          id="vision-boundaries-title"
        />
        <div className="vision-boundaries__grid">
          <div className="vision-boundary-card">
            <p className="vision-boundary-card__kicker mono">Не делает</p>
            <ul className="vision-boundary-list">
              <li>Не ставит диагноз и не назначает лечение.</li>
              <li>Не заменяет специалиста или преподавателя.</li>
              <li>Не оценивает качество снимка как медицинское заключение.</li>
            </ul>
          </div>
          <div className="vision-boundary-card vision-boundary-card--can">
            <p className="vision-boundary-card__kicker mono">Можно использовать</p>
            <ul className="vision-boundary-list">
              <li>Описывать видимые элементы учебной схемы.</li>
              <li>Помогать находить подписи, стрелки и обозначения.</li>
              <li>Фиксировать структуры для обсуждения на занятии.</li>
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}
