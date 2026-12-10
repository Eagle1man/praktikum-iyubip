import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { PLATE_URL } from "./assets";
import type { AtlasEntry } from "./types";
import "./atlas-compare.css";

interface AtlasCompareProps {
  entries: AtlasEntry[];
}

type Side = "left" | "right";

function modeLabel(entry: AtlasEntry): string {
  // Тип подачи берём из данных каталога, а не угадываем по файлу.
  return entry.mode === "inline" ? "интерактивная SVG" : "растровое изображение";
}

function pickDefaultIds(entries: AtlasEntry[]): { left: string; right: string } {
  // По умолчанию показываем две разные пластины, чтобы сравнение имело смысл.
  if (entries.length === 0) {
    return { left: "", right: "" };
  }
  if (entries.length === 1) {
    return { left: entries[0].id, right: entries[0].id };
  }
  return { left: entries[0].id, right: entries[1].id };
}

/**
 * Сравнение двух анатомических пластин бок о бок.
 * Показывает только фактические поля каталога — без клинических выводов.
 */
export function AtlasCompare({ entries }: AtlasCompareProps) {
  const defaults = useMemo(() => pickDefaultIds(entries), [entries]);
  const [leftId, setLeftId] = useState(defaults.left);
  const [rightId, setRightId] = useState(defaults.right);
  const [hint, setHint] = useState<string | null>(null);

  const left = entries.find((entry) => entry.id === leftId) ?? entries[0];
  const right = entries.find((entry) => entry.id === rightId) ?? entries[1] ?? entries[0];

  const handleChange = (side: Side, nextId: string) => {
    const otherId = side === "left" ? rightId : leftId;
    if (nextId === otherId) {
      // Не меняем состояние на одинаковое: сравнение двух одинаковых пластин бессмысленно,
      // но и ломать текущий выбор нельзя.
      setHint("Нельзя выбрать одну и ту же пластину для обеих колонок. Выберите другую пластину.");
      return;
    }
    setHint(null);
    if (side === "left") {
      setLeftId(nextId);
    } else {
      setRightId(nextId);
    }
  };

  if (entries.length === 0) {
    return (
      <section className="atlas-compare" aria-label="Сравнение пластин">
        <p className="atlas-compare__empty">Нет пластин для сравнения.</p>
      </section>
    );
  }

  // Если в каталоге всего одна запись, выбор всё равно показываем,
  // но честно сообщаем, что сравнить с другой пластиной пока нечего.
  const onlyOne = entries.length === 1;
  const sameSystem = left && right ? left.systemId === right.systemId : false;

  return (
    <section className="atlas-compare" aria-label="Сравнение пластин">
      <div className="atlas-compare__intro">
        <p className="atlas-compare__kicker">Сравнение</p>
        <h2 className="atlas-compare__title">Две пластины рядом</h2>
        <p className="atlas-compare__lead">
          Сравнение показывает только данные каталога: систему, число подписей, лицензию и тип
          подачи. Клинические выводы по изображениям не делаются.
        </p>
      </div>

      <fieldset className="atlas-compare__picker">
        <legend className="atlas-compare__legend">Выбор пластин</legend>
        <div className="atlas-compare__picker-grid">
          <div className="atlas-compare__field">
            <label className="atlas-compare__label" htmlFor="atlas-compare-left">
              Пластина слева
            </label>
            <select
              id="atlas-compare-left"
              className="atlas-compare__select"
              value={leftId}
              onChange={(event) => handleChange("left", event.target.value)}
            >
              {entries.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.title}
                </option>
              ))}
            </select>
          </div>

          <div className="atlas-compare__field">
            <label className="atlas-compare__label" htmlFor="atlas-compare-right">
              Пластина справа
            </label>
            <select
              id="atlas-compare-right"
              className="atlas-compare__select"
              value={rightId}
              onChange={(event) => handleChange("right", event.target.value)}
            >
              {entries.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        {hint && (
          <p className="atlas-compare__hint" role="status" aria-live="polite">
            {hint}
          </p>
        )}
        {onlyOne && (
          <p className="atlas-compare__hint" role="status">
            В каталоге пока только одна пластина, поэтому сравнить её с другой нельзя.
          </p>
        )}
      </fieldset>

      {left && right && (
        <>
          <div className="atlas-compare__columns">
            <article className="atlas-compare-card" aria-label={`Слева: ${left.title}`}>
              <p className="atlas-compare-card__side">Слева</p>
              <div className="atlas-compare-card__media">
                <img
                  className="atlas-compare-card__img"
                  src={PLATE_URL[left.file]}
                  alt={left.title}
                  loading="lazy"
                />
              </div>
              <div className="atlas-compare-card__body">
                <h3 className="atlas-compare-card__title">{left.title}</h3>
                <dl className="atlas-compare-card__facts">
                  <div className="atlas-compare-card__fact">
                    <dt>Система</dt>
                    <dd>{left.systemLabel}</dd>
                  </div>
                  <div className="atlas-compare-card__fact">
                    <dt>Подписей</dt>
                    <dd className="mono">{left.labelCount}</dd>
                  </div>
                  <div className="atlas-compare-card__fact">
                    <dt>Лицензия</dt>
                    <dd>{left.license}</dd>
                  </div>
                </dl>
                <Link className="atlas-compare-card__link" to={`/explain/${left.id}`}>
                  Открыть пластину
                </Link>
              </div>
            </article>

            <article className="atlas-compare-card" aria-label={`Справа: ${right.title}`}>
              <p className="atlas-compare-card__side">Справа</p>
              <div className="atlas-compare-card__media">
                <img
                  className="atlas-compare-card__img"
                  src={PLATE_URL[right.file]}
                  alt={right.title}
                  loading="lazy"
                />
              </div>
              <div className="atlas-compare-card__body">
                <h3 className="atlas-compare-card__title">{right.title}</h3>
                <dl className="atlas-compare-card__facts">
                  <div className="atlas-compare-card__fact">
                    <dt>Система</dt>
                    <dd>{right.systemLabel}</dd>
                  </div>
                  <div className="atlas-compare-card__fact">
                    <dt>Подписей</dt>
                    <dd className="mono">{right.labelCount}</dd>
                  </div>
                  <div className="atlas-compare-card__fact">
                    <dt>Лицензия</dt>
                    <dd>{right.license}</dd>
                  </div>
                </dl>
                <Link className="atlas-compare-card__link" to={`/explain/${right.id}`}>
                  Открыть пластину
                </Link>
              </div>
            </article>
          </div>

          {sameSystem && (
            <p className="atlas-compare__same-system">
              Обе пластины относятся к системе «{left.systemLabel}».
            </p>
          )}

          <div className="atlas-compare__table-wrap">
            <table className="atlas-compare__table">
              <caption className="atlas-compare__caption">Таблица различий</caption>
              <thead>
                <tr>
                  <th scope="col">Параметр</th>
                  <th scope="col">Слева</th>
                  <th scope="col">Справа</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">Система</th>
                  <td>{left.systemLabel}</td>
                  <td>{right.systemLabel}</td>
                </tr>
                <tr>
                  <th scope="row">Количество подписей</th>
                  <td className="mono">{left.labelCount}</td>
                  <td className="mono">{right.labelCount}</td>
                </tr>
                <tr>
                  <th scope="row">Лицензия</th>
                  <td>{left.license}</td>
                  <td>{right.license}</td>
                </tr>
                <tr>
                  <th scope="row">Тип подачи</th>
                  <td>{modeLabel(left)}</td>
                  <td>{modeLabel(right)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
