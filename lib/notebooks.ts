import type { NotebookType, ThemeName } from "@/lib/types";

export const NOTEBOOK_METADATA: Record<NotebookType, { label: string; description: string }> = {
  planner: { label: "플래너", description: "월간 · 일간 · 일정 관리" },
  "study-notes": { label: "필기 다이어리", description: "공부 · 강의 · 지식 정리" },
  diary: { label: "그림일기", description: "날짜별 그림 · 하루 기록" },
  checklist: { label: "체크리스트", description: "할 일 · 목표 · 점검" },
  "free-notes": { label: "프리 노트", description: "Markdown · 자유로운 글쓰기" }
};

export const NOTEBOOK_CREATION_OPTIONS = [
  { type: "planner", title: NOTEBOOK_METADATA.planner.label, description: NOTEBOOK_METADATA.planner.description },
  { type: "free-notes", title: NOTEBOOK_METADATA["free-notes"].label, description: NOTEBOOK_METADATA["free-notes"].description },
  { type: "diary", title: NOTEBOOK_METADATA.diary.label, description: NOTEBOOK_METADATA.diary.description }
] as const;

export const DEFAULT_NOTEBOOK_THEME: ThemeName = "blue";
export const DEFAULT_NOTEBOOK_CUSTOM_COLOR = "#8b9ec4";
