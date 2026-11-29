export type ThemeName = "white" | "pink" | "blue" | "black" | "custom";
export type NotebookType = "planner" | "study-notes" | "diary" | "checklist" | "free-notes";
export type TodoStatus = "todo" | "doing" | "done";
export type Todo = { id: string; title: string; checked: boolean; status?: TodoStatus };
export type Timetable = Record<string, string>;
export type FocusItem = { id: string; text: string; checked: boolean };
export type Entry = {
  date: string;
  colorLabels: string[];
  dday: string;
  headerLabel: string;
  headerValue: string;
  focusItems: FocusItem[];
  freeNote: string;
  todos: Todo[];
  memo: string;
  timetable: Timetable;
};
export type CoverItem = { id: string; kind: "sticker" | "photo" | "text"; value: string; x: number; y: number; size: number; rotation?: number; width?: number; height?: number; color?: string; weight?: number };
export type CoverPattern = "none" | "grid" | "dots" | "stripes" | "polaroid";
export type MonthEntry = { note: string; important: boolean; stickers: string[] };
export type Cover = { subtitle: string; subtitleConverted?: boolean; items: CoverItem[]; backgroundColor?: string; backgroundImage?: string; backgroundPattern?: CoverPattern; patternColor?: string; patternThickness?: number; backgroundPositionX?: number; backgroundPositionY?: number; monthEntries?: Record<string, MonthEntry>; monthMemos?: Record<string, string> };
export const emptyEntry = (date: string): Entry => ({
  date, colorLabels: ["", "", "", "", ""], dday: "", headerLabel: "", headerValue: "",
  focusItems: Array.from({ length: 5 }, (_, index) => ({ id: `focus-${index + 1}`, text: "", checked: false })),
  freeNote: "",
  todos: Array.from({ length: 7 }, (_, index) => ({ id: `starter-${index + 1}`, title: "", checked: false, status: "todo" as const })),
  memo: "", timetable: {}
});
export const defaultCover: Cover = {subtitle: "", subtitleConverted: true, items: [], backgroundPattern: "grid", patternThickness: 2, backgroundPositionX: 50, backgroundPositionY: 50, monthEntries: {}, monthMemos: {}};

export const themes: Record<ThemeName, { bg: string; paper: string; ink: string; accent: string; soft: string; line: string; cover: string; coverInk: string }> = {
  white: {bg:"#f4f3f0",paper:"#ffffff",ink:"#303946",accent:"#7186a8",soft:"#e9edf3",line:"#e5e6e8",cover:"#edece9",coverInk:"#374151"},
  pink: {bg:"#fbf3f4",paper:"#fffefe",ink:"#584450",accent:"#c8859c",soft:"#f8e4eb",line:"#f0dfe4",cover:"#ebbacb",coverInk:"#604050"},
  blue: {bg:"#f0f4fb",paper:"#ffffff",ink:"#34465e",accent:"#7395c7",soft:"#e3ecfa",line:"#dce6f3",cover:"#789bc8",coverInk:"#fff9dc"},
  black: {bg:"#15181e",paper:"#22262d",ink:"#f0f1f5",accent:"#a9b4d5",soft:"#343b48",line:"#3b414a",cover:"#2c3038",coverInk:"#f7f3ec"},
  custom: {bg:"#f2f4f6",paper:"#ffffff",ink:"#303946",accent:"#8b9ec4",soft:"#ecf0f7",line:"#dee2e8",cover:"#8b9ec4",coverInk:"#ffffff"}
};
export const STICKERS = ["✨", "💗", "☁️", "🌷", "⭐", "☕", "📝", "🌙", "☀️", "🍀", "🎀", "🦋", "🌸", "🌼", "🌺", "🌻", "🍓", "🍒", "🍑", "🍰", "🧁", "🍡", "🐰", "🐻", "🐱", "🐣", "🐾", "💌", "📖", "🎧"];
