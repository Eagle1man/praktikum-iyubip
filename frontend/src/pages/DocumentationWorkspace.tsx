import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ApiError,
  approveDocumentSet,
  createDocumentSet,
  exportDocumentSet,
  getDocumentSet,
  listDocumentSets,
  parseDocumentFile,
  updateDocumentSet,
} from "../api/client";
import {
  formatDateRu,
  formatDateTimeRu,
  formsToUpdate,
  getApprovalIssues,
  getRecordDefaults,
  PIPELINE_RULES,
  validateDocumentRecord,
} from "../api/documentEngine";
import type { ChatReply } from "../api/chatIntake";
import { DEMO_MODE, fetchMe, type AuthUser } from "../auth/session";
import { Badge, Callout, Card, EmptyState, Skeleton } from "../components/ui";
import DocumentationChat from "./DocumentationChat";
import type {
  DocumentDraftForm,
  DocumentParseResult,
  DocumentRecord,
  DocumentSet,
  DocumentSetStatus,
  DocumentSetSummary,
  DocumentSourceKind,
} from "../types";
import "./DocumentationWorkspace.css";

const ROLE_LABELS: Record<string, string> = {
  student: "Студент",
  teacher: "Преподаватель",
  methodist: "Методист",
  admin: "Администратор",
};

function defaultSignerRole(user: AuthUser | null): string {
  if (!user) return "Специалист (учебно)";
  return ROLE_LABELS[user.role] ?? "Специалист (учебно)";
}

function statusLabel(status: DocumentSetStatus): string {
  if (status === "approved") return "Подписан специалистом";
  if (status === "reviewed") return "Проверено, не подписано";
  return "Черновик";
}

function statusTone(status: DocumentSetStatus): "accent" | "info" | "muted" {
  if (status === "approved") return "accent";
  if (status === "reviewed") return "info";
  return "muted";
}

function isAuthError(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 401 || error.status === 403);
}

function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim()) return error.message;
  return fallback;
}

function sourceLabel(kind: DocumentSourceKind, filename: string | null | undefined): string {
  if (kind === "upload") return filename ? `Файл: ${filename}` : "Загруженный файл";
  return "Запись вручную";
}

function countIssues(forms: DocumentDraftForm[]): {
  unreviewedForms: number;
  needsCheck: number;
  emptyWithoutComment: number;
} {
  let unreviewedForms = 0;
  let needsCheck = 0;
  let emptyWithoutComment = 0;
  for (const form of forms) {
    if (!form.reviewed) unreviewedForms += 1;
    for (const field of form.fields) {
      const empty = field.value.trim() === "";
      const needs = field.status === "requires_verification" || empty;
      if (needs && !field.human_checked) needsCheck += 1;
      if (empty && !field.comment.trim()) emptyWithoutComment += 1;
    }
  }
  return { unreviewedForms, needsCheck, emptyWithoutComment };
}

