import { useEffect, useRef } from "react";
import type { ReactElement } from "react";
import { useNavigate } from "react-router-dom";
import { Kbd, Modal } from "./ui";

interface KeyboardShortcutsProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface ShortcutRow {
  keys: string[];
  description: string;
}

interface ShortcutGroup {
  title: string;
  items: ShortcutRow[];
}

/** Цели переходов для последовательностей вида "g затем ...". */
const NAV_SEQUENCE_TARGETS: Record<string, string> = {
  h: "/",
  c: "/cases",
  a: "/explain",
  m: "/models",
  v: "/vision",
  s: "/compare",
};

/** Таймаут последовательности: после "g" ждём следующую клавишу не дольше этого времени. */
const SEQUENCE_TIMEOUT_MS = 900;

const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: "Навигация",
    items: [
      { keys: ["G", "H"], description: "Перейти на главную" },
      { keys: ["G", "C"], description: "Перейти к кейсам" },
      { keys: ["G", "A"], description: "Перейти в атлас" },
      { keys: ["G", "M"], description: "Перейти к моделям" },
      { keys: ["G", "V"], description: "Перейти к визору" },
      { keys: ["G", "S"], description: "Перейти к сравнению" },
    ],
  },
  {
    title: "Интерфейс",
    items: [
      { keys: ["?"], description: "Открыть или закрыть окно горячих клавиш" },
      { keys: ["Esc"], description: "Закрыть окно или сбросить последовательность" },
    ],
  },
];

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName.toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select") return true;
  // На случай вложенного редактора внутри contenteditable-контейнера.
  return target.closest("[contenteditable='true']") instanceof HTMLElement;
}

function isQuestionMark(event: KeyboardEvent): boolean {
  // Поддерживаем и символ "?", и физическую клавишу Slash+Shift для разных раскладок.
  return event.key === "?" || (event.code === "Slash" && event.shiftKey);
}

/**
 * Глобальные горячие клавиши интерфейса.
 * Состояние открытия хранится в Layout, чтобы кнопку "?" в оболочке и клавиатуру
 * можно было связать без дублирования логики.
 */
export function KeyboardShortcuts({ open, onOpenChange }: KeyboardShortcutsProps): ReactElement {
  const navigate = useNavigate();
  const pendingSequenceRef = useRef<string | null>(null);
  const sequenceTimerRef = useRef<number | null>(null);

  const clearSequence = (): void => {
    pendingSequenceRef.current = null;
    if (sequenceTimerRef.current !== null) {
      window.clearTimeout(sequenceTimerRef.current);
      sequenceTimerRef.current = null;
    }
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented) return;

      const questionMark = isQuestionMark(event);

      // Модификаторы не участвуют в наших сочетаниях, кроме Shift для "?".
      if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }

      // Не перехватываем ввод текста, чтобы не ломать формы и поиск.
      if (isEditableTarget(event.target)) {
        return;
      }

      if (questionMark) {
        event.preventDefault();
        clearSequence();
        onOpenChange(!open);
        return;
      }

      if (event.key === "Escape") {
        // Если окно открыто, его закрытием занимается Modal (focus trap/Esc).
        // Здесь только сбрасываем незавершённую последовательность.
        if (pendingSequenceRef.current !== null) {
          clearSequence();
        }
        return;
      }

      // При открытом окне навигационные последовательности не выполняем.
      if (open) return;

      const key = event.key.toLowerCase();
      if (key.length !== 1) return;

      if (pendingSequenceRef.current === "g") {
        const target = NAV_SEQUENCE_TARGETS[key];
        clearSequence();
        if (target) {
          event.preventDefault();
          navigate(target);
        }
        return;
      }

      if (key === "g") {
        event.preventDefault();
        pendingSequenceRef.current = "g";
        if (sequenceTimerRef.current !== null) {
          window.clearTimeout(sequenceTimerRef.current);
        }
        sequenceTimerRef.current = window.setTimeout(() => {
          clearSequence();
        }, SEQUENCE_TIMEOUT_MS);
        return;
      }

      // Любая другая одиночная клавиша отменяет незавершённую последовательность.
      if (pendingSequenceRef.current !== null) {
        clearSequence();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      clearSequence();
    };
  }, [navigate, onOpenChange, open]);

  return (
    <Modal
      open={open}
      onClose={() => onOpenChange(false)}
      title="Горячие клавиши"
      size="md"
    >
      <div className="shortcuts-help">
        <p className="shortcuts-help__intro">Нажмите ? в любом месте, чтобы открыть или закрыть эту подсказку.</p>

        {SHORTCUT_GROUPS.map((group) => (
          <section key={group.title} className="shortcuts-help__group" aria-labelledby={`shortcuts-group-${group.title}`}>
            <h3 className="shortcuts-help__group-title" id={`shortcuts-group-${group.title}`}>
              {group.title}
            </h3>
            <dl className="shortcuts-help__list">
              {group.items.map((item) => (
                <div key={`${group.title}-${item.description}`} className="shortcuts-help__row">
                  <dt className="shortcuts-help__keys">
                    {item.keys.map((key, index) => (
                      <span key={`${item.description}-${key}-${index}`} className="shortcuts-help__key-combo">
                        {index > 0 ? <span className="shortcuts-help__sep" aria-hidden="true">затем</span> : null}
                        <Kbd>{key}</Kbd>
                      </span>
                    ))}
                  </dt>
                  <dd className="shortcuts-help__desc">{item.description}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Modal>
  );
}
