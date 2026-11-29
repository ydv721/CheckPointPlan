import type { CoverItem, CoverPattern } from "@/lib/types";

export const COVER_PATTERNS: {value:CoverPattern;label:string}[] = [
  {value:"none",label:"없음"},
  {value:"grid",label:"모눈"},
  {value:"dots",label:"도트"},
  {value:"stripes",label:"스트라이프"},
  {value:"polaroid",label:"폴라로이드"}
];

export const sanitizeHex = (s: string) => /^#[0-9a-fA-F]{6}$/.test(s) ? s : "#8b9ec4";
export const isCoverBrandSlogan = (item: CoverItem) =>
  item.kind === "text" &&
  item.value.trim().replace(/[.!?]+$/, "").replace(/\s+/g, " ").toUpperCase() === "YOUR PACE, YOUR CHECKPOINT";

export const setOpacity = (hex: string, opacity: number) => {
  const a = sanitizeHex(hex);
  const r=parseInt(a.slice(1,3),16),g=parseInt(a.slice(3,5),16),b=parseInt(a.slice(5,7),16);
  return `rgba(${r},${g},${b},${opacity})`;
};