function downloadHtml(filename: string, html: string): void {
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function recordValueForDisplay(value: string): string {
  return value.trim() || "—";
}

function printFieldValue(value: string): string {
  return value.trim() || "— (ТРЕБУЕТ ПРОВЕРКИ)";
}

function formatIsoNow(): string {
  return formatDateTimeRu(new Date().toISOString());
}

export default function DocumentationWorkspace() {
  const [authStatus, setAuthStatus] = useState<"loading" | "ready" | "anonymous">(
    DEMO_MODE ? "ready" : "loading",
  );
  const [user, setUser] = useState<AuthUser | null>(null);

  const [record, setRecord] = useState<DocumentRecord>(() => getRecordDefaults());
  const [sourceKind, setSourceKind] = useState<DocumentSourceKind>("manual");
  const [sourceFilename, setSourceFilename] = useState<string | null>(null);
  const [sourceText, setSourceText] = useState<string | null>(null);
  const [parseResult, setParseResult] = useState<DocumentParseResult | null>(null);
  const [parseBusy, setParseBusy] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [parseNotice, setParseNotice] = useState<string | null>(null);
  const [recordErrors, setRecordErrors] = useState<Record<string, string>>({});

  const [currentSet, setCurrentSet] = useState<DocumentSet | null>(null);
  const [forms, setForms] = useState<DocumentDraftForm[]>([]);
  const [titleInput, setTitleInput] = useState("");
  const [dirty, setDirty] = useState(false);
  const [saveBusy, setSaveBusy] = useState(false);
  const [approveBusy, setApproveBusy] = useState(false);
  const [exportBusyId, setExportBusyId] = useState<string | null>(null);
  const [generateBusy, setGenerateBusy] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [openBusyId, setOpenBusyId] = useState<string | null>(null);

  const [signerName, setSignerName] = useState("");
  const [signerRole, setSignerRole] = useState("Специалист (учебно)");
  const [signComment, setSignComment] = useState("");
  const [confirmSign, setConfirmSign] = useState(false);
  const [signerTouched, setSignerTouched] = useState(false);

  const [sets, setSets] = useState<DocumentSetSummary[]>([]);
  const [setsLoading, setSetsLoading] = useState(false);
  const [setsError, setSetsError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const draftsRef = useRef<HTMLDivElement | null>(null);
  const recordFormRef = useRef<HTMLFormElement | null>(null);

  const canUseWorkspace = DEMO_MODE || authStatus === "ready";

  const refreshList = useCallback(async () => {
    if (!DEMO_MODE && authStatus !== "ready") return;
    setSetsLoading(true);
    setSetsError(null);
    try {
      const items = await listDocumentSets();
      setSets(items);
    } catch (error) {
      if (isAuthError(error)) {
        setAuthStatus("anonymous");
        setSetsError("Сессия истекла или нет доступа. Войдите снова, чтобы работать с комплектами.");
      } else {
        setSetsError(errorMessage(error, "Не удалось загрузить сохранённые комплекты."));
      }
    } finally {
      setSetsLoading(false);
    }
  }, [authStatus]);

  useEffect(() => {
    if (DEMO_MODE) return;
    let cancelled = false;
    async function loadUser() {
      setAuthStatus("loading");
      try {
        const me = await fetchMe();
        if (cancelled) return;
        if (me) {
          setUser(me);
          setAuthStatus("ready");
        } else {
          setUser(null);
          setAuthStatus("anonymous");
        }
      } catch {
        if (cancelled) return;
        setUser(null);
        setAuthStatus("anonymous");
      }
    }
    void loadUser();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!user || signerTouched) return;
    setSignerName((prev) => (prev.trim() ? prev : user.display_name));
    setSignerRole((prev) => {
      const trimmed = prev.trim();
      if (!trimmed || trimmed === "Специалист (учебно)") return defaultSignerRole(user);
      return prev;
    });
  }, [user, signerTouched]);

  useEffect(() => {
    if (!canUseWorkspace) return;
    void refreshList();
  }, [canUseWorkspace, refreshList]);

  const readiness = useMemo(() => countIssues(forms), [forms]);
  const localIssues = useMemo(
    () => getApprovalIssues(forms, signerName, signerRole, confirmSign),
    [forms, signerName, signerRole, confirmSign],
  );

  function scrollToDrafts() {
    window.requestAnimationFrame(() => {
      window.setTimeout(() => {
        draftsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 50);
    });
  }

  function resetToNewDraft() {
    setRecord(getRecordDefaults());
    setSourceKind("manual");
    setSourceFilename(null);
    setSourceText(null);
    setParseResult(null);
    setParseError(null);
    setParseNotice(null);
    setRecordErrors({});
    setCurrentSet(null);
    setForms([]);
    setTitleInput("");
    setDirty(false);
    setSaveMessage(null);
    setActionError(null);
    setConfirmSign(false);
    setSignComment("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function handleRecordChange(key: string, value: string) {
    setRecord((prev) => ({ ...prev, [key]: value }));
    setRecordErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setSaveMessage(null);
  }

  function handleFillExample() {
    const next: DocumentRecord = { ...getRecordDefaults() };
    for (const field of PIPELINE_RULES.record_fields) {
      if (field.type === "select") {
        const options = field.options ?? [];
        const example = field.example?.trim() ?? "";
        if (example && options.includes(example)) {
          next[field.key] = example;
        } else {
          next[field.key] = options.find((option) => option.trim() !== "") ?? "";
        }
      } else {
        next[field.key] = field.example ?? "";
      }
    }
    setRecord(next);
    setRecordErrors({});
    setSourceKind("manual");
    setSourceFilename(null);
    setSourceText(null);
    setParseResult(null);
    setParseNotice(null);
    setParseError(null);
    setSaveMessage(null);
    setActionError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function handleClearRecord() {
    setRecord(getRecordDefaults());
    setRecordErrors({});
    setSourceKind("manual");
    setSourceFilename(null);
    setSourceText(null);
    setParseResult(null);
    setParseNotice(null);
    setParseError(null);
    setSaveMessage(null);
    setActionError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function handleFileChange(file: File | null) {
    if (!file) return;
    if (!DEMO_MODE && authStatus !== "ready") {
      setParseError("Войдите, чтобы загружать файл и формировать комплекты.");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    setParseBusy(true);
    setParseError(null);
    setParseNotice(null);
    setActionError(null);
    try {
      const result = await parseDocumentFile(file);
      const nextRecord: DocumentRecord = { ...getRecordDefaults(), ...result.suggested };
      setRecord(nextRecord);
      setSourceKind("upload");
      setSourceFilename(result.filename);
      setSourceText(result.extracted_text);
      setParseResult(result);
      setRecordErrors({});
      setCurrentSet(null);
      setForms([]);
      setTitleInput("");
      setDirty(false);
      setSaveMessage(null);
      setConfirmSign(false);
      setSignComment("");
      setParseNotice("Файл разобран. Проверьте поля записи и нажмите «Сформировать черновики».");
    } catch (error) {
      if (isAuthError(error)) {
        setParseError("Сессия истекла или нет доступа. Войдите снова и повторите загрузку файла.");
        setAuthStatus("anonymous");
      } else {
        setParseError(errorMessage(error, "Не удалось разобрать файл."));
      }
    } finally {
      setParseBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function generateFromRecord(
    candidate: DocumentRecord,
    source: { kind: DocumentSourceKind; filename: string | null; text: string | null },
  ): Promise<boolean> {
    setActionError(null);
    setSaveMessage(null);

    if (!DEMO_MODE && authStatus !== "ready") {
      setActionError("Войдите, чтобы сформировать комплект документов.");
      return false;
    }

    const { errors, normalized } = validateDocumentRecord(candidate);
    if (Object.keys(errors).length > 0) {
      setRecordErrors(errors);
      setActionError("Проверьте поля записи: есть ошибки или незаполненные обязательные поля.");
      window.requestAnimationFrame(() => {
        recordFormRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
      return false;
    }

    setGenerateBusy(true);
    try {
      const created = await createDocumentSet({
        record: normalized,
        source_kind: source.kind,
        source_filename: source.kind === "upload" ? source.filename : null,
        source_text: source.kind === "upload" ? source.text : null,
      });
      setRecord(normalized);
      setCurrentSet(created);
      setForms(created.forms);
      setTitleInput(created.title);
      setDirty(false);
      setConfirmSign(false);
      setSignComment("");
      setSaveMessage(null);
      setActionError(null);
      await refreshList();
      scrollToDrafts();
      return true;
    } catch (error) {
      if (isAuthError(error)) {
        setActionError("Сессия истекла или нет доступа. Войдите снова, чтобы сформировать комплект.");
        setAuthStatus("anonymous");
      } else {
        setActionError(errorMessage(error, "Не удалось сформировать комплект документов."));
      }
      return false;
    } finally {
      setGenerateBusy(false);
    }
  }

  function handleGenerate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void generateFromRecord(record, { kind: sourceKind, filename: sourceFilename, text: sourceText });
  }

  // Ответ ассистента применяется к записи; если запись полная и комплект ещё не
  // открыт, черновики формируются сразу. Сообщения чата не сохраняются в БД:
  // в комплект попадают только распознанные поля записи.
  async function handleChatReply(reply: ChatReply): Promise<string | null> {
    if (reply.action === "reset") {
      resetToNewDraft();
      return null;
    }
    if (reply.action === "example") {
      handleFillExample();
      return null;
    }
    if (reply.hasNewValues) {
      setRecord({ ...getRecordDefaults(), ...reply.merged });
      setRecordErrors({});
      // Источник загруженного файла не затираем: чат мог лишь дополнить
      // запись, и provenance файла должна сохраниться в комплекте.
      setParseResult(null);
      setParseNotice(null);
      setParseError(null);
      setSaveMessage(null);
      setActionError(null);
    }
    if (reply.action === "generate") {
      const ok = await generateFromRecord(reply.merged, {
        kind: sourceKind,
        filename: sourceFilename,
        text: sourceText,
      });
      if (ok) {
        return "Черновики 5 форм готовы. Проверьте поля каждой формы, отметьте формы как проверенные и подпишите комплект вручную в блоке «Проверка и подпись специалиста».";
      }
      return "Не удалось сформировать черновики: проверьте сообщение об ошибке и нажмите «Сформировать черновики».";
    }
    return null;
  }

  function updateFormById(formId: string, updater: (form: DocumentDraftForm) => DocumentDraftForm) {
    setForms((prev) =>
      prev.map((form) => {
        if (form.id !== formId) return form;
        return updater(form);
      }),
    );
    setDirty(true);
    setSaveMessage(null);
    setActionError(null);
  }

  function updateField(
    formId: string,
    fieldKey: string,
    patch: Partial<Pick<DocumentDraftForm["fields"][number], "value" | "human_checked" | "comment">>,
  ) {
    updateFormById(formId, (form) => ({
      ...form,
      fields: form.fields.map((field) => {
        if (field.key !== fieldKey) return field;
        return { ...field, ...patch };
      }),
    }));
  }

  function handleTitleChange(value: string) {
    setTitleInput(value);
    setDirty(true);
    setSaveMessage(null);
  }

  async function handleSave() {
    if (!currentSet || currentSet.status === "approved") return;
    setSaveBusy(true);
    setActionError(null);
    try {
      const payload = { ...formsToUpdate(forms), title: titleInput.trim() || undefined };
      const updated = await updateDocumentSet(currentSet.id, payload);
      setCurrentSet(updated);
      setForms(updated.forms);
      setTitleInput(updated.title);
      setDirty(false);
      setSaveMessage(`Сохранено: ${formatIsoNow()}`);
      await refreshList();
    } catch (error) {
      if (isAuthError(error)) {
        setActionError("Сессия истекла или нет доступа. Войдите снова, чтобы сохранить изменения.");
        setAuthStatus("anonymous");
      } else {
        setActionError(errorMessage(error, "Не удалось сохранить изменения комплекта."));
      }
    } finally {
      setSaveBusy(false);
    }
  }

  async function handleApprove() {
    if (!currentSet || currentSet.status === "approved") return;
    setActionError(null);
    setSaveMessage(null);

    const issues = getApprovalIssues(forms, signerName, signerRole, confirmSign);
    if (issues.length > 0) {
      setActionError(`Подписание невозможно: ${issues.join(" ")}`);
      return;
    }

    setApproveBusy(true);
    try {
      let workingSet = currentSet;
      if (dirty || titleInput.trim() !== currentSet.title) {
        const payload = { ...formsToUpdate(forms), title: titleInput.trim() || undefined };
        workingSet = await updateDocumentSet(currentSet.id, payload);
        setCurrentSet(workingSet);
        setForms(workingSet.forms);
        setTitleInput(workingSet.title);
        setDirty(false);
      }

      const approved = await approveDocumentSet(workingSet.id, {
        confirm: true,
        signer_name: signerName.trim(),
        signer_role: signerRole.trim(),
        comment: signComment.trim() || undefined,
      });
      setCurrentSet(approved);
      setForms(approved.forms);
      setTitleInput(approved.title);
      setDirty(false);
      setConfirmSign(false);
      setSaveMessage("Комплект подписан специалистом.");
      await refreshList();
    } catch (error) {
      if (isAuthError(error)) {
        setActionError("Сессия истекла или нет доступа. Войдите снова. Введённые данные сохранены на экране.");
        setAuthStatus("anonymous");
      } else {
        setActionError(errorMessage(error, "Не удалось подписать комплект. Введённые данные сохранены на экране."));
      }
    } finally {
      setApproveBusy(false);
    }
  }

  async function handleExport(setId: string) {
    setExportBusyId(setId);
    setActionError(null);
    try {
      const result = await exportDocumentSet(setId);
      downloadHtml(result.filename, result.html);
    } catch (error) {
      if (isAuthError(error)) {
        setActionError("Сессия истекла или нет доступа. Войдите снова, чтобы скачать HTML.");
        setAuthStatus("anonymous");
      } else {
        setActionError(errorMessage(error, "Не удалось скачать HTML комплекта."));
      }
    } finally {
      setExportBusyId(null);
    }
  }

  async function handleOpenSet(setId: string) {
    setOpenBusyId(setId);
    setActionError(null);
    setSaveMessage(null);
    try {
      const loaded = await getDocumentSet(setId);
      setCurrentSet(loaded);
      setForms(loaded.forms);
      setTitleInput(loaded.title);
      setDirty(false);
      setConfirmSign(false);
      setSignComment("");
      setParseResult(null);
      setParseNotice(null);
      setParseError(null);
      setRecordErrors({});
      setRecord({ ...getRecordDefaults(), ...(loaded.record ?? {}) });
      setSourceKind(loaded.source_kind);
      setSourceFilename(loaded.source_filename);
      setSourceText(loaded.source_text);
      scrollToDrafts();
    } catch (error) {
      if (isAuthError(error)) {
        setActionError("Сессия истекла или нет доступа. Войдите снова, чтобы открыть комплект.");
        setAuthStatus("anonymous");
      } else {
        setActionError(errorMessage(error, "Не удалось открыть комплект."));
      }
    } finally {
      setOpenBusyId(null);
    }
  }
  const showLoginGate = !DEMO_MODE && authStatus === "anonymous";
  const showAuthLoading = !DEMO_MODE && authStatus === "loading";

  const recordFieldError = (key: string) => recordErrors[key];

  const isApproved = currentSet?.status === "approved";
  const canEditForms = Boolean(currentSet) && !isApproved;
  const canSave = Boolean(currentSet) && !isApproved && dirty && !saveBusy && !approveBusy;
  const canApprove = Boolean(currentSet) && !isApproved && !saveBusy && !approveBusy;

  const eventType = (record.event_type ?? "").trim();
  const showEventTypeWarning = eventType !== "" && eventType !== "Профилактическая прививка";

  return (
    <section className="docws" aria-labelledby="docws-title">
      <div className="docws-screen">
        <header className="docws-header">
          <div className="docws-header__main">
            <p className="docws-eyebrow">Учебный рабочий стол</p>
            <h2 className="docws-title" id="docws-title">Рабочий стол документов</h2>
            <p className="docws-lead">
              Опишите учебную запись в чате с ассистентом, загрузите файл или заполните форму — система соберёт
              черновики 5 связанных форм. Каждое поле и подпись проверяет специалист.
            </p>
          </div>
          <div className="docws-header__meta" aria-label="Режим хранения">
            <span className="docws-header__meta-label">режим</span>
            <span className="docws-header__meta-value">{DEMO_MODE ? "Демо-режим (браузер)" : "Режим ВМ: backend + SQLite"}</span>
            <span className="docws-header__meta-sub">
              {DEMO_MODE ? "localStorage браузера" : "локальная БД на сервере"}
            </span>
          </div>
        </header>

        <Callout tone="warning" title="Дисклеймер" className="docws-callout">
          <p className="docws-callout__text">{PIPELINE_RULES.disclaimer}</p>
        </Callout>

        <div className="docws-notes" role="note" aria-label="Важные ограничения">
          <p className="docws-note">
            <span className="docws-note__dot" aria-hidden="true" />
            <span>Данные хранятся локально: на ВМ — в SQLite (backend), в статическом демо — в localStorage браузера. Не вводите реальные персональные данные.</span>
          </p>
          {DEMO_MODE ? (
            <p className="docws-note docws-note--demo">
              <span className="docws-note__dot" aria-hidden="true" />
              <span>Демо-режим: комплекты сохраняются только в этом браузере (localStorage). На ВМ с backend — в локальной SQLite.</span>
            </p>
          ) : null}
        </div>

        {showAuthLoading ? (
          <div className="docws-auth-loading" aria-live="polite">
            <Skeleton lines={1} height={12} width="28%" />
            <Skeleton lines={2} height={14} />
            <span className="sr-only">Проверяем вход в систему…</span>
          </div>
        ) : null}

        {showLoginGate ? (
          <Callout tone="info" title="Нужен вход" className="docws-callout">
            <p className="docws-callout__text">Войдите, чтобы работать с документами.</p>
            <p className="docws-callout__text">
              <Link className="docws-link" to="/login" state={{ from: "/documentation" }}>Войти</Link>
            </p>
          </Callout>
        ) : null}

        <div className="docws-grid">
          <Card as="section" className="docws-card" aria-labelledby="docws-source-title">
            <div className="docws-card__head">
              <p className="docws-step">Шаг 1</p>
              <h3 className="docws-card__title" id="docws-source-title">Источник записи</h3>
              <p className="docws-card__lead">Напишите ассистенту, что нужно подготовить, загрузите файл или заполните учебную запись вручную. Система использует только указанные данные и никогда не додумывает факты.</p>
            </div>

            <DocumentationChat
              record={record}
              disabled={!canUseWorkspace || generateBusy || approveBusy || saveBusy || parseBusy}
              canAutoGenerate={!currentSet || currentSet.status === "approved"}
              onReply={handleChatReply}
            />

            <div className="docws-source">
              <div className="docws-source__upload">
                <p className="docws-subtitle">Загрузить файл</p>
                <p className="docws-hint">
                  До 1 МБ. TXT, MD, CSV, JSON, DOCX. PDF — только текстовый слой (упрощённо); сканы и изображения без OCR не разбираются — заполните запись вручную.
                </p>
                <div className="docws-file">
                  <input
                    ref={fileInputRef}
                    id="docws-file"
                    className="docws-file__input"
                    type="file"
                    accept=".txt,.md,.markdown,.csv,.json,.docx,.pdf"
                    onChange={(e) => {
                      const file = e.target.files?.[0] ?? null;
                      void handleFileChange(file);
                    }}
                    disabled={parseBusy || (!DEMO_MODE && authStatus !== "ready")}
                  />
                  <label htmlFor="docws-file" className={`docws-file__label${parseBusy ? " is-busy" : ""}`}>
                    <span className="docws-file__label-main">{parseBusy ? "Разбираем файл…" : "Выбрать файл"}</span>
                    <span className="docws-file__label-sub">TXT / MD / CSV / JSON / DOCX / PDF</span>
                  </label>
                </div>

                {parseError ? (
                  <Callout tone="danger" title="Ошибка разбора файла" className="docws-inline-callout">
                    <p className="docws-callout__text">{parseError}</p>
                  </Callout>
                ) : null}

                {parseNotice ? (
                  <p className="docws-parse-notice" role="status" aria-live="polite">{parseNotice}</p>
                ) : null}

                {parseResult ? (
                  <div className="docws-parse-result" aria-label="Результат разбора файла">
                    <div className="docws-parse-result__meta">
                      <span className="docws-parse-result__name">{parseResult.filename}</span>
                      <span className="docws-parse-result__size mono">{parseResult.text_length} симв.</span>
                    </div>
                    {parseResult.warnings.length > 0 ? (
                      <div className="docws-parse-result__block">
                        <p className="docws-parse-result__label">Предупреждения</p>
                        <ul className="docws-plain-list">
                          {parseResult.warnings.map((warning, index) => (
                            <li key={index}>{warning}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                    {parseResult.matches.length > 0 ? (
                      <div className="docws-parse-result__block">
                        <p className="docws-parse-result__label">Распознанные поля</p>
                        <ul className="docws-matches">
                          {parseResult.matches.map((match) => (
                            <li key={`${match.key}-${match.value}`} className="docws-match">
                              <div className="docws-match__row">
                                <span className="docws-match__key">{match.label}</span>
                                <span className="docws-match__value">{match.value}</span>
                              </div>
                              <p className="docws-match__evidence">{match.evidence}</p>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                    {parseResult.missing_required.length > 0 ? (
                      <p className="docws-missing" role="status">
                        Не найдено обязательных полей: {parseResult.missing_required.join(", ")} — заполните вручную.
                      </p>
                    ) : null}
                    <details className="docws-details">
                      <summary className="docws-details__summary">Показать извлечённый текст</summary>
                      <pre className="docws-pre">{parseResult.extracted_text || "Текст не извлечён."}</pre>
                    </details>
                  </div>
                ) : null}
              </div>

              <div className="docws-source__form">
                <div className="docws-source__form-head">
                  <div>
                    <p className="docws-subtitle">Запись вручную / проверка данных</p>
                    <p className="docws-hint">Проверьте поля после разбора файла или заполните запись вручную. Поля с * обязательны.</p>
                  </div>
                  <div className="docws-source__form-actions">
                    <button type="button" className="btn btn--secondary btn--sm" onClick={handleFillExample} disabled={!DEMO_MODE && authStatus !== "ready"}>
                      Подставить пример
                    </button>
                    <button type="button" className="btn btn--ghost btn--sm" onClick={handleClearRecord}>
                      Очистить
                    </button>
                  </div>
                </div>

                <form id="docws-record-form" ref={recordFormRef} className="docws-form" onSubmit={handleGenerate} noValidate>
                  {PIPELINE_RULES.record_fields.map((field) => {
                    const value = record[field.key] ?? "";
                    const err = recordFieldError(field.key);
                    const fieldId = `docws-${field.key}`;
                    const hintId = `docws-${field.key}-hint`;
                    const errId = `docws-${field.key}-err`;
                    const describedBy = [field.hint ? hintId : null, err ? errId : null].filter(Boolean).join(" ") || undefined;
                    return (
                      <div className={`docws-field${err ? " is-error" : ""}`} key={field.key}>
                        <label className="docws-label" htmlFor={fieldId}>
                          {field.label}{field.required ? <span className="docws-required"> *</span> : null}
                        </label>
                        {field.type === "select" ? (
                          <select
                            id={fieldId}
                            name={field.key}
                            className="docws-input"
                            value={value}
                            required={field.required}
                            aria-invalid={Boolean(err)}
                            aria-describedby={describedBy}
                            onChange={(e) => handleRecordChange(field.key, e.target.value)}
                          >
                            {(field.options ?? []).map((option) => (
                              <option key={option || "__empty"} value={option}>
                                {option || "— выберите —"}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            id={fieldId}
                            name={field.key}
                            className="docws-input"
                            type={field.type === "date" ? "date" : "text"}
                            value={value}
                            required={field.required}
                            placeholder={field.placeholder}
                            aria-invalid={Boolean(err)}
                            aria-describedby={describedBy}
                            onChange={(e) => handleRecordChange(field.key, e.target.value)}
                          />
                        )}
                        {field.hint ? <p className="docws-hint docws-hint--field" id={hintId}>{field.hint}</p> : null}
                        {err ? <p className="docws-error" id={errId} role="alert">{err}</p> : null}
                      </div>
                    );
                  })}

                  <div className="docws-form__footer">
                    <button
                      type="submit"
                      className="btn btn--primary"
                      disabled={generateBusy || (!DEMO_MODE && authStatus !== "ready")}
                    >
                      {generateBusy ? "Формируем…" : "Сформировать черновики"}
                    </button>
                    <p className="docws-form__footer-note">После формирования появятся 5 черновиков. Автоматическая подпись запрещена.</p>
                  </div>
                </form>
              </div>
            </div>
          </Card>
        </div>
        <div className="docws-drafts" ref={draftsRef} aria-labelledby="docws-drafts-title">
          <div className="docws-drafts__head">
            <div>
              <p className="docws-step">Шаг 2</p>
              <h3 className="docws-section-title" id="docws-drafts-title">Черновики комплекта</h3>
              <p className="docws-card__lead">Проверьте поля каждой формы, отметьте проверку и подпишите комплект как специалист. Подпись фиксирует факт проверки человеком.</p>
            </div>
          </div>

          {actionError ? (
            <Callout tone="danger" title="Действие не выполнено" className="docws-inline-callout">
              <p className="docws-callout__text">{actionError}</p>
            </Callout>
          ) : null}

          {saveMessage ? (
            <p className="docws-save-message" role="status" aria-live="polite">{saveMessage}</p>
          ) : null}

          {!currentSet || forms.length === 0 ? (
            <EmptyState
              title="Черновики ещё не сформированы"
              text="Черновики появятся после формирования записи. Заполните шаг 1 и нажмите «Сформировать черновики»."
            />
          ) : (
            <div className="docws-drafts__body">
              <Card as="div" className="docws-setbar">
                <div className="docws-setbar__main">
                  <div className="docws-setbar__title-row">
                    <label className="docws-label" htmlFor="docws-title-input">Название комплекта</label>
                    <div className="docws-setbar__badges">
                      <Badge tone={statusTone(currentSet.status)} variant="soft">
                        {statusLabel(currentSet.status)}
                      </Badge>
                      <Badge tone="neutral" variant="outline" mono>v{currentSet.version}</Badge>
                    </div>
                  </div>
                  <input
                    id="docws-title-input"
                    className="docws-input docws-input--title"
                    type="text"
                    value={titleInput}
                    onChange={(e) => handleTitleChange(e.target.value)}
                    disabled={isApproved}
                    maxLength={300}
                  />
                  <div className="docws-setbar__meta">
                    <span>Источник: {sourceLabel(currentSet.source_kind, currentSet.source_filename)}</span>
                    <span>Создан: {formatDateTimeRu(currentSet.created_at)}</span>
                    <span>Обновлён: {formatDateTimeRu(currentSet.updated_at)}</span>
                  </div>
                </div>
                <div className="docws-setbar__actions">
                  <button type="button" className="btn btn--secondary" onClick={() => window.print()}>
                    Печать / PDF
                  </button>
                  <button
                    type="button"
                    className="btn btn--secondary"
                    onClick={() => void handleExport(currentSet.id)}
                    disabled={exportBusyId === currentSet.id}
                  >
                    {exportBusyId === currentSet.id ? "Готовим HTML…" : "Скачать HTML"}
                  </button>
                  <button type="button" className="btn btn--ghost" onClick={resetToNewDraft}>
                    Новый комплект
                  </button>
                </div>
              </Card>

              {isApproved ? (
                <Callout tone="success" title="Подписан специалистом" className="docws-inline-callout">
                  <p className="docws-callout__text">
                    Подписан специалистом: {currentSet.approved_by_name ?? "—"}, {currentSet.approved_by_role ?? "—"}, {currentSet.approved_at ? formatDateTimeRu(currentSet.approved_at) : "—"}.
                    Изменение и повторная подпись запрещены. Для исправлений сформируйте новый комплект.
                  </p>
                  {currentSet.sign_comment ? (
                    <p className="docws-callout__text">Комментарий к подписи: {currentSet.sign_comment}</p>
                  ) : null}
                </Callout>
              ) : null}

              {showEventTypeWarning ? (
                <Callout tone="warning" title="Проверьте применимость шаблона" className="docws-inline-callout">
                  <p className="docws-callout__text">
                    Выбрано событие, отличное от профилактической прививки: комплект построен по учебному шаблону прививочной записи — проверьте применимость (ТРЕБУЕТ ПРОВЕРКИ).
                  </p>
                </Callout>
              ) : null}

              <ol className="docws-form-list" aria-label="Черновики форм">
                {forms.map((form, formIndex) => {
                  const formStatus = form.reviewed ? "Проверено" : "Не проверено";
                  const formStatusTone = form.reviewed ? "info" : "muted";
                  return (
                    <li key={form.id} className="docws-form-list__item">
                      <Card as="article" className="docws-draft-card" data-form-id={form.id}>
                        <div className="docws-draft-card__head">
                          <div className="docws-draft-card__identity">
                            <span className="docws-draft-card__index mono">{String(formIndex + 1).padStart(2, "0")}</span>
                            <span className="docws-draft-card__code mono">{form.code}</span>
                            <h4 className="docws-draft-card__title">{form.title}</h4>
                          </div>
                          <Badge tone={isApproved ? "accent" : formStatusTone} variant="soft">
                            {isApproved ? "Подписано" : formStatus}
                          </Badge>
                        </div>
                        <p className="docws-draft-card__note">{form.note}</p>

                        <div className="docws-fields">
                          {form.fields.map((field) => {
                            const fieldId = `docws-${form.id}-${field.key}`;
                            const commentId = `${fieldId}-comment`;
                            const checkId = `${fieldId}-checked`;
                            const valueEmpty = field.value.trim() === "";
                            const needsCheck = field.status === "requires_verification" || valueEmpty;
                            return (
                              <div className="docws-draft-field" key={field.key} data-field-key={field.key}>
                                <div className="docws-draft-field__top">
                                  <label className="docws-label" htmlFor={fieldId}>
                                    {field.label}{field.required ? <span className="docws-required"> *</span> : null}
                                  </label>
                                  <div className="docws-draft-field__badges">
                                    {field.status === "requires_verification" ? (
                                      <Badge tone="muted" variant="soft" className="docws-badge-verify">ТРЕБУЕТ ПРОВЕРКИ</Badge>
                                    ) : null}
                                    {field.human_checked ? (
                                      <Badge tone="info" variant="outline">Проверено</Badge>
                                    ) : null}
                                  </div>
                                </div>
                                {field.key === "comment" || field.label.toLowerCase().includes("комментар") ? (
                                  <textarea
                                    id={fieldId}
                                    className="docws-input docws-input--textarea"
                                    rows={2}
                                    value={field.value}
                                    disabled={!canEditForms}
                                    onChange={(e) => updateField(form.id, field.key, { value: e.target.value })}
                                  />
                                ) : (
                                  <input
                                    id={fieldId}
                                    className="docws-input"
                                    type="text"
                                    value={field.value}
                                    disabled={!canEditForms}
                                    onChange={(e) => updateField(form.id, field.key, { value: e.target.value })}
                                  />
                                )}
                                <p className="docws-source-note">{field.source_note}</p>

                                {needsCheck ? (
                                  <div className="docws-checkrow">
                                    <label className="docws-check" htmlFor={checkId}>
                                      <input
                                        id={checkId}
                                        type="checkbox"
                                        checked={field.human_checked}
                                        disabled={!canEditForms}
                                        onChange={(e) => updateField(form.id, field.key, { human_checked: e.target.checked })}
                                      />
                                      <span>Проверено специалистом</span>
                                    </label>
                                    <div className="docws-comment">
                                      <label className="docws-label docws-label--small" htmlFor={commentId}>Комментарий специалиста</label>
                                      <input
                                        id={commentId}
                                        className="docws-input docws-input--sm"
                                        type="text"
                                        value={field.comment}
                                        disabled={!canEditForms}
                                        placeholder="Обязателен, если поле оставлено пустым"
                                        onChange={(e) => updateField(form.id, field.key, { comment: e.target.value })}
                                      />
                                    </div>
                                  </div>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>

                        <div className="docws-draft-card__footer">
                          <label className="docws-check" htmlFor={`docws-reviewed-${form.id}`}>
                            <input
                              id={`docws-reviewed-${form.id}`}
                              type="checkbox"
                              checked={form.reviewed}
                              disabled={!canEditForms}
                              onChange={(e) => updateFormById(form.id, (current) => ({ ...current, reviewed: e.target.checked }))}
                            />
                            <span>Форма проверена специалистом</span>
                          </label>
                        </div>
                      </Card>
                    </li>
                  );
                })}
              </ol>

              {!isApproved ? (
                <Card as="div" className="docws-actions">
                  <div className="docws-actions__head">
                    <div>
                      <h3 className="docws-actions__title">Проверка и подпись специалистом</h3>
                      <p className="docws-hint">Система готовит черновик. Подпись подтверждает проверку человеком. Автоматическая подпись запрещена.</p>
                    </div>
                  </div>

                  <div className="docws-readiness" aria-label="Готовность к подписи">
                    <div className="docws-readiness__stats">
                      <div className="docws-stat">
                        <span className="docws-stat__label">Проверено форм</span>
                        <span className="docws-stat__value mono">{forms.filter((f) => f.reviewed).length} из {forms.length}</span>
                      </div>
                      <div className="docws-stat">
                        <span className="docws-stat__label">Поля «ТРЕБУЕТ ПРОВЕРКИ» без подтверждения</span>
                        <span className="docws-stat__value mono">{readiness.needsCheck}</span>
                      </div>
                      <div className="docws-stat">
                        <span className="docws-stat__label">Пустых полей без комментария</span>
                        <span className="docws-stat__value mono">{readiness.emptyWithoutComment}</span>
                      </div>
                    </div>
                    {localIssues.length > 0 ? (
                      <div className="docws-readiness__issues">
                        <p className="docws-readiness__issues-title">Что осталось до подписи:</p>
                        <ul className="docws-plain-list">
                          {localIssues.slice(0, 8).map((issue, index) => (
                            <li key={index}>{issue}</li>
                          ))}
                          {localIssues.length > 8 ? <li>…и ещё {localIssues.length - 8}</li> : null}
                        </ul>
                      </div>
                    ) : (
                      <p className="docws-ready-ok" role="status">Все проверки выполнены — можно подписать комплект.</p>
                    )}
                  </div>

                  <div className="docws-sign-grid">
                    <div className="docws-field">
                      <label className="docws-label" htmlFor="docws-signer-name">ФИО / имя подписанта (учебно)</label>
                      <input
                        id="docws-signer-name"
                        className="docws-input"
                        type="text"
                        value={signerName}
                        onChange={(e) => { setSignerTouched(true); setSignerName(e.target.value); }}
                        placeholder="Например: Иванова И.И."
                        autoComplete="name"
                      />
                    </div>
                    <div className="docws-field">
                      <label className="docws-label" htmlFor="docws-signer-role">Роль подписанта</label>
                      <input
                        id="docws-signer-role"
                        className="docws-input"
                        type="text"
                        value={signerRole}
                        onChange={(e) => { setSignerTouched(true); setSignerRole(e.target.value); }}
                        placeholder="Например: преподаватель / специалист (учебно)"
                      />
                    </div>
                    <div className="docws-field docws-field--full">
                      <label className="docws-label" htmlFor="docws-sign-comment">Комментарий к подписи (необязательно)</label>
                      <textarea
                        id="docws-sign-comment"
                        className="docws-input docws-input--textarea"
                        rows={2}
                        value={signComment}
                        onChange={(e) => setSignComment(e.target.value)}
                        placeholder="Например: проверено в учебном контуре, реальные данные не использовались"
                      />
                    </div>
                  </div>

                  <label className="docws-check docws-check--confirm" htmlFor="docws-confirm">
                    <input
                      id="docws-confirm"
                      type="checkbox"
                      checked={confirmSign}
                      onChange={(e) => setConfirmSign(e.target.checked)}
                    />
                    <span>Подтверждаю: я проверил(а) черновик и подписываю как специалист. Автоматическая подпись запрещена.</span>
                  </label>

                  <div className="docws-actions__buttons">
                    <button
                      type="button"
                      className="btn btn--secondary"
                      onClick={() => void handleSave()}
                      disabled={!canSave}
                    >
                      {saveBusy ? "Сохраняем…" : "Сохранить изменения"}
                    </button>
                    <button
                      type="button"
                      className="btn btn--primary"
                      onClick={() => void handleApprove()}
                      disabled={!canApprove}
                    >
                      {approveBusy ? "Подписываем…" : "Подтвердить и подписать"}
                    </button>
                  </div>
                </Card>
              ) : null}
            </div>
          )}
        </div>
        <div className="docws-saved" aria-labelledby="docws-saved-title">
          <div className="docws-saved__head">
            <div>
              <p className="docws-step">Шаг 3</p>
              <h3 className="docws-section-title" id="docws-saved-title">Сохранённые комплекты</h3>
              <p className="docws-card__lead">Комплекты хранятся локально: в демо — в localStorage браузера, на ВМ — в SQLite.</p>
            </div>
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={() => void refreshList()}
              disabled={setsLoading || (!DEMO_MODE && authStatus !== "ready")}
            >
              {setsLoading ? "Обновляем…" : "Обновить"}
            </button>
          </div>

          {setsError ? (
            <Callout tone="danger" title="Не удалось загрузить список" className="docws-inline-callout">
              <p className="docws-callout__text">{setsError}</p>
              <button type="button" className="btn btn--secondary btn--sm docws-retry" onClick={() => void refreshList()}>
                Повторить
              </button>
            </Callout>
          ) : null}

          {setsLoading && sets.length === 0 ? (
            <div className="docws-saved__loading" aria-live="polite">
              <Skeleton lines={2} height={14} />
              <Skeleton lines={2} height={14} />
              <span className="sr-only">Загружаем сохранённые комплекты…</span>
            </div>
          ) : null}

          {!setsLoading && !setsError && sets.length === 0 && canUseWorkspace ? (
            <EmptyState
              title="Сохранённых комплектов пока нет"
              text="Сохранённых комплектов пока нет — сформируйте первый из записи или файла."
            />
          ) : null}

          {sets.length > 0 ? (
            <ul className="docws-saved-list" aria-label="Список сохранённых комплектов">
              {sets.map((item) => (
                <li key={item.id} className="docws-saved-list__item">
                  <Card as="article" className="docws-saved-card" padded>
                    <div className="docws-saved-card__top">
                      <div className="docws-saved-card__main">
                        <div className="docws-saved-card__title-row">
                          <h4 className="docws-saved-card__title">{item.title}</h4>
                          <Badge tone={statusTone(item.status)} variant="soft">{statusLabel(item.status)}</Badge>
                        </div>
                        <p className="docws-saved-card__meta">
                          <span>{sourceLabel(item.source_kind, item.source_filename)}</span>
                          <span className="docws-meta-sep" aria-hidden="true">·</span>
                          <span>Обновлён: {formatDateTimeRu(item.updated_at)}</span>
                        </p>
                        <p className="docws-saved-card__meta">
                          <span>Пациент (учебно): {recordValueForDisplay(item.patient_label)}</span>
                          <span className="docws-meta-sep" aria-hidden="true">·</span>
                          <span>Дата: {item.event_date ? formatDateRu(item.event_date) : "—"}</span>
                          <span className="docws-meta-sep" aria-hidden="true">·</span>
                          <span>Форм: {item.forms_count}</span>
                        </p>
                        {item.status === "approved" && item.approved_by_name ? (
                          <p className="docws-saved-card__approved">Подписал(а): {item.approved_by_name}</p>
                        ) : null}
                      </div>
                      <div className="docws-saved-card__actions">
                        <button
                          type="button"
                          className="btn btn--secondary btn--sm"
                          onClick={() => void handleOpenSet(item.id)}
                          disabled={openBusyId === item.id}
                        >
                          {openBusyId === item.id ? "Открываем…" : "Открыть"}
                        </button>
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          onClick={() => void handleExport(item.id)}
                          disabled={exportBusyId === item.id}
                        >
                          {exportBusyId === item.id ? "Готовим…" : "Скачать HTML"}
                        </button>
                      </div>
                    </div>
                  </Card>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>

      <div className="docws-print" aria-hidden="true">
        <div className="docws-print__inner">
          <p className="docws-print__brand">ПрактикУМ — учебный комплект документов</p>
          <h1 className="docws-print__title">{currentSet?.title || titleInput || "Черновик комплекта документов"}</h1>
          <p className="docws-print__status">
            Статус: {currentSet ? statusLabel(currentSet.status).toUpperCase() : "ЧЕРНОВИК (НЕ СОХРАНЁН)"}
          </p>
          <div className="docws-print__banner">
            <p><strong>Дисклеймер:</strong> {PIPELINE_RULES.disclaimer}</p>
            <p><strong>Не медицинское изделие.</strong> Автоматическая подпись запрещена. Все данные требуют проверки специалистом.</p>
          </div>

          <section className="docws-print__section">
            <h2 className="docws-print__h2">Исходная запись (учебная)</h2>
            <table className="docws-print__table">
              <tbody>
                {PIPELINE_RULES.record_fields.map((field) => (
                  <tr key={field.key}>
                    <th>{field.label}</th>
                    <td>{recordValueForDisplay(String(record[field.key] ?? ""))}</td>
                  </tr>
                ))}
                <tr>
                  <th>Источник</th>
                  <td>{sourceLabel(sourceKind, sourceFilename)}</td>
                </tr>
              </tbody>
            </table>
          </section>

          {forms.map((form) => (
            <section className="docws-print__section docws-print__form" key={form.id}>
              <h2 className="docws-print__h2">{form.code} — {form.title}</h2>
              <p className="docws-print__note">{form.note}</p>
              <p className="docws-print__note">Статус формы: {form.reviewed ? "проверена специалистом" : "не проверена"}</p>
              <table className="docws-print__table">
                <thead>
                  <tr>
                    <th>Поле</th>
                    <th>Значение</th>
                    <th>Статус</th>
                    <th>Комментарий</th>
                  </tr>
                </thead>
                <tbody>
                  {form.fields.map((field) => (
                    <tr key={field.key}>
                      <th>{field.label}</th>
                      <td>{printFieldValue(field.value)}</td>
                      <td>{field.status === "requires_verification" ? "ТРЕБУЕТ ПРОВЕРКИ" : "заполнено"}</td>
                      <td>{field.comment.trim() || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ))}

          <section className="docws-print__section">
            <h2 className="docws-print__h2">Проверка и подпись специалиста</h2>
            {currentSet?.status === "approved" ? (
              <table className="docws-print__table">
                <tbody>
                  <tr><th>Подписал (ФИО/идентификатор)</th><td>{currentSet.approved_by_name ?? "—"}</td></tr>
                  <tr><th>Роль/должность</th><td>{currentSet.approved_by_role ?? "—"}</td></tr>
                  <tr><th>Дата/время подписи</th><td>{currentSet.approved_at ? formatDateTimeRu(currentSet.approved_at) : "—"}</td></tr>
                  <tr><th>Комментарий</th><td>{currentSet.sign_comment?.trim() || "—"}</td></tr>
                </tbody>
              </table>
            ) : (
              <div className="docws-print__sign-empty">
                <p>Подписал (ФИО/идентификатор): ________________________________________</p>
                <p>Роль/должность: ________________________________________</p>
                <p>Дата/подпись: ________________________________________</p>
                <p className="docws-print__note">Комплект не подписан. Перед использованием требуется проверка и подпись специалиста.</p>
              </div>
            )}
          </section>
        </div>
      </div>
    </section>
  );
}
