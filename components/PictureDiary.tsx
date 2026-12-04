"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties, type ChangeEvent, type PointerEvent as ReactPointerEvent, type UIEvent as ReactUIEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  Brush, CalendarDays, ChevronLeft, ChevronRight, ImagePlus, X
} from "lucide-react";
import AppSidebar, { type SidebarFolder, type SidebarNotebook } from "@/components/AppSidebar";
import SiteHeader from "@/components/SiteHeader";
import PlannerSpread from "@/components/PlannerSpread";
import SketchWorkspace, { createEmptySketchDocument, type SketchDocument } from "@/components/SketchWorkspace";
import { clamp, createId } from "@/lib/utils";
import { formatDateLabel, getLocalDateString, shiftDate } from "@/lib/date";
import { highlightCodeBlocks, htmlToMarkdown, markdownToHtml } from "@/lib/markdown";
import type { ThemeName } from "@/lib/types";

type DiaryDrawingState = SketchDocument & {
  imagePositionX?: number;
  imagePositionY?: number;
};

type DrawingPan = {
  pointerId: number;
  startX: number;
  startY: number;
  originX: number;
  originY: number;
  overflowX: number;
  overflowY: number;
  moved: boolean;
};

type DiaryEntry = {
  id?: string;
  notebook_id: string;
  user_id: string;
  date: string;
  title: string;
  weather: string;
  wake_time: string;
  sleep_time: string;
  drawing_path: string | null;
  drawing_state: DiaryDrawingState | null;
  journal_content: string;
  memo: string;
  reflection: string;
  created_at?: string;
  updated_at?: string;
};

type Props = {
  client: SupabaseClient;
  userId: string;
  email: string;
  notebookId: string;
  notebookTitle: string;
  notebooks: SidebarNotebook[];
  folders: SidebarFolder[];
  onFolderSelect: (folderKey: string) => void;
  onOpenNotebook: (notebookId: string) => Promise<void>;
  themeStyle: CSSProperties;
  theme: ThemeName;
  customColor: string;
  onThemeChange: (theme: ThemeName) => void;
  onCustomColorChange: (color: string) => void;
  onBack: () => Promise<void>;
  onOpenCover: () => void;
  onSignOut: () => Promise<void>;
  onDeleteAccount: () => void;
};

const WEATHER_OPTIONS = [
  { id: "sunny", label: "맑음", emoji: "☀️" },
  { id: "cloudy", label: "흐림", emoji: "☁️" },
  { id: "rainy", label: "비", emoji: "🌧️" },
  { id: "snowy", label: "눈", emoji: "❄️" },
  { id: "windy", label: "바람", emoji: "🍃" }
];
function emptyEntry(notebookId: string, userId: string, date: string): DiaryEntry {
  return {
    notebook_id: notebookId,
    user_id: userId,
    date,
    title: "",
    weather: "sunny",
    wake_time: "",
    sleep_time: "",
    drawing_path: null,
    drawing_state: null,
    journal_content: "",
    memo: "",
    reflection: ""
  };
}

function entrySnapshot(entry: DiaryEntry) {
  return JSON.stringify({
    date: entry.date,
    title: entry.title,
    weather: entry.weather,
    wake_time: entry.wake_time,
    sleep_time: entry.sleep_time,
    drawing_path: entry.drawing_path,
    drawing_state: entry.drawing_state,
    journal_content: entry.journal_content,
    memo: entry.memo,
    reflection: entry.reflection
  });
}

function readJournalContent(editor: HTMLDivElement) {
  const serialized = htmlToMarkdown(editor.innerHTML).trim();
  if (serialized) return serialized;
  const visibleText = (editor.innerText || "").replace(/\u00a0/g, " ").trim();
  if (visibleText) return visibleText;
  return (editor.textContent || "").replace(/\u00a0/g, " ").trim();
}

type Meridiem = "AM" | "PM";
const DIARY_TIME_ROW_HEIGHT = 30;

function parseDiaryTime(value: string) {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return { period: "AM" as Meridiem, hour: 12, minute: 0 };
  const hour24 = Number(match[1]);
  const minute = Number(match[2]);
  if (hour24 > 23 || minute > 59) return { period: "AM" as Meridiem, hour: 12, minute: 0 };
  return {
    period: hour24 >= 12 ? "PM" as Meridiem : "AM" as Meridiem,
    hour: hour24 % 12 || 12,
    minute
  };
}

