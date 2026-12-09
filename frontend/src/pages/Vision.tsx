import { ChangeEvent, FormEvent, useEffect, useState } from "react";
import { DEMO_MODE, analyzeImage } from "../api/client";
import type { VisionResult } from "../types";

const MAX_FILE_BYTES = 8 * 1024 * 1024;

export default function Vision() {
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState<VisionResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0] ?? null;
    setResult(null);
    setError(null);

    if (!selected) {
      setFile(null);
      return;
    }
    if (!selected.type.startsWith("image/")) {
      setError("Можно загрузить только изображение (image/*).");
      setFile(null);
      event.target.value = "";
      return;
    }
    if (selected.size > MAX_FILE_BYTES) {
      setError("Файл больше 8 МБ. Выберите изображение меньшего размера.");
      setFile(null);
      event.target.value = "";
      return;
    }
    setFile(selected);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!file) {
      setError("Сначала выберите изображение.");
      return;
    }
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setResult(await analyzeImage(file, question.trim()));
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Не удалось получить предварительный ответ.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <p className="eyebrow">Vision-лаборатория</p>
          <h1>Изображения</h1>
          <p className="page-lead">
            Загрузите синтетическое учебное изображение и задайте вопрос. Модель
            даёт только предварительный ответ: он требует проверки преподавателем и
            не является диагнозом.
          </p>
        </div>
      </div>

      <div className="notice notice-warning">
        <strong>Только учебные синтетические изображения.</strong> Не загружайте
        снимки, документы или фотографии реальных пациентов: это персональные данные.
      </div>

      {DEMO_MODE && (
        <div className="notice notice-info">
          <strong>Демо-режим.</strong> Реальная vision-модель не подключена: ответ
          детерминированный и не анализирует пиксели.
        </div>
      )}

      <div className="vision-layout">
        <form className="card vision-form" onSubmit={handleSubmit}>
          <div className="panel-header">
            <h2>Новый запрос</h2>
            <span className="badge badge-muted">изображение + вопрос</span>
          </div>

          <label className="field" htmlFor="vision-file">
            <span className="field__label">Изображение (image/*, до 8 МБ)</span>
            <input
              id="vision-file"
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              disabled={busy}
            />
          </label>

          {previewUrl && (
            <figure className="vision-preview">
              <img src={previewUrl} alt="Предпросмотр загруженного изображения" />
              <figcaption className="hint">
                {file?.name} · {Math.max(1, Math.round((file?.size ?? 0) / 1024))} КБ
              </figcaption>
            </figure>
          )}

          <label className="field" htmlFor="vision-question">
            <span className="field__label">Вопрос по изображению</span>
            <textarea
              id="vision-question"
              className="message-input"
              rows={3}
              placeholder="Например: что видно на учебном изображении? Опишите области, которые стоит проверить."
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              disabled={busy}
            />
          </label>

          <div className="vision-form__actions">
            <button
              type="submit"
              className="btn btn-primary"
              disabled={busy || !file}
            >
              {busy ? "Анализируем…" : "Получить предварительный ответ"}
            </button>
            <span className="hint">Ответ предварительный и требует проверки.</span>
          </div>

          {error && (
            <div className="notice notice-error" role="alert">
              {error}
            </div>
          )}
        </form>

        <aside className="side-panel">
          <section className="card card-muted">
            <h2>Что делает лаборатория</h2>
            <ul className="plain-list">
              <li>Принимает синтетическое учебное изображение.</li>
              <li>Задаёт по нему вопрос vision-модели через backend.</li>
              <li>Показывает предварительный ответ и его ограничения.</li>
            </ul>
          </section>
          <section className="card card-muted">
            <h2>Чего она не делает</h2>
            <ul className="plain-list">
              <li>Не ставит диагноз и не назначает лечение.</li>
              <li>Не заменяет врача или преподавателя.</li>
              <li>Не принимает итоговых решений.</li>
            </ul>
          </section>
        </aside>
      </div>

      {result && (
        <section className="card vision-result" aria-live="polite">
          <div className="panel-header">
            <h2>Предварительный ответ</h2>
            <div className="badge-row">
              {result.provisional && (
                <span className="badge badge-warning">Предварительно</span>
              )}
              {result.requires_verification && (
                <span className="badge badge-muted">Требует проверки</span>
              )}
            </div>
          </div>

          <p className="vision-result__answer">{result.answer}</p>
          <p className="vision-result__meta">
            Провайдер: {result.provider} · Модель: {result.model}
          </p>

          <div className="notice notice-warning">{result.disclaimer}</div>

          {result.limitations.length > 0 && (
            <>
              <h3 className="subheading">Ограничения</h3>
              <ul className="plain-list">
                {result.limitations.map((limitation) => (
                  <li key={limitation}>{limitation}</li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
    </div>
  );
}
