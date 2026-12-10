import type { AtlasEntry } from "./types";
import "./atlas-facts.css";

function hasText(value: string): boolean {
  return value.trim().length > 0;
}

/**
 * Факты о пластины и лицензионная атрибуция.
 * Показываем только поля из manifest.json: автор и лицензию нельзя
 * дополнять или «уточнять» от себя, потому что это юридически значимая
 * информация об источнике.
 */
export function AtlasFacts({ entry }: { entry: AtlasEntry }) {
  const author = hasText(entry.author) ? entry.author.trim() : "не указан";
  const licenseLabel = hasText(entry.license) ? entry.license : "не указана";
  const sourceLabel = hasText(entry.sourceTitle) ? entry.sourceTitle : "не указан";

  return (
    <div className="atlas-facts">
      <dl className="atlas-facts__list">
        <div className="atlas-facts__row">
          <dt className="atlas-facts__term">Автор / правообладатель</dt>
          <dd className="atlas-facts__detail">
            {hasText(entry.author) ? (
              <span>{author}</span>
            ) : (
              <span className="atlas-facts__muted">{author}</span>
            )}
          </dd>
        </div>

        <div className="atlas-facts__row">
          <dt className="atlas-facts__term">Лицензия</dt>
          <dd className="atlas-facts__detail">
            {hasText(entry.licenseUrl) ? (
              <a
                className="atlas-facts__link"
                href={entry.licenseUrl}
                target="_blank"
                rel="noreferrer noopener"
              >
                {licenseLabel}
              </a>
            ) : (
              <span>{licenseLabel}</span>
            )}
          </dd>
        </div>

        <div className="atlas-facts__row">
          <dt className="atlas-facts__term">Исходный файл</dt>
          <dd className="atlas-facts__detail">
            {hasText(entry.pageUrl) ? (
              <a
                className="atlas-facts__link"
                href={entry.pageUrl}
                target="_blank"
                rel="noreferrer noopener"
              >
                {sourceLabel}
              </a>
            ) : (
              <span>{sourceLabel}</span>
            )}
          </dd>
        </div>

        <div className="atlas-facts__row">
          <dt className="atlas-facts__term">Требуется указание автора</dt>
          <dd className="atlas-facts__detail">
            {/* Текстом, а не только цветом: состояние должно читаться без стилей. */}
            <span>{entry.attributionRequired ? "Да" : "Нет"}</span>
          </dd>
        </div>

        <div className="atlas-facts__row">
          <dt className="atlas-facts__term">Производные материалы (ShareAlike)</dt>
          <dd className="atlas-facts__detail">
            <span>{entry.shareAlike ? "Да" : "Нет"}</span>
            {entry.shareAlike ? (
              <span className="atlas-facts__note-inline">
                Изменения и производные материалы должны распространяться на тех же условиях.
              </span>
            ) : null}
          </dd>
        </div>
      </dl>

      <p className="atlas-facts__footer">
        Файл поставляется без изменений. Масштабирование и подсветка выполняются в браузере.
      </p>
    </div>
  );
}