function toStoredDiaryTime(period: Meridiem, hour: number, minute: number) {
  const hour24 = period === "PM" ? (hour % 12) + 12 : hour % 12;
  return String(hour24).padStart(2, "0") + ":" + String(minute).padStart(2, "0");
}

function DiaryTimePicker({ label, value, onChange }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const hourScrollRef = useRef<HTMLDivElement>(null);
  const minuteScrollRef = useRef<HTMLDivElement>(null);
  const initialScrollRef = useRef({ hour: 12, minute: 0 });
  const current = parseDiaryTime(value);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const initial = initialScrollRef.current;
    if (hourScrollRef.current) {
      hourScrollRef.current.scrollTop = (initial.hour - 1) * DIARY_TIME_ROW_HEIGHT;
    }
    if (minuteScrollRef.current) {
      minuteScrollRef.current.scrollTop = initial.minute * DIARY_TIME_ROW_HEIGHT;
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && rootRef.current?.contains(event.target)) return;
      setIsOpen(false);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [isOpen]);

  function updateTime(period: Meridiem, hour: number, minute: number) {
    onChange(toStoredDiaryTime(period, hour, minute));
  }

  function openPicker() {
    if (isOpen) return;
    initialScrollRef.current = { hour: current.hour, minute: current.minute };
    setIsOpen(true);
  }

  function handleHourScroll(event: ReactUIEvent<HTMLDivElement>) {
    const nextHour = clamp(
      Math.round(event.currentTarget.scrollTop / DIARY_TIME_ROW_HEIGHT) + 1,
      1,
      12
    );
    if (nextHour !== current.hour) updateTime(current.period, nextHour, current.minute);
  }

  function handleMinuteScroll(event: ReactUIEvent<HTMLDivElement>) {
    const nextMinute = clamp(
      Math.round(event.currentTarget.scrollTop / DIARY_TIME_ROW_HEIGHT),
      0,
      59
    );
    if (nextMinute !== current.minute) updateTime(current.period, current.hour, nextMinute);
  }

  function selectHour(hour: number) {
    updateTime(current.period, hour, current.minute);
    hourScrollRef.current?.scrollTo({
      top: (hour - 1) * DIARY_TIME_ROW_HEIGHT,
      behavior: "smooth"
    });
  }

  function selectMinute(minute: number) {
    updateTime(current.period, current.hour, minute);
    minuteScrollRef.current?.scrollTo({
      top: minute * DIARY_TIME_ROW_HEIGHT,
      behavior: "smooth"
    });
  }

  return (
    <div className="diary-time-field">
      <span className="diary-field-label">{label}</span>
      <div className={"diary-time-picker" + (isOpen ? " is-open" : "")} ref={rootRef}>
        <div className="diary-time-value">
          <button type="button" className="diary-time-period" aria-label={label + " 오전/오후 변경"}
            onClick={() => {
              setIsOpen(false);
              updateTime(current.period === "AM" ? "PM" : "AM", current.hour, current.minute);
            }}>
            {current.period}
          </button>
          <button type="button" className="diary-time-segment" aria-label={label + " 시 선택"}
            aria-expanded={isOpen} onClick={openPicker}>
            {current.hour}
          </button>
          <span className="diary-time-colon" aria-hidden="true">:</span>
          <button type="button" className="diary-time-segment" aria-label={label + " 분 선택"}
            aria-expanded={isOpen} onClick={openPicker}>
            {String(current.minute).padStart(2, "0")}
          </button>
        </div>

        {isOpen ? (
          <div className="diary-time-popover" role="group" aria-label={label + " 시간 선택"}>
            <div className="diary-time-scroll-column">
              <div className="diary-time-scroll" ref={hourScrollRef} role="listbox"
                aria-label={label + " 시"} tabIndex={0} onScroll={handleHourScroll}>
                <div className="diary-time-scroll-spacer" aria-hidden="true" />
                {Array.from({ length: 12 }, (_, index) => index + 1).map(hour => (
                  <button key={hour} type="button" role="option" aria-selected={current.hour === hour}
                    className={"diary-time-scroll-option" + (current.hour === hour ? " is-selected" : "")}
                    onClick={() => selectHour(hour)}>
                    {hour}
                  </button>
                ))}
                <div className="diary-time-scroll-spacer" aria-hidden="true" />
              </div>
            </div>

            <span className="diary-time-scroll-colon" aria-hidden="true">:</span>

            <div className="diary-time-scroll-column">
              <div className="diary-time-scroll" ref={minuteScrollRef} role="listbox"
                aria-label={label + " 분"} tabIndex={0} onScroll={handleMinuteScroll}>
                <div className="diary-time-scroll-spacer" aria-hidden="true" />
                {Array.from({ length: 60 }, (_, minute) => minute).map(minute => (
                  <button key={minute} type="button" role="option" aria-selected={current.minute === minute}
                    className={"diary-time-scroll-option" + (current.minute === minute ? " is-selected" : "")}
                    onClick={() => selectMinute(minute)}>
                    {String(minute).padStart(2, "0")}
                  </button>
                ))}
                <div className="diary-time-scroll-spacer" aria-hidden="true" />
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default function PictureDiary({
  client,
  userId,
  email,
  notebookId,
  notebookTitle,
  notebooks,
  folders,
  onFolderSelect,
  onOpenNotebook,
  themeStyle,
  theme,
  customColor,
  onThemeChange,
  onCustomColorChange,
  onBack,
  onOpenCover,
  onSignOut,
  onDeleteAccount
}: Props) {
  const [date, setDate] = useState(getLocalDateString);
  const [entry, setEntry] = useState<DiaryEntry>(() => emptyEntry(notebookId, userId, getLocalDateString()));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [drawingUrl, setDrawingUrl] = useState("");
  const [choiceOpen, setChoiceOpen] = useState(false);
  const [sketchOpen, setSketchOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [drawingHover, setDrawingHover] = useState<{ x: number; y: number } | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const datePickerRef = useRef<HTMLInputElement>(null);
  const entryRef = useRef(entry);
  const journalContentRef = useRef("");
  const lastSavedRef = useRef("");
  const saveQueueRef = useRef<Promise<boolean>>(Promise.resolve(true));
  const editorRef = useRef<HTMLDivElement>(null);
  const drawingPanRef = useRef<DrawingPan | null>(null);
  const suppressDrawingClickRef = useRef(false);

  useEffect(() => {
    entryRef.current = entry;
  }, [entry]);

  useEffect(() => {
    setDrawingHover(null);
  }, [date, drawingUrl]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setDrawingUrl("");
    void (async () => {
      try {
        const { data, error: loadError } = await client
          .from("picture_diary_entries")
          .select("id,notebook_id,user_id,entry_date,title,weather,wake_time,sleep_time,drawing_path,drawing_state,journal_content,memo,reflection,created_at,updated_at")
          .eq("notebook_id", notebookId)
          .eq("user_id", userId)
          .eq("entry_date", date)
          .maybeSingle();
        if (!active) return;
        if (loadError) throw loadError;
        const next: DiaryEntry = data ? {
          id: data.id,
          notebook_id: data.notebook_id,
          user_id: data.user_id,
          date,
          title: data.title || "",
          weather: data.weather || "sunny",
          wake_time: data.wake_time || "",
          sleep_time: data.sleep_time || "",
          drawing_path: data.drawing_path || null,
          drawing_state: data.drawing_state && typeof data.drawing_state === "object" ? data.drawing_state as DiaryDrawingState : null,
          journal_content: data.journal_content || "",
          memo: data.memo || "",
          reflection: data.reflection || "",
          created_at: data.created_at,
          updated_at: data.updated_at
        } : emptyEntry(notebookId, userId, date);
        journalContentRef.current = next.journal_content;
        lastSavedRef.current = entrySnapshot(next);
        entryRef.current = next;
        setEntry(next);
        if (next.drawing_path) {
          const { data: signed, error: signedError } = await client.storage
            .from("picture-diary-assets")
            .createSignedUrl(next.drawing_path, 60 * 60);
          if (!active) return;
          if (signedError) setError("그림 미리보기를 불러오지 못했습니다: " + signedError.message);
          else setDrawingUrl(signed?.signedUrl ?? "");
        }
      } catch (loadError) {
        if (!active) return;
        const message = loadError instanceof Error ? loadError.message : "알 수 없는 오류";
        setError("그림일기를 불러오지 못했습니다: " + message);
        const fallback = emptyEntry(notebookId, userId, date);
        journalContentRef.current = "";
        entryRef.current = fallback;
        setEntry(fallback);
        lastSavedRef.current = entrySnapshot(fallback);
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    })();
    return () => { active = false; };
  }, [client, notebookId, userId, date]);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || loading) return;
    if (editor.dataset.entryDate !== date) {
      editor.innerHTML = markdownToHtml(entry.journal_content);
      editor.dataset.entryDate = date;
      journalContentRef.current = entry.journal_content;
    }
  }, [date, entry.journal_content, loading]);

  const persistEntry = useCallback((current: DiaryEntry): Promise<boolean> => {
    const snapshot = entrySnapshot(current);
    if (snapshot === lastSavedRef.current) return Promise.resolve(true);
    const run = async () => {
      const updatedAt = new Date().toISOString();
      try {
        const { data: savedRow, error: saveError } = await client.from("picture_diary_entries").upsert({
          notebook_id: notebookId,
          user_id: userId,
          entry_date: current.date,
          title: current.title,
          weather: current.weather,
          wake_time: current.wake_time,
          sleep_time: current.sleep_time,
          drawing_path: current.drawing_path,
          drawing_state: current.drawing_state,
          journal_content: current.journal_content,
          memo: current.memo,
          reflection: current.reflection,
          updated_at: updatedAt
        }, { onConflict: "notebook_id,entry_date" })
          .select("journal_content")
          .single();
        if (saveError) throw saveError;
        if ((savedRow?.journal_content ?? "") !== current.journal_content) {
          throw new Error("저장된 일기 본문이 입력 내용과 일치하지 않습니다.");
        }
        lastSavedRef.current = snapshot;
        setError("");
        await client.from("notebooks").update({ updated_at: updatedAt }).eq("id", notebookId).eq("user_id", userId);
        return true;
      } catch (saveError) {
        const message = saveError instanceof Error ? saveError.message : "네트워크 연결을 확인해 주세요.";
        setError("그림일기 저장에 실패했습니다: " + message);
        return false;
      }
    };
    const queued = saveQueueRef.current.then(run, run);
    saveQueueRef.current = queued;
    return queued;
  }, [client, notebookId, userId]);

  useEffect(() => {
    if (loading) return;
    const snapshot = entrySnapshot(entry);
    if (snapshot === lastSavedRef.current) return;
    const timer = window.setTimeout(() => { void persistEntry(entry); }, 900);
    return () => window.clearTimeout(timer);
  }, [entry, loading, persistEntry]);

  const saveCurrentEntry = useCallback(async () => {
    if (loading) return false;

    const current = entryRef.current;
    const editor = editorRef.current;
    const journalContent = editor && editor.dataset.entryDate === date
      ? readJournalContent(editor)
      : journalContentRef.current;
    const latest = { ...current, journal_content: journalContent };

    journalContentRef.current = journalContent;
    entryRef.current = latest;
    if (latest.journal_content !== current.journal_content) setEntry(latest);

    return await persistEntry(latest);
  }, [date, loading, persistEntry]);

  async function leaveDiary(action: () => Promise<void>) {
    if (!(await saveCurrentEntry())) return;
    await action();
  }

  async function navigateDate(nextDate: string) {
    if (uploading || !/^\d{4}-\d{2}-\d{2}$/.test(nextDate) || nextDate === date) return;
    if (!(await saveCurrentEntry())) return;
    setDate(nextDate);
  }

  function updateEntry(patch: Partial<DiaryEntry>) {
    const next = { ...entryRef.current, ...patch };
    if (typeof patch.journal_content === "string") {
      journalContentRef.current = patch.journal_content;
    }
    entryRef.current = next;
    setEntry(next);
  }

  function updateDrawingHover(event: ReactPointerEvent<HTMLButtonElement>) {
    if (!drawingUrl || event.pointerType !== "mouse" || drawingPanRef.current) {
      setDrawingHover(null);
      return;
    }

    const rect = event.currentTarget.getBoundingClientRect();
    const pointerX = event.clientX - rect.left;
    const pointerY = event.clientY - rect.top;
    const hintWidth = 100;
    const hintHeight = 36;
    const offset = 14;

    const x = pointerX + hintWidth + offset <= rect.width
      ? pointerX + offset
      : Math.max(8, pointerX - hintWidth - offset);
    const y = pointerY + hintHeight + offset <= rect.height
      ? pointerY + offset
      : Math.max(8, pointerY - hintHeight - offset);

    setDrawingHover({ x, y });
  }

  function startDrawingPan(event: ReactPointerEvent<HTMLImageElement>) {
    setDrawingHover(null);
    suppressDrawingClickRef.current = false;
    if (event.button !== 0) return;

    const image = event.currentTarget;
    if (!image.naturalWidth || !image.naturalHeight) return;
    const rect = image.getBoundingClientRect();
    const scale = Math.max(rect.width / image.naturalWidth, rect.height / image.naturalHeight);
    const overflowX = Math.max(0, image.naturalWidth * scale - rect.width);
    const overflowY = Math.max(0, image.naturalHeight * scale - rect.height);
    if (overflowX < 1 && overflowY < 1) return;

    const drawingState = entryRef.current.drawing_state;
    drawingPanRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: clamp(drawingState?.imagePositionX ?? 50, 0, 100),
      originY: clamp(drawingState?.imagePositionY ?? 50, 0, 100),
      overflowX,
      overflowY,
      moved: false
    };
    image.setPointerCapture(event.pointerId);
    image.style.cursor = "grabbing";
  }

  function moveDrawingPan(event: ReactPointerEvent<HTMLImageElement>) {
    const active = drawingPanRef.current;
    if (!active || active.pointerId !== event.pointerId) return;

    const deltaX = event.clientX - active.startX;
    const deltaY = event.clientY - active.startY;
    if (Math.hypot(deltaX, deltaY) > 3) active.moved = true;
    if (!active.moved) return;

    const imagePositionX = active.overflowX > 0
      ? clamp(active.originX - deltaX / active.overflowX * 100, 0, 100)
      : active.originX;
    const imagePositionY = active.overflowY > 0
      ? clamp(active.originY - deltaY / active.overflowY * 100, 0, 100)
      : active.originY;
    const drawingState = entryRef.current.drawing_state ?? createEmptySketchDocument();
    updateEntry({
      drawing_state: { ...drawingState, imagePositionX, imagePositionY }
    });
  }

  function finishDrawingPan(event: ReactPointerEvent<HTMLImageElement>) {
    const active = drawingPanRef.current;
    if (!active || active.pointerId !== event.pointerId) return;
    suppressDrawingClickRef.current = active.moved;
    drawingPanRef.current = null;
    event.currentTarget.style.cursor = "grab";
  }

  function cancelDrawingPan(event: ReactPointerEvent<HTMLImageElement>) {
    if (drawingPanRef.current?.pointerId !== event.pointerId) return;
    drawingPanRef.current = null;
    suppressDrawingClickRef.current = false;
    event.currentTarget.style.cursor = "grab";
  }

  function updateJournalContent(editor = editorRef.current) {
    if (!editor) return;
    updateEntry({ journal_content: readJournalContent(editor) });
  }

  async function replaceDrawing(file: File, drawingState: SketchDocument | null) {
    if (uploading || !file) return false;
    if (!["image/png", "image/jpeg", "image/webp", "image/gif"].includes(file.type)) {
      setError("PNG, JPG, WEBP, GIF 형식의 이미지만 업로드할 수 있습니다.");
      return false;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError("그림 파일은 10MB 이하만 업로드할 수 있습니다.");
      return false;
    }
    setUploading(true);
    setError("");
    const extension = ({ "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" } as Record<string, string>)[file.type];
    const path = userId + "/" + notebookId + "/" + date + "/" + createId() + "." + extension;
    const previousPath = entryRef.current.drawing_path;
    const previousState = entryRef.current.drawing_state;
    const previousUrl = drawingUrl;
    try {
      const { error: uploadError } = await client.storage.from("picture-diary-assets").upload(path, file, { contentType: file.type, upsert: false });
      if (uploadError) throw uploadError;
      const { data: signed, error: signedError } = await client.storage.from("picture-diary-assets").createSignedUrl(path, 60 * 60);
      if (signedError || !signed?.signedUrl) throw signedError ?? new Error("그림 미리보기를 만들지 못했습니다.");
      const next = { ...entryRef.current, drawing_path: path, drawing_state: drawingState };
      entryRef.current = next;
      setEntry(next);
      const saved = await persistEntry(next);
      if (!saved) {
        await client.storage.from("picture-diary-assets").remove([path]);
        setEntry(current => {
          if (current.drawing_path !== path) return current;
          const restored = { ...current, drawing_path: previousPath, drawing_state: previousState };
          entryRef.current = restored;
          return restored;
        });
        setDrawingUrl(previousUrl);
        return false;
      }
      setDrawingUrl(signed.signedUrl);
      if (previousPath && previousPath !== path) await client.storage.from("picture-diary-assets").remove([previousPath]);
      return true;
    } catch (uploadError) {
      const message = uploadError instanceof Error ? uploadError.message : "파일 업로드에 실패했습니다.";
      setError("그림을 저장하지 못했습니다: " + message);
      await client.storage.from("picture-diary-assets").remove([path]);
      return false;
    } finally {
      setUploading(false);
    }
  }

  async function saveSketch(blob: Blob, document: SketchDocument) {
    const file = new File([blob], "picture-diary-sketch.png", { type: "image/png" });
    const previousDrawingState = entryRef.current.drawing_state;
    const positionedDocument: DiaryDrawingState = {
      ...document,
      imagePositionX: previousDrawingState?.imagePositionX ?? 50,
      imagePositionY: previousDrawingState?.imagePositionY ?? 50
    };
    return await replaceDrawing(file, positionedDocument);
  }

  async function uploadImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setChoiceOpen(false);
    await replaceDrawing(file, null);
  }

  async function saveAndOpenCover() {
    if (await saveCurrentEntry()) onOpenCover();
  }

  function requestSketch() {
    setChoiceOpen(false);
    setSketchOpen(true);
  }

  return (
    <div className="app-shell planner-view picture-diary-shell" data-theme={theme} style={themeStyle}>
      <SiteHeader
        diaryTitle={notebookTitle}
        onBrandClick={() => { void leaveDiary(onBack); }}
        menu={!sketchOpen ? (
          <AppSidebar
            email={email}
            currentView="markdown"
            themeStyle={themeStyle}
            notebooks={notebooks}
            folders={folders}
            onFolderSelect={onFolderSelect}
            currentNotebookId={notebookId}
            onOpenNotebook={nextNotebookId => {
              if (nextNotebookId === notebookId) return;
              void leaveDiary(async () => { await onOpenNotebook(nextNotebookId); });
            }}
            theme={theme}
            customColor={customColor}
            onThemeChange={onThemeChange}
            onCustomColorChange={onCustomColorChange}
            onViewChange={nextView => {
              if (nextView === "cover") void saveAndOpenCover();
            }}
            onOpenNotebookList={() => { void leaveDiary(onBack); }}
            onSignOut={() => { void leaveDiary(onSignOut); }}
            onDeleteAccount={() => { void leaveDiary(async () => { onDeleteAccount(); }); }}
          />
        ) : null}
      />

      <main className="main-area picture-diary-main">
        {error ? <div className="message-banner markdown-diary-error" role="alert"><span>{error}</span><button type="button" aria-label="알림 닫기" onClick={() => setError("")}><X size={15}/></button></div> : null}
        <div className="workspace-shell">
          <div className="workspace-canvas picture-diary-canvas">
            <PlannerSpread className="book-frame picture-diary-book-frame">
              
              <div className="book-spine" aria-hidden="true">{Array.from({ length: 13 }, (_, index) => <span key={index}/>)}</div>

              <section className="paper-page left-page diary-left-page" aria-label="오늘의 그림">
                <div className="diary-date-heading">
                  <div className="diary-date-navigation">
                    <button type="button" className="month-nav-button" aria-label="이전 날짜" title="이전 날짜" disabled={loading || uploading} onClick={() => void navigateDate(shiftDate(date, -1))}><ChevronLeft size={16}/></button>
                    <strong>{formatDateLabel(date)}</strong>
                    <button type="button" className="month-nav-button" aria-label="다음 날짜" title="다음 날짜" disabled={loading || uploading} onClick={() => void navigateDate(shiftDate(date, 1))}><ChevronRight size={16}/></button>
                    <div className="date-picker-trigger">
                      <button
                        type="button"
                        className="date-picker-trigger-button"
                        aria-label="달력에서 날짜 선택"
                        title="달력에서 날짜 선택"
                        disabled={loading || uploading}
                        onClick={() => {
                          const picker = datePickerRef.current as (HTMLInputElement & { showPicker?: () => void }) | null;
                          if (!picker) return;
                          if (typeof picker.showPicker === "function") picker.showPicker();
                          else picker.click();
                        }}
                      >
                        <CalendarDays size={16}/>
                      </button>
                      <input
                        ref={datePickerRef}
                        className="date-picker-input"
                        aria-hidden="true"
                        tabIndex={-1}
                        type="date"
                        value={date}
                        disabled={loading || uploading}
                        onChange={event => void navigateDate(event.target.value)}
                      />
                    </div>
                  </div>
                </div>

                <div className="diary-title-field">
                  <input id="picture-diary-title" type="text" aria-label="제목" placeholder="제목" maxLength={100} value={entry.title} onChange={event => updateEntry({ title: event.target.value })}/>
                </div>

                <button
                  type="button"
                  className={drawingUrl ? "picture-diary-drawing-area has-image" : "picture-diary-drawing-area"}
                  disabled={loading || uploading}
                  onClick={() => { setDrawingHover(null); setChoiceOpen(true); }}
                  onPointerEnter={updateDrawingHover}
                  onPointerMove={updateDrawingHover}
                  onPointerLeave={() => setDrawingHover(null)}
                  aria-label="그림 추가 또는 변경"
                >
                  {drawingUrl ? (
                    <>
                      <img
                        src={drawingUrl}
                        alt="오늘의 그림"
                        draggable={false}
                        style={{
                          objectPosition: `${entry.drawing_state?.imagePositionX ?? 50}% ${entry.drawing_state?.imagePositionY ?? 50}%`
                        }}
                        onPointerDown={startDrawingPan}
                        onPointerMove={moveDrawingPan}
                        onPointerUp={finishDrawingPan}
                        onPointerCancel={cancelDrawingPan}
                        onClick={event => {
                          if (!suppressDrawingClickRef.current) return;
                          event.preventDefault();
                          event.stopPropagation();
                          suppressDrawingClickRef.current = false;
                        }}
                      />
                      {drawingHover ? (
                        <span
                          className="picture-diary-drawing-hover-hint"
                          style={{ left: drawingHover.x, top: drawingHover.y }}
                          aria-hidden="true"
                        >
                          <Brush size={14}/> 그림 변경
                        </span>
                      ) : null}
                    </>
                  ) : (
                    <span className="picture-diary-drawing-empty">
                      <ImagePlus size={31}/>
                      <strong>{uploading ? "그림을 저장하고 있습니다..." : "그림을 그리거나 사진을 추가해 보세요."}</strong>
                    </span>
                  )}
                </button>

                <div className="diary-bottom-panels">
                  <section className="diary-small-writing-panel">
                    <div className="section-heading"><small>MEMO</small></div>
                    <textarea aria-label="오늘의 메모" value={entry.memo} onChange={event => updateEntry({ memo: event.target.value })}/>
                  </section>
                  <section className="diary-small-writing-panel">
                    <div className="section-heading"><small>REFLECTION</small></div>
                    <textarea aria-label="하루 돌아보기" value={entry.reflection} onChange={event => updateEntry({ reflection: event.target.value })}/>
                  </section>
                </div>

              </section>

              <section className="paper-page right-page diary-right-page" aria-label="오늘의 일기">
                <div className="diary-daily-info">
                  <div className="diary-weather-group">
                    <span className="diary-field-label">오늘의 날씨</span>
                    <div className="diary-weather-options" role="group" aria-label="오늘의 날씨">
                      {WEATHER_OPTIONS.map(option => (
                        <button key={option.id} type="button" className={entry.weather === option.id ? "diary-weather-option is-active" : "diary-weather-option"}
                          aria-label={option.label} title={option.label} aria-pressed={entry.weather === option.id}
                          onClick={() => updateEntry({ weather: option.id })}>
                          <span>{option.emoji}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <DiaryTimePicker label="일어난 시간" value={entry.wake_time} onChange={wake_time => updateEntry({ wake_time })}/>
                  <DiaryTimePicker label="잠잘 시간" value={entry.sleep_time} onChange={sleep_time => updateEntry({ sleep_time })}/>
                </div>

                <section className="paper-section key-section diary-journal-section">
                  <div className="free-note-paper diary-journal-paper">
                    {loading ? <div className="markdown-empty-state">일기를 불러오는 중입니다...</div> : (
                      <>
                        <div ref={editorRef} className="free-note-input markdown-editor-grid picture-diary-rich-editor"
                          role="textbox" aria-label="오늘의 일기 내용" aria-multiline="true" contentEditable suppressContentEditableWarning
                          onInput={event => updateJournalContent(event.currentTarget)}
                          onCompositionEnd={event => updateJournalContent(event.currentTarget)}
                          onPaste={event => {
                            event.preventDefault();
                            const pasted = event.clipboardData.getData("text/plain");
                            const target = event.target as HTMLElement;
                            if (!pasted) return;
                            if (target.closest(".markdown-code-block")) document.execCommand("insertText", false, pasted);
                            else document.execCommand("insertHTML", false, markdownToHtml(pasted));
                            updateJournalContent(event.currentTarget);
                          }}
                          onDrop={event => {
                            event.preventDefault();
                            const dropped = event.dataTransfer.getData("text/plain");
                            const target = event.target as HTMLElement;
                            if (!dropped) return;
                            if (target.closest(".markdown-code-block")) document.execCommand("insertText", false, dropped);
                            else document.execCommand("insertHTML", false, markdownToHtml(dropped));
                            updateJournalContent(event.currentTarget);
                          }}
                          onChange={event => {
                            const target = event.target as HTMLElement;
                            if (!(target instanceof HTMLSelectElement) || !target.classList.contains("markdown-code-language")) return;
                            const block = target.closest<HTMLElement>(".markdown-code-block");
                            if (!block) return;
                            block.dataset.language = target.value;
                            updateJournalContent(editorRef.current);
                          }}
                          onBlur={event => {
                            const editor = editorRef.current;
                            const nextTarget = event.relatedTarget as Node | null;
                            if (!editor || (nextTarget && editor.contains(nextTarget))) return;
                            highlightCodeBlocks(editor);
                            updateJournalContent(editor);
                          }}
                        />
                      </>
                    )}
                  </div>
                </section>


              </section>
            </PlannerSpread>
          </div>
        </div>
      </main>

      <input ref={imageInputRef} className="sr-only" type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={event => void uploadImage(event)}/>

      {choiceOpen ? (
        <div className="modal-backdrop picture-diary-choice-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setChoiceOpen(false); }}>
          <section className="picture-diary-choice-modal" role="dialog" aria-modal="true" aria-labelledby="picture-diary-choice-title">
            <div className="picture-diary-choice-header">
              <div><span className="eyebrow">ADD YOUR ART</span><h2 id="picture-diary-choice-title">그림을 어떻게 추가할까요?</h2></div>
              <button type="button" className="icon-btn" aria-label="닫기" onClick={() => setChoiceOpen(false)}><X size={19}/></button>
            </div>
            <div className="picture-diary-choice-options">
              <button type="button" onClick={requestSketch} aria-label="스케치">
                <span className="picture-diary-choice-icon"><Brush size={23}/></span>
                <strong>스케치</strong>
              </button>
              <button type="button" onClick={() => { setChoiceOpen(false); imageInputRef.current?.click(); }} aria-label="이미지 업로드">
                <span className="picture-diary-choice-icon"><ImagePlus size={23}/></span>
                <strong>이미지 업로드</strong>
              </button>
            </div>
          </section>
        </div>
      ) : null}

      {sketchOpen ? (
        <SketchWorkspace
          key={date}
          initialDocument={entry.drawing_state ?? createEmptySketchDocument()}
          onSave={saveSketch}
          onClose={() => setSketchOpen(false)}
          email={email}
          themeStyle={themeStyle}
          theme={theme}
          customColor={customColor}
          onThemeChange={onThemeChange}
          onCustomColorChange={onCustomColorChange}
          onOpenNotebookList={() => { void leaveDiary(onBack); }}
          onOpenCover={() => { void saveAndOpenCover(); }}
          onSignOut={() => { void leaveDiary(onSignOut); }}
          onDeleteAccount={() => { void leaveDiary(async () => { onDeleteAccount(); }); }}
        />
      ) : null}
    </div>
  );
}
