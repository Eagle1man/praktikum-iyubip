import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { AtlasEntry } from "./types";
import "./atlas-structure-index.css";

// Полный русский алфавит для панели-якоря; «#» — для терминов не с кириллицы (см. требование).
const ALPHABET = [..."АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ".split(""), "#"] as const;

type TermRef = {
  id: string;
  title: string;
  systemLabel: string;
};

type TermEntry = {
  key: string;
  display: string;
  refs: TermRef[];
};

type LetterGroup = {
  letter: string;
  terms: TermEntry[];
};

function isCyrillicLetter(char: string): boolean {
  return /[А-Яа-яЁё]/.test(char);
}

function buildIndex(entries: AtlasEntry[]): { groups: LetterGroup[]; total: number } {
  // Нормализация и дедупликация без учёта регистра: один ключ — один термин,
  // но ссылки на пластины накапливаются, чтобы не потерять совпадения.
  const map = new Map<string, TermEntry>();

  for (const entry of entries) {
    for (const raw of entry.keywords) {
      const display = raw.trim();
      if (!display) continue;

      const key = display.toLocaleLowerCase("ru");
      const ref: TermRef = {
        id: entry.id,
        title: entry.title,
        systemLabel: entry.systemLabel,
      };

      const existing = map.get(key);
      if (existing) {
        // Термин может встретиться на нескольких пластинах — показываем все ссылки.
        if (!existing.refs.some((r) => r.id === ref.id)) {
          existing.refs.push(ref);
        }
      } else {
        map.set(key, { key, display, refs: [ref] });
      }
    }
  }

  const terms = Array.from(map.values()).sort((a, b) =>
    a.display.localeCompare(b.display, "ru"),
  );

  const byLetter = new Map<string, TermEntry[]>();
  for (const term of terms) {
    const first = term.display[0] ?? "";
    const letter = isCyrillicLetter(first) ? first.toLocaleUpperCase("ru") : "#";
    const list = byLetter.get(letter);
    if (list) {
      list.push(term);
    } else {
      byLetter.set(letter, [term]);
    }
  }

  // Кириллица по алфавиту, группа «#» — в конце, чтобы не смешивать с буквами.
  const letters = Array.from(byLetter.keys()).sort((a, b) => {
    if (a === "#") return 1;
    if (b === "#") return -1;
    return a.localeCompare(b, "ru");
  });

  const groups = letters.map((letter) => ({
    letter,
    terms: byLetter.get(letter) ?? [],
  }));

  return { groups, total: terms.length };
}

export function AtlasStructureIndex({ entries }: { entries: AtlasEntry[] }) {
  const { groups, total } = useMemo(() => buildIndex(entries), [entries]);
  const [activeLetter, setActiveLetter] = useState<string | null>(null);
  const groupRefs = useRef(new Map<string, HTMLElement>());

  const available = useMemo(() => new Set(groups.map((g) => g.letter)), [groups]);

  function setGroupRef(letter: string, node: HTMLElement | null) {
    if (node) {
      groupRefs.current.set(letter, node);
    } else {
      groupRefs.current.delete(letter);
    }
  }

  function scrollToLetter(letter: string) {
    setActiveLetter(letter);
    const el = groupRefs.current.get(letter);
    if (!el) return;

    // Уважение prefers-reduced-motion: плавная прокрутка отключается по настройке системы.
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ block: "start", behavior: reduceMotion ? "auto" : "smooth" });
  }

  return (
    <section className="atlas-index" aria-labelledby="atlas-index-title">
      <header className="atlas-index__header">
        <div className="atlas-index__heading">
          <p className="atlas-index__kicker">Алфавитный указатель</p>
          <h2 className="atlas-index__title" id="atlas-index-title">
            Структуры по всем пластинам
          </h2>
        </div>
        <p className="atlas-index__count" aria-live="polite">
          <span className="atlas-index__count-label">Терминов:</span>{" "}
          <span className="atlas-index__count-value mono">{total}</span>
        </p>
      </header>

      <nav className="atlas-index__letters" aria-label="Буквы алфавита">
        {ALPHABET.map((letter) => {
          const enabled = available.has(letter);
          const active = activeLetter === letter;
          return (
            <button
              key={letter}
              type="button"
              className={`atlas-index__letter${active ? " is-active" : ""}`}
              disabled={!enabled}
              aria-current={active ? "true" : undefined}
              aria-label={`Буква ${letter}`}
              onClick={() => scrollToLetter(letter)}
            >
              {letter}
            </button>
          );
        })}
      </nav>

      {groups.length === 0 ? (
        <p className="atlas-index__empty" role="status">
          Нет терминов для отображения. Добавьте ключевые слова в каталог атласа.
        </p>
      ) : (
        <div className="atlas-index__groups">
          {groups.map((group) => (
            <section
              key={group.letter}
              className="atlas-index__group"
              aria-labelledby={`atlas-index-letter-${group.letter}`}
              ref={(node) => setGroupRef(group.letter, node)}
            >
              <div className="atlas-index__group-head">
                <h3
                  className="atlas-index__group-letter"
                  id={`atlas-index-letter-${group.letter}`}
                >
                  {group.letter}
                </h3>
                <span className="atlas-index__group-count mono">{group.terms.length}</span>
              </div>

              <ul className="atlas-index__terms">
                {group.terms.map((term) => (
                  <li key={term.key} className="atlas-index__term">
                    <span className="atlas-index__term-name">{term.display}</span>
                    <span className="atlas-index__term-refs">
                      {term.refs.map((ref, index) => (
                        <span key={`${term.key}-${ref.id}`} className="atlas-index__ref">
                          {index > 0 && (
                            <span className="atlas-index__ref-sep" aria-hidden="true">
                              {" · "}
                            </span>
                          )}
                          <Link
                            className="atlas-index__ref-link"
                            to={`/explain/${encodeURIComponent(ref.id)}`}
                          >
                            {ref.title}
                          </Link>
                          <span className="atlas-index__ref-system">{ref.systemLabel}</span>
                        </span>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </section>
  );
}
