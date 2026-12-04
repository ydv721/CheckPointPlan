"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { User } from "@supabase/supabase-js";
import {
  CalendarDays, Check, ChevronLeft, ChevronRight, Plus, Star, Trash2, X, Search, CircleHelp
} from "lucide-react";
import AuthScreen from "@/components/AuthScreen";
import CoverPage from "@/components/CoverPage";
import Timetable from "@/components/Timetable";
import AppSidebar from "@/components/AppSidebar";
import SiteHeader from "@/components/SiteHeader";
import PlannerSpread from "@/components/PlannerSpread";
import NotebookTypeSelection, { type NotebookType } from "@/components/NotebookTypeSelection";
import NotebookLibrary, { type NotebookFolder, type NotebookRecord } from "@/components/NotebookLibrary";
import MarkdownDiary from "@/components/MarkdownDiary";
import PictureDiary from "@/components/PictureDiary";
import { supabase } from "@/lib/supabase";
import { formatDateLabel, getLocalDateString } from "@/lib/date";
import { createId } from "@/lib/utils";
import { isCoverBrandSlogan, sanitizeHex, setOpacity } from "@/lib/cover";
import { EMOJI_CATEGORIES, EMOJI_SEARCH_TERMS } from "@/lib/emoji";
import { defaultCover, emptyEntry, themes, type Cover, type CoverItem, type CoverPattern, type Entry, type FocusItem, type MonthEntry, type ThemeName, type Todo, type TodoStatus } from "@/lib/types";

const PENS = ["#F4B8CA", "#F6E39A", "#CDE7B8", "#B9D8F4", "#CDBDEB"];
const NOTEBOOK_LABELS:Record<NotebookType,string>={planner:"플래너","study-notes":"필기 다이어리",diary:"그림일기",checklist:"체크리스트","free-notes":"프리 노트"};
const DEFAULT_NOTEBOOK_THEME:ThemeName="blue";
const DEFAULT_NOTEBOOK_CUSTOM_COLOR="#8b9ec4";
const NAVIGATION_STORAGE_PREFIX="checkpoint-navigation-v1:";

type NavigationSnapshot = {
  version:1;
  userId:string;
  activeNotebookId:string|null;
  activeMarkdownNotebookId:string|null;
  view:"planner"|"cover";
  plannerPage:"day"|"month";
  date:string;
  monthCursor:string;
};

function navigationStorageKey(userId:string) {
  return NAVIGATION_STORAGE_PREFIX+userId;
}

function plannerEntrySnapshotKey(notebookId:string,date:string) {
  return `${notebookId}:${date}`;
}

function plannerFreeNoteDraftKey(userId:string,notebookId:string,date:string) {
  return `checkpoint-planner-free-note-v1:${userId}:${notebookId}:${date}`;
}

function readPlannerFreeNoteDraft(key:string):{value:string;updatedAt:number}|null {
  try {
    const raw=window.localStorage.getItem(key);
    if(!raw)return null;
    const parsed:unknown=JSON.parse(raw);
    if(!parsed||typeof parsed!=="object")return null;
    const draft=parsed as {value?:unknown;updatedAt?:unknown};
    if(typeof draft.value!=="string"||typeof draft.updatedAt!=="number"||!Number.isFinite(draft.updatedAt))return null;
    return {value:draft.value,updatedAt:draft.updatedAt};
  } catch {
    return null;
  }
}

function writePlannerFreeNoteDraft(key:string,value:string) {
  try {
    window.localStorage.setItem(key,JSON.stringify({value,updatedAt:Date.now()}));
  } catch {
    // Keep editing available if local storage is unavailable or full.
  }
}

function isValidDateKey(value:unknown):value is string {
  if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const [year,month,day]=value.split("-").map(Number);
  const parsed=new Date(year,month-1,day);
  return parsed.getFullYear()===year&&parsed.getMonth()===month-1&&parsed.getDate()===day;
}

function isValidMonthCursor(value:unknown):value is string {
  if(typeof value!=="string"||!/^\d{4}-\d{2}$/.test(value))return false;
  const month=Number(value.slice(5,7));
  return month>=1&&month<=12;
}

function parseMonthEntries(raw: unknown): Record<string, MonthEntry> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const result: Record<string, MonthEntry> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !value || typeof value !== "object" || Array.isArray(value)) continue;
    const item = value as Record<string, unknown>;
    result[key] = {
      note: typeof item.note === "string" ? item.note.slice(0, 100) : "",
      important: item.important === true,
      stickers: Array.isArray(item.stickers) ? item.stickers.filter((sticker): sticker is string => typeof sticker === "string").slice(0, 3) : []
    };
  }
  return result;
}

function parseMonthMemos(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw as Record<string, unknown>)
      .filter(([key, value]) => /^\d{4}-\d{2}$/.test(key) && typeof value === "string")
      .map(([key, value]) => [key, (value as string).slice(0, 3000)])
  );
}
function parseFocusItems(raw: unknown): FocusItem[] {
  const makeBlankRows = (items: FocusItem[]) => {
    const rows = items.slice(0, 30);
    while (rows.length < 5) rows.push({ id: createId(), text: "", checked: false });
    return rows;
  };
  if (typeof raw !== "string" || !raw.trim()) return makeBlankRows([]);
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const rows = parsed.flatMap((item, index): FocusItem[] => {
        if (typeof item === "string") return [{ id: createId(), text: item, checked: false }];
        if (!item || typeof item !== "object") return [];
        const value = item as Partial<FocusItem>;
        if (typeof value.text !== "string") return [];
        return [{ id: typeof value.id === "string" && value.id ? value.id : `focus-${index + 1}-${createId()}`, text: value.text, checked: value.checked === true }];
      });
      return makeBlankRows(rows);
    }
  } catch {
    // Older planner entries contain plain text rather than a JSON list.
  }
  const legacyRows = raw.split(/\r?\n/).filter(line => line.trim()).map(text => ({ id: createId(), text, checked: false }));
  return makeBlankRows(legacyRows);
}

function parseFreeNote(raw: unknown): string {
  if (typeof raw !== "string" || !raw.trim()) return "";
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const rows = parsed.flatMap((item): string[] => {
        if (typeof item === "string") return [item];
        if (item && typeof item === "object" && typeof (item as { text?: unknown }).text === "string") return [(item as { text: string }).text];
        return [];
      });
      while (rows.length && !rows[rows.length - 1].trim()) rows.pop();
      return rows.join("\n");
    }
  } catch {
    // Existing plain-text notes are kept as written.
  }
  return raw.replace(/^\s*[-•]\s?/gm, "");
}
function AppIcon() {
  return <span className="brand-icon"><Check size={18} strokeWidth={3}/></span>;
}

export default function Planner() {
  const [user,setUser]=useState<User|null>(null);
  const [checking,setChecking]=useState(true);
  const [notebookTypeChosen,setNotebookTypeChosen]=useState(false);
  const [notebookTypeNotice,setNotebookTypeNotice]=useState("");
  const [notebooks,setNotebooks]=useState<NotebookRecord[]>([]);
  const [notebookFolders,setNotebookFolders]=useState<NotebookFolder[]>([]);
  const [pendingNotebookFolderId,setPendingNotebookFolderId]=useState<string|null>(null);
  const [notebookCoverPhotoUrls,setNotebookCoverPhotoUrls]=useState<Record<string,string>>({});
  const [libraryRefresh,setLibraryRefresh]=useState(0);
  const [activeNotebookId,setActiveNotebookId]=useState<string|null>(null);
  const [activeMarkdownNotebookId,setActiveMarkdownNotebookId]=useState<string|null>(null);
  const [libraryLoading,setLibraryLoading]=useState(false);
  const [libraryReadyUserId,setLibraryReadyUserId]=useState<string|null>(null);
  const [navigationRestoredUserId,setNavigationRestoredUserId]=useState<string|null>(null);
  const [creatingNotebook,setCreatingNotebook]=useState(false);
  const pendingAuthUser=useRef<User|null>(null);
  const authenticatedUser=useRef<User|null>(null);
  const [view,setView]=useState<"planner"|"cover">("planner");
  const [plannerPage,setPlannerPage]=useState<"day"|"month">("day");
  const [monthCursor,setMonthCursor]=useState(()=>getLocalDateString().slice(0,7));
  const [monthStickerDate,setMonthStickerDate]=useState<string|null>(null);
  const monthStickerPickerRef=useRef<HTMLDivElement>(null);
  const monthStickerTriggerRef=useRef<HTMLButtonElement>(null);
  const datePickerRef=useRef<HTMLInputElement>(null);
  const [monthStickerPending,setMonthStickerPending]=useState<string|null>(null);
  const [monthStickerCategory,setMonthStickerCategory]=useState("smileys");
  const [monthStickerSearch,setMonthStickerSearch]=useState("");
  const [monthRecentEmojis,setMonthRecentEmojis]=useState<string[]>([]);
  const [date,setDate]=useState(getLocalDateString());
  const [entry,setEntry]=useState<Entry>(()=>emptyEntry(getLocalDateString()));
  const [theme,setTheme]=useState<ThemeName>("blue");
  const [customColor,setCustomColor]=useState("#8b9ec4");
  const [libraryDarkMode,setLibraryDarkMode]=useState(false);
  const [libraryDarkModeLoaded,setLibraryDarkModeLoaded]=useState(false);
  const [cover,setCover]=useState<Cover>(defaultCover);
  const [photoUrls,setPhotoUrls]=useState<Record<string,string>>({});
  const [pen,setPen]=useState(PENS[0]);
  const [tool,setTool]=useState<"paint"|"erase">("paint");
  const [showDeleteAccount,setShowDeleteAccount]=useState(false);
  const [deleteEmail,setDeleteEmail]=useState("");
  const [deletingAccount,setDeletingAccount]=useState(false);
  const [loading,setLoading]=useState(false);
  const [hydrated,setHydrated]=useState(false);
  const [settingsHydrated,setSettingsHydrated]=useState(false);
  const [status,setStatus]=useState("5분마다 자동 저장됩니다.");
  const [alert,setAlert]=useState("");
  const savedSnapshots=useRef<Record<string,string>>({});
  const saveQueueRef=useRef<Promise<boolean>>(Promise.resolve(true));
  const entryRef=useRef(entry);
  const activeNotebookIdRef=useRef(activeNotebookId);
  const lastSettings=useRef("");
  const client=useMemo(()=>supabase(),[]);
  const palette=theme==="custom"?{...themes.custom,accent:sanitizeHex(customColor),cover:sanitizeHex(customColor),soft:setOpacity(customColor,.13),line:setOpacity(customColor,.19)}:themes[theme];
  const vars={"--bg":palette.bg,"--paper":palette.paper,"--ink":palette.ink,"--accent":palette.accent,"--soft":palette.soft,"--line":palette.line,"--cover":palette.cover,"--cover-ink":palette.coverInk} as CSSProperties;
  const libraryPalette=libraryDarkMode?themes.black:themes.blue;
  const libraryThemeStyle={"--bg":libraryPalette.bg,"--paper":libraryPalette.paper,"--ink":libraryPalette.ink,"--accent":libraryPalette.accent,"--soft":libraryPalette.soft,"--line":libraryPalette.line,"--cover":libraryPalette.cover,"--cover-ink":libraryPalette.coverInk} as CSSProperties;
  const activeSettingsNotebookId=activeMarkdownNotebookId??activeNotebookId;

  useEffect(()=>{
    try {
      setLibraryDarkMode(window.localStorage.getItem("checkpoint-app-dark-mode")==="true");
    } catch {
      setLibraryDarkMode(false);
    }
    setLibraryDarkModeLoaded(true);
  },[]);

  useEffect(()=>{
    if(!libraryDarkModeLoaded)return;
    try {
      window.localStorage.setItem("checkpoint-app-dark-mode",String(libraryDarkMode));
    } catch {
      // Keep the current setting if browser storage is unavailable.
    }
  },[libraryDarkMode,libraryDarkModeLoaded]);

  const monthCalendarDays=useMemo(()=>{
    const [year,month]=monthCursor.split("-").map(Number);
    const firstDay=new Date(year,month-1,1);
    const firstCell=new Date(year,month-1,1-firstDay.getDay());
    return Array.from({length:42},(_,index)=>{
      const day=new Date(firstCell.getFullYear(),firstCell.getMonth(),firstCell.getDate()+index);
      return `${day.getFullYear()}-${String(day.getMonth()+1).padStart(2,"0")}-${String(day.getDate()).padStart(2,"0")}`;
    });
  },[monthCursor]);
  const monthStickerItems=useMemo(()=>{
    const query=monthStickerSearch.trim().toLocaleLowerCase();
    if(query) return Array.from(new Set(EMOJI_CATEGORIES.flatMap(category=>category.items.filter(emoji=>
      category.label.toLocaleLowerCase().includes(query)||
      (EMOJI_SEARCH_TERMS[emoji]??"").toLocaleLowerCase().includes(query)||
      emoji.includes(monthStickerSearch.trim())
    ))));
    if(monthStickerCategory==="recent") return monthRecentEmojis;
    const category=EMOJI_CATEGORIES.find(item=>item.id===monthStickerCategory)??EMOJI_CATEGORIES[0];
    return category.items;
  },[monthStickerCategory,monthStickerSearch,monthRecentEmojis]);
  const monthTitle=`${monthCursor.slice(0,4)}. ${monthCursor.slice(5,7)}`;
  const todayKey=getLocalDateString();

  useEffect(()=>{
    if(!monthStickerDate)return;
    const closeOnOutside=(event:Event)=>{
      const target=event.target as Node|null;
      if(!target)return;
      if(monthStickerPickerRef.current?.contains(target)||monthStickerTriggerRef.current?.contains(target))return;
      setMonthStickerDate(null);
    };
    const closeOnEscape=(event:KeyboardEvent)=>{
      if(event.key==="Escape")setMonthStickerDate(null);
    };
    document.addEventListener("pointerdown",closeOnOutside,true);
    document.addEventListener("click",closeOnOutside,true);
    document.addEventListener("keydown",closeOnEscape);
    return()=>{
      document.removeEventListener("pointerdown",closeOnOutside,true);
      document.removeEventListener("click",closeOnOutside,true);
      document.removeEventListener("keydown",closeOnEscape);
    };
  },[monthStickerDate]);

  const beginAuthTransition=useCallback((nextUser:User)=>{
    if(authenticatedUser.current?.id===nextUser.id||pendingAuthUser.current?.id===nextUser.id)return;
    pendingAuthUser.current=nextUser;
    authenticatedUser.current=nextUser;
    setNotebookTypeChosen(false);
    setPendingNotebookFolderId(null);
    setNotebookTypeNotice("");
    setNotebooks([]);
    setNotebookFolders([]);
    setNotebookCoverPhotoUrls({});
    setLibraryReadyUserId(null);
    setNavigationRestoredUserId(null);
    setActiveNotebookId(null);
    setActiveMarkdownNotebookId(null);
    setLibraryLoading(true);
    setUser(nextUser);
  },[]);

  useEffect(()=>{
    if(!client){setChecking(false);return;}
    let mounted=true;
    void client.auth.getUser().then(({data})=>{
      if(mounted){
        const resolvedUser=pendingAuthUser.current??data.user??null;
        if(authenticatedUser.current?.id!==resolvedUser?.id){
          setLibraryReadyUserId(null);
          setNavigationRestoredUserId(null);
          setNotebookTypeChosen(false);
          
          setNotebookTypeNotice("");
        }
        authenticatedUser.current=resolvedUser;
        pendingAuthUser.current=null;
        setUser(resolvedUser);
        setChecking(false);
      }
    });
    const {data:{subscription}}=client.auth.onAuthStateChange((event,session)=>{
      if(!mounted)return;
      if(event==="SIGNED_IN"&&session?.user){
        beginAuthTransition(session.user);
      }else if(event==="SIGNED_OUT"){
        const previousUserId=authenticatedUser.current?.id;
        if(previousUserId) {
          try { window.sessionStorage.removeItem(navigationStorageKey(previousUserId)); } catch {}
        }
        pendingAuthUser.current=null;
        authenticatedUser.current=null;
        setLibraryReadyUserId(null);
        setNavigationRestoredUserId(null);
        setNotebookTypeChosen(false);
        setPendingNotebookFolderId(null);
        setNotebookTypeNotice("");
        setNotebooks([]);
        setNotebookFolders([]);
        setActiveNotebookId(null);
        setActiveMarkdownNotebookId(null);
        setUser(null);
      }else if(event==="INITIAL_SESSION"&&!pendingAuthUser.current){
        const sessionUser=session?.user??null;
        if(authenticatedUser.current?.id!==sessionUser?.id){
          setLibraryReadyUserId(null);
          setNavigationRestoredUserId(null);
          setNotebookTypeChosen(false);
          
          setNotebookTypeNotice("");
        }
        authenticatedUser.current=sessionUser;
        setUser(sessionUser);
      }
      setChecking(false);
    });
    return()=>{
      mounted=false;
      subscription.unsubscribe();
    };
  },[client,beginAuthTransition]);

  useEffect(()=>{
    if(!client||!user){
      setLibraryReadyUserId(null);
      setLibraryLoading(false);
      setPendingNotebookFolderId(null);
      setNotebooks([]);
      setNotebookFolders([]);
      setNotebookCoverPhotoUrls({});
      return;
    }
    const activeClient=client;
    const activeUser=user;
    let active=true;
    async function loadNotebookLibrary(){
      setLibraryReadyUserId(null);
      setLibraryLoading(true);
      const {data,error}=await activeClient.from("notebooks")
        .select("id,notebook_type,title,created_at,updated_at,folder_id")
        .eq("user_id",activeUser.id)
        .order("updated_at",{ascending:false});
      if(!active)return;
      if(error){
        setNotebookTypeNotice("다이어리 목록을 불러오지 못했습니다: "+error.message);
        setNotebooks([]);
        setNotebookFolders([]);
        setNotebookCoverPhotoUrls({});
        setLibraryReadyUserId(activeUser.id);
        setLibraryLoading(false);
        return;
      }

      const rows=data??[];
      const notebookIds=rows.map(row=>row.id);
      let settingsRows: {notebook_id:string;theme:string;custom_color:string;cover:unknown;updated_at?:string}[]=[];
      if(notebookIds.length){
        const {data:settingsData,error:settingsError}=await activeClient.from("planner_settings")
          .select("notebook_id,theme,custom_color,cover,updated_at")
          .eq("user_id",activeUser.id)
          .in("notebook_id",notebookIds);
        if(!active)return;
        if(settingsError){
          setNotebookTypeNotice("표지 정보를 불러오지 못했습니다: "+settingsError.message);
        }else{
          settingsRows=(settingsData??[]) as typeof settingsRows;
          setNotebookTypeNotice("");
        }
      }else{
        setNotebookTypeNotice("");
      }

      const {data:folderRows,error:folderError}=await activeClient.from("notebook_folders")
        .select("id,name,created_at,updated_at")
        .eq("user_id",activeUser.id)
        .order("created_at",{ascending:true});
      if(!active)return;
      if(folderError){
        setNotebookFolders([]);
        setNotebookTypeNotice("폴더 목록을 불러오지 못했습니다: "+folderError.message);
      }else{
        setNotebookFolders((folderRows??[]) as NotebookFolder[]);
      }

      const settingsByNotebook=new Map(settingsRows.map(setting=>[setting.notebook_id,setting]));

      const nextNotebooks:NotebookRecord[]=rows.map(row=>{
        const ownSettings=settingsByNotebook.get(row.id);
        if(!ownSettings)return row as NotebookRecord;
        const rawCover:Partial<Cover>=ownSettings.cover&&typeof ownSettings.cover==="object"
          ?ownSettings.cover as Partial<Cover>
          :{};
        let coverItems:CoverItem[]=Array.isArray(rawCover.items)?rawCover.items:defaultCover.items;
        const subtitleConverted=rawCover.subtitleConverted===true;
        if(!subtitleConverted&&typeof rawCover.subtitle==="string"&&rawCover.subtitle.trim()&&!coverItems.some(item=>item.kind==="text")){
          coverItems=[...coverItems,{id:"migrated-cover-subtitle",kind:"text",value:rawCover.subtitle,x:50,y:69,size:11,rotation:0}];
        }
        coverItems=coverItems.filter(item=>!isCoverBrandSlogan(item)).map(item=>({
          ...item,
          ...(typeof item.color==="string"?{color:sanitizeHex(item.color)}:{}),
          ...(item.kind==="text"?{weight:typeof item.weight==="number"&&Number.isFinite(item.weight)?Math.min(900,Math.max(400,Math.round(item.weight/100)*100)):800}:{})
        }));
        const savedCover:Cover={...defaultCover,...rawCover,subtitle:"",subtitleConverted:true,items:coverItems};
        const themeValue=ownSettings?.theme;
        const safeTheme:ThemeName=themeValue==="custom"?"custom":DEFAULT_NOTEBOOK_THEME;
        return {
          ...row,
          theme:safeTheme,
          custom_color:ownSettings?.custom_color||DEFAULT_NOTEBOOK_CUSTOM_COLOR,
          cover:savedCover
        } as NotebookRecord;
      });

      const imagePaths=new Set<string>();
      for(const notebook of nextNotebooks){
        if(!notebook.cover)continue;
        if(typeof notebook.cover.backgroundImage==="string"&&notebook.cover.backgroundImage){
          imagePaths.add(notebook.cover.backgroundImage);
        }
        for(const item of Array.isArray(notebook.cover.items)?notebook.cover.items:[]){
          if(item.kind==="photo"&&item.value)imagePaths.add(item.value);
        }
      }

      const signedResults=await Promise.all([...imagePaths].map(async path=>{
        const {data:signedData,error:signedError}=await activeClient.storage.from("checkpoint-covers").createSignedUrl(path,60*60);
        return {path,url:signedError?null:signedData?.signedUrl??null};
      }));
      if(!active)return;
      const signedUrlMap:Record<string,string>={};
      for(const result of signedResults)if(result.url)signedUrlMap[result.path]=result.url;
      setNotebookCoverPhotoUrls(signedUrlMap);
      setNotebooks(nextNotebooks);
      setLibraryReadyUserId(activeUser.id);
      setLibraryLoading(false);
    }
    void loadNotebookLibrary();
    return()=>{active=false;};
  },[client,user,libraryRefresh]);

  useEffect(()=>{
    if(!user||libraryReadyUserId!==user.id||navigationRestoredUserId===user.id)return;

    const storageKey=navigationStorageKey(user.id);
    let saved:Partial<NavigationSnapshot>|null=null;
    try {
      const raw=window.sessionStorage.getItem(storageKey);
      if(raw) {
        const parsed:unknown=JSON.parse(raw);
        if(parsed&&typeof parsed==="object"&&!Array.isArray(parsed)) {
          saved=parsed as Partial<NavigationSnapshot>;
        }
      }
    } catch {
      try { window.sessionStorage.removeItem(storageKey); } catch {}
    }

    let restored=false;
    if(saved?.version===1&&saved.userId===user.id) {
      const savedView=saved.view==="cover"?"cover":"planner";
      const savedDate=isValidDateKey(saved.date)?saved.date:getLocalDateString();
      const savedMonth=isValidMonthCursor(saved.monthCursor)?saved.monthCursor:savedDate.slice(0,7);

      if(typeof saved.activeNotebookId==="string"&&!saved.activeMarkdownNotebookId) {
        const target=notebooks.find(notebook=>notebook.id===saved!.activeNotebookId);
        if(target?.notebook_type==="planner") {
          setActiveNotebookId(target.id);
          setActiveMarkdownNotebookId(null);
          setView(savedView);
          setPlannerPage(saved.plannerPage==="month"?"month":"day");
          setDate(savedDate);
          setMonthCursor(savedMonth);
          restored=true;
        }
      }else if(typeof saved.activeMarkdownNotebookId==="string"&&!saved.activeNotebookId) {
        const target=notebooks.find(notebook=>notebook.id===saved!.activeMarkdownNotebookId);
        if(target&&(target.notebook_type==="free-notes"||target.notebook_type==="diary")) {
          setActiveNotebookId(null);
          setActiveMarkdownNotebookId(target.id);
          setView(savedView);
          restored=true;
        }
      }
    }

    if(!restored) {
      setActiveNotebookId(null);
      setActiveMarkdownNotebookId(null);
      setView("planner");
    }
    setNavigationRestoredUserId(user.id);
  },[user,libraryReadyUserId,navigationRestoredUserId,notebooks]);

  useEffect(()=>{
    if(!user||libraryReadyUserId!==user.id||navigationRestoredUserId!==user.id)return;
    const snapshot:NavigationSnapshot={
      version:1,
      userId:user.id,
      activeNotebookId,
      activeMarkdownNotebookId,
      view,
      plannerPage,
      date,
      monthCursor
    };
    try {
      window.sessionStorage.setItem(navigationStorageKey(user.id),JSON.stringify(snapshot));
    } catch {
      // Navigation restoration is optional when browser storage is unavailable.
    }
  },[user,libraryReadyUserId,navigationRestoredUserId,activeNotebookId,activeMarkdownNotebookId,view,plannerPage,date,monthCursor]);

  useEffect(()=>{
    if(!user||activeNotebookId||activeMarkdownNotebookId)return;
    const metadata=user.user_metadata??{};
    const savedTheme=metadata.checkpoint_default_theme;
    const nextTheme:ThemeName=savedTheme==="custom"?"custom":DEFAULT_NOTEBOOK_THEME;
    const savedColor=typeof metadata.checkpoint_default_custom_color==="string"
      ?metadata.checkpoint_default_custom_color:"#8b9ec4";
    setTheme(nextTheme);
    setCustomColor(sanitizeHex(savedColor));
  },[user,activeNotebookId,activeMarkdownNotebookId]);

  useEffect(()=>{
    if(!client||!user||!activeSettingsNotebookId){setSettingsHydrated(false);return;}
    let active=true;setSettingsHydrated(false);
    void (async()=>{
      const {data,error}=await client.from("planner_settings").select("theme,custom_color,cover").eq("user_id",user.id).eq("notebook_id",activeSettingsNotebookId).maybeSingle();
      if(!active)return;
      if(error)setAlert(`설정을 불러오지 못했습니다: ${error.message}`);

      const metadata=user.user_metadata??{};
      const defaultTheme=metadata.checkpoint_default_theme;
      const fallbackTheme:ThemeName=defaultTheme==="custom"?"custom":DEFAULT_NOTEBOOK_THEME;
      const defaultColor=typeof metadata.checkpoint_default_custom_color==="string"
        ?sanitizeHex(metadata.checkpoint_default_custom_color):DEFAULT_NOTEBOOK_CUSTOM_COLOR;
      const t=data?.theme;
      const nextTheme:ThemeName=t==="custom"?"custom":fallbackTheme;
      const nextCustom=data?.custom_color||defaultColor;
      const savedCover:Partial<Cover>=data?.cover&&typeof data.cover==="object"
        ?data.cover as Partial<Cover>:{};
      let coverItems:CoverItem[]=Array.isArray(savedCover.items)?savedCover.items:defaultCover.items;
      const subtitleConverted=savedCover.subtitleConverted===true;
      if(!subtitleConverted&&typeof savedCover.subtitle==="string"&&savedCover.subtitle.trim()&&!coverItems.some(item=>item.kind==="text")){
        coverItems=[...coverItems,{id:"migrated-cover-subtitle",kind:"text",value:savedCover.subtitle,x:50,y:69,size:11,rotation:0}];
      }
      const removedBrandSlogan=coverItems.some(isCoverBrandSlogan);
      coverItems=coverItems.filter(item=>!isCoverBrandSlogan(item)).map(item=>({
        ...item,
        ...(typeof item.color==="string"?{color:sanitizeHex(item.color)}:{}),
        ...(item.kind==="text"?{weight:typeof item.weight==="number"&&Number.isFinite(item.weight)?Math.min(900,Math.max(400,Math.round(item.weight/100)*100)):800}: {})
      }));
      const savedPattern=savedCover.backgroundPattern;
      const validPatterns:CoverPattern[]=["none","grid","dots","stripes","polaroid"];
      const nextCover:Cover={
        subtitle:"",
        subtitleConverted:true,
        items:coverItems,
        monthEntries:parseMonthEntries(savedCover.monthEntries),
        monthMemos:parseMonthMemos(savedCover.monthMemos),
        backgroundPattern:validPatterns.includes(savedPattern as CoverPattern)?savedPattern as CoverPattern:"grid",
        ...(typeof savedCover.backgroundColor==="string"?{backgroundColor:savedCover.backgroundColor}:{}),
        ...(typeof savedCover.backgroundImage==="string"?{backgroundImage:savedCover.backgroundImage}:{}),
        ...(typeof savedCover.patternColor==="string"?{patternColor:sanitizeHex(savedCover.patternColor)}:{}),
        patternThickness:typeof savedCover.patternThickness==="number"&&Number.isFinite(savedCover.patternThickness)?Math.min(8,Math.max(1,Math.round(savedCover.patternThickness))):2,
        backgroundPositionX:typeof savedCover.backgroundPositionX==="number"&&Number.isFinite(savedCover.backgroundPositionX)?Math.min(100,Math.max(0,savedCover.backgroundPositionX)):50,
        backgroundPositionY:typeof savedCover.backgroundPositionY==="number"&&Number.isFinite(savedCover.backgroundPositionY)?Math.min(100,Math.max(0,savedCover.backgroundPositionY)):50
      };
      setTheme(nextTheme);setCustomColor(nextCustom);setCover(nextCover);
      lastSettings.current=removedBrandSlogan?"":JSON.stringify({theme:nextTheme,customColor:nextCustom,cover:nextCover});
      setSettingsHydrated(true);
    })();
    return()=>{active=false;};
  },[user,client,activeSettingsNotebookId]);

  useEffect(()=>{
    if(!client||!user||!activeNotebookId){setHydrated(false);return;}
    let active=true;setLoading(true);setHydrated(false);setAlert("");
    void client.from("planner_entries").select("entry_date,color_labels,dday,header_label,header_value,focus,keypoint,todos,memo,timetable,updated_at")
      .eq("user_id",user.id).eq("notebook_id",activeNotebookId).eq("entry_date",date).maybeSingle().then(({data,error})=>{
        if(!active)return;
        if(error)setAlert(`기록을 불러오지 못했습니다: ${error.message}`);
        const serverEntry:Entry=data?{
          date,
          colorLabels:Array.isArray(data.color_labels)?Array.from({length:PENS.length},(_,index)=>typeof data.color_labels[index]==="string"?data.color_labels[index]:""):["","","","",""],
          dday:data.dday||"",headerLabel:data.header_label||"",headerValue:data.header_value||"",focusItems:parseFocusItems(data.focus),freeNote:parseFreeNote(data.keypoint),
          todos:(()=>{
            const savedTodos:Todo[]=Array.isArray(data.todos)?data.todos.slice(0,10).map((todo:Partial<Todo>,idx:number)=>{
              const todoStatus:TodoStatus=todo.status==="todo"||todo.status==="doing"||todo.status==="done"?todo.status:todo.checked?"done":"todo";
              return {id:todo.id||`todo-${idx+1}`,title:todo.title||"",checked:todoStatus==="done",status:todoStatus};
            }):[];
            return Array.from({length:10},(_,idx)=>savedTodos[idx]??{id:`todo-slot-${idx+1}`,title:"",checked:false,status:"todo" as const});
          })(),
          memo:data.memo||"",timetable:data.timetable&&typeof data.timetable==="object"?data.timetable:{}
        }:emptyEntry(date);
        const draftKey=plannerFreeNoteDraftKey(user.id,activeNotebookId,date);
        const draft=readPlannerFreeNoteDraft(draftKey);
        const serverUpdatedAt=data?.updated_at?Date.parse(data.updated_at):0;
        const restoreDraft=!!draft&&draft.value!==serverEntry.freeNote&&(
          draft.updatedAt>serverUpdatedAt||(!serverEntry.freeNote&&!!draft.value)
        );
        const next:Entry=restoreDraft?{...serverEntry,freeNote:draft!.value}:serverEntry;
        if(draft&&!restoreDraft){
          try { window.localStorage.removeItem(draftKey); } catch {}
        }
        const entryKey=plannerEntrySnapshotKey(activeNotebookId,date);
        savedSnapshots.current[entryKey]=JSON.stringify(serverEntry);
        entryRef.current=next;
        setEntry(next);setHydrated(true);setLoading(false);
        setStatus(restoreDraft?"임시 저장된 프리노트 내용을 복원했습니다. 저장을 확인하고 있습니다.":"5분마다 자동 저장됩니다.");
      });
    return()=>{active=false;};
  },[client,user,activeNotebookId,date]);

  const saveNow=useCallback((current:Entry):Promise<boolean>=>{
    if(!client||!user||!activeNotebookId||!hydrated)return Promise.resolve(false);
    const notebookId=activeNotebookId;
    const userId=user.id;
    const entryKey=plannerEntrySnapshotKey(notebookId,current.date);
    const draftKey=plannerFreeNoteDraftKey(userId,notebookId,current.date);
    const snapshot=JSON.stringify(current);
    const queuedSave=saveQueueRef.current.catch(()=>false).then(async()=>{
      if(snapshot===savedSnapshots.current[entryKey]){
        const draft=readPlannerFreeNoteDraft(draftKey);
        if(draft?.value===current.freeNote){
          try { window.localStorage.removeItem(draftKey); } catch {}
        }
        return true;
      }
      const updatedAt=new Date().toISOString();
      setStatus("자동 저장 중입니다.");
      try {
        const {data:savedRow,error}=await client.from("planner_entries").upsert({
          user_id:userId,notebook_id:notebookId,entry_date:current.date,date_label:formatDateLabel(current.date),dday:current.dday,header_label:current.headerLabel,
          header_value:current.headerValue,focus:JSON.stringify(current.focusItems),keypoint:current.freeNote,
          todos:current.todos,memo:current.memo,timetable:current.timetable,color_labels:current.colorLabels,updated_at:updatedAt
        },{onConflict:"notebook_id,entry_date"}).select("keypoint").single();
        if(error)throw error;
        if((savedRow?.keypoint??"")!==current.freeNote){
          throw new Error("저장된 프리노트 내용이 입력 내용과 일치하지 않습니다.");
        }
        savedSnapshots.current[entryKey]=snapshot;
        const draft=readPlannerFreeNoteDraft(draftKey);
        if(draft?.value===current.freeNote){
          try { window.localStorage.removeItem(draftKey); } catch {}
        }
        const {error:notebookError}=await client.from("notebooks").update({updated_at:updatedAt}).eq("id",notebookId).eq("user_id",userId);
        if(notebookError)throw notebookError;
        setNotebooks(currentNotebooks=>currentNotebooks.map(notebook=>notebook.id===notebookId?{...notebook,updated_at:updatedAt}:notebook));
        if(activeNotebookIdRef.current===notebookId&&entryRef.current.date===current.date){
          setStatus(JSON.stringify(entryRef.current)===snapshot?"자동 저장되었습니다.":"변경 내용은 5분마다 자동 저장됩니다.");
        }
        return true;
      } catch(error) {
        const message=error instanceof Error?error.message:"알 수 없는 오류";
        setStatus("저장하지 못했습니다. 다시 시도해 주세요.");
        setAlert(`기록 저장에 실패했습니다: ${message}`);
        return false;
      }
    });
    saveQueueRef.current=queuedSave;
    return queuedSave;
  },[client,user,activeNotebookId,hydrated]);

  useEffect(()=>{
    entryRef.current=entry;
  },[entry]);

  useEffect(()=>{
    activeNotebookIdRef.current=activeNotebookId;
  },[activeNotebookId]);

  useEffect(()=>{
    if(!hydrated||!activeNotebookId)return;
    const timer=window.setInterval(()=>{
      const current=entryRef.current;
      const entryKey=plannerEntrySnapshotKey(activeNotebookId,current.date);
      if(JSON.stringify(current)!==savedSnapshots.current[entryKey])void saveNow(current);
    },5*60*1000);
    return()=>window.clearInterval(timer);
  },[hydrated,activeNotebookId,saveNow]);

  useEffect(()=>{
    if(!hydrated||!activeNotebookId)return;
    const entryKey=plannerEntrySnapshotKey(activeNotebookId,entry.date);
    if(JSON.stringify(entry)===savedSnapshots.current[entryKey])return;
    setStatus("변경 내용은 0.9초 후 자동 저장됩니다.");
  },[entry,hydrated,activeNotebookId]);

  useEffect(()=>{
    if(!hydrated||!activeNotebookId)return;
    const timer=window.setTimeout(()=>void saveNow(entryRef.current),900);
    return()=>window.clearTimeout(timer);
  },[entry.freeNote,hydrated,activeNotebookId,saveNow]);

  useEffect(()=>{
    if(!client||!user||!activeSettingsNotebookId||!settingsHydrated)return;
    const snapshot=JSON.stringify({theme,customColor,cover});if(snapshot===lastSettings.current)return;
    const t=setTimeout(async()=>{
      const updatedAt=new Date().toISOString();
      const {error}=await client.from("planner_settings").upsert({user_id:user.id,notebook_id:activeSettingsNotebookId,theme,custom_color:customColor,cover,updated_at:updatedAt},{onConflict:"notebook_id"});
      if(error)setAlert(`테마/표지 저장에 실패했습니다: ${error.message}`);
      else{
        lastSettings.current=snapshot;
        await client.from("notebooks").update({updated_at:updatedAt}).eq("id",activeSettingsNotebookId).eq("user_id",user.id);
      }
    },850);
    return()=>clearTimeout(t);
  },[client,user,activeSettingsNotebookId,settingsHydrated,theme,customColor,cover]);

  const saveSettingsNow=useCallback(async()=>{
    if(!client||!user||!activeSettingsNotebookId)return true;
    if(!settingsHydrated){
      setAlert("다이어리 설정을 불러오는 중입니다. 잠시 후 다시 시도해 주세요.");
      return false;
    }
    const snapshot=JSON.stringify({theme,customColor,cover});
    if(snapshot===lastSettings.current)return true;
    const updatedAt=new Date().toISOString();
    const {error}=await client.from("planner_settings").upsert({
      user_id:user.id,notebook_id:activeSettingsNotebookId,theme,custom_color:customColor,cover,updated_at:updatedAt
    },{onConflict:"notebook_id"});
    if(error){
      setAlert("다이어리 설정 저장에 실패했습니다: "+error.message);
      return false;
    }
    lastSettings.current=snapshot;
    await client.from("notebooks").update({updated_at:updatedAt})
      .eq("id",activeSettingsNotebookId).eq("user_id",user.id);
    setNotebooks(current=>current.map(notebook=>notebook.id===activeSettingsNotebookId
      ? {...notebook,theme,custom_color:customColor,cover,updated_at:updatedAt}
      : notebook));
    return true;
  },[client,user,activeSettingsNotebookId,settingsHydrated,theme,customColor,cover]);

  useEffect(()=>{
    if(!client||!user||!activeSettingsNotebookId)return;
    let active=true;
    const paths=[...cover.items.filter(item=>item.kind==="photo" && !photoUrls[item.value]).map(i=>i.value),...(cover.backgroundImage&&!photoUrls[cover.backgroundImage]?[cover.backgroundImage]:[])];
    const unique=[...new Set(paths)];
    if(!unique.length)return;
    void Promise.all(unique.map(async path=>{
      const {data,error}=await client.storage.from("checkpoint-covers").createSignedUrl(path,60*60);
      return {path,url:error?null:data.signedUrl};
    })).then(res=>{if(active)setPhotoUrls(old=>({...old,...Object.fromEntries(res.filter(r=>r.url).map(r=>[r.path,r.url!]))}));});
    return()=>{active=false;};
  },[client,user,activeSettingsNotebookId,cover.items,cover.backgroundImage,photoUrls]);

  async function handleUpload(file:File,asBackground=false) {
    if(!client||!user)return;
    if(!["image/jpeg","image/png","image/webp","image/gif"].includes(file.type)){setAlert("PNG, JPG, WEBP, GIF 형식의 이미지만 업로드할 수 있습니다.");return;}
    if(file.size>5*1024*1024){setAlert("이미지는 5MB 이하만 업로드할 수 있습니다.");return;}
    let aspectRatio=1;
    if(!asBackground) {
      const objectUrl=URL.createObjectURL(file);
      try {
        const image=new Image();
        image.src=objectUrl;
        await image.decode();
        if(!image.naturalWidth||!image.naturalHeight)throw new Error("이미지 크기를 확인하지 못했습니다.");
        aspectRatio=image.naturalWidth/image.naturalHeight;
      } catch {
        setAlert("이미지 크기를 확인하지 못했습니다. 다른 이미지를 선택해 주세요.");
        return;
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    }
    const ext=({"image/jpeg":"jpg","image/png":"png","image/webp":"webp","image/gif":"gif"} as Record<string,string>)[file.type];
    const path=`${user.id}/${createId()}.${ext}`;
    const {error}=await client.storage.from("checkpoint-covers").upload(path,file,{contentType:file.type,upsert:false});
    if(error){setAlert(`이미지 업로드에 실패했습니다: ${error.message}`);return;}
    const signed=await client.storage.from("checkpoint-covers").createSignedUrl(path,60*60);
    if(signed.data)setPhotoUrls(old=>({...old,[path]:signed.data.signedUrl}));
    if(asBackground)setCover(c=>({...c,backgroundImage:path,backgroundPositionX:50,backgroundPositionY:50}));
    else {
      const width=Math.max(5,Math.min(40,32*aspectRatio/.72));
      setCover(c=>({...c,items:[...c.items,{id:createId(),kind:"photo",value:path,x:50,y:52,size:96,width,aspectRatio,rotation:0}]}));
    }
  }

  async function signOut() {
    if(!client)return;
    if(hydrated&&!(await saveNow(entryRef.current)))return;
    if(!await saveSettingsNow())return;
    try { window.sessionStorage.removeItem(navigationStorageKey(user?.id??"")); } catch {}
    await client.auth.signOut();setUser(null);setView("planner");setNotebookTypeChosen(false);setActiveMarkdownNotebookId(null);setNotebookTypeNotice("");
  }

  async function deleteAccount() {
    if(!client||!user?.email||deletingAccount)return;
    if(deleteEmail.trim().toLowerCase()!==user.email.toLowerCase()) {
      setAlert("로그인한 이메일 주소와 일치하지 않습니다.");
      return;
    }
    setDeletingAccount(true);
    setAlert("");
    try {
      const {data,error}=await client.functions.invoke("delete-account",{
        body:{confirmEmail:deleteEmail.trim()},
      });
      if(error) {
        const detail=typeof data?.error==="string"?data.error:error.message;
        throw new Error(detail||"계정 삭제 요청에 실패했습니다.");
      }
      if(!data?.success) throw new Error(data?.error||"계정 삭제를 완료하지 못했습니다.");
      try { window.sessionStorage.removeItem(navigationStorageKey(user.id)); } catch {}
      await client.auth.signOut({scope:"local"});
      authenticatedUser.current=null;
      pendingAuthUser.current=null;
      setUser(null);
      setActiveMarkdownNotebookId(null);
      setView("planner");
      setNotebookTypeChosen(false);
      
      setNotebookTypeNotice("");
      setShowDeleteAccount(false);
      setDeleteEmail("");
      setPhotoUrls({});
      setAlert("");
    } catch(error) {
      setAlert(error instanceof Error?"계정 삭제 중 오류가 발생했습니다: "+error.message:"계정 삭제 중 오류가 발생했습니다.");
    } finally {
      setDeletingAccount(false);
    }
  }

  const deleteAccountModal=showDeleteAccount&&user?(
    <div className="modal-backdrop" style={activeNotebookId?vars:activeMarkdownNotebookId?(libraryDarkMode?libraryThemeStyle:vars):libraryThemeStyle} onMouseDown={e=>{if(e.target===e.currentTarget&&!deletingAccount)setShowDeleteAccount(false)}} role="presentation">
      <section className="delete-account-modal" role="dialog" aria-modal="true" aria-labelledby="delete-account-title">
        <div className="delete-account-icon"><Trash2 size={22}/></div>
        <div className="eyebrow">ACCOUNT DELETION</div>
        <h2 id="delete-account-title">회원 탈퇴</h2>
        <p>회원 탈퇴를 진행하면 계정과 저장된 다이어리가 영구적으로 삭제됩니다. 삭제한 정보는 복구할 수 없습니다. <strong>탈퇴 후에는 재가입이 제한될 수 있습니다.</strong></p>
        <label className="delete-confirm-label">확인을 위해 로그인한 이메일 주소를 입력해 주세요.
          <input type="email" autoComplete="off" value={deleteEmail} onChange={e=>setDeleteEmail(e.target.value)} placeholder="로그인한 이메일 주소"/>
        </label>
        <div className="delete-account-actions">
          <button type="button" className="outline-btn" disabled={deletingAccount} onClick={()=>{setShowDeleteAccount(false);setDeleteEmail("");}}>취소</button>
          <button type="button" className="delete-confirm-btn" disabled={deletingAccount||deleteEmail.trim().toLowerCase()!==user.email?.toLowerCase()} onClick={()=>void deleteAccount()}>
            {deletingAccount?"삭제 처리 중입니다...":"계정 영구 삭제"}
          </button>
        </div>
      </section>
    </div>
  ):null;

  function updateTodo(id:string,patch:Partial<Entry["todos"][number]>) {
    setEntry(v=>({...v,todos:v.todos.map(item=>item.id===id?{...item,...patch}:item)}));
  }
  function updateMonthEntry(dayKey:string,patch:Partial<MonthEntry>) {
    setCover(current=>{
      const existing=current.monthEntries?.[dayKey]??{note:"",important:false,stickers:[]};
      return {...current,monthEntries:{...(current.monthEntries??{}),[dayKey]:{...existing,...patch}}};
    });
  }
  function updateMonthNote(dayKey:string,textarea:HTMLTextAreaElement) {
    let value=textarea.value;
    while(value.length>0&&textarea.scrollHeight>textarea.clientHeight+1) {
      value=value.slice(0,-1);
      textarea.value=value;
    }
    updateMonthEntry(dayKey,{note:value});
  }
  function shiftMonth(offset:number) {
    const [year,month]=monthCursor.split("-").map(Number);
    const next=new Date(year,month-1+offset,1);
    setMonthCursor(`${next.getFullYear()}-${String(next.getMonth()+1).padStart(2,"0")}`);
    setMonthStickerDate(null);
    setMonthStickerPending(null);
  }
  async function navigateDate(nextDate:string) {
    if(!/^\d{4}-\d{2}-\d{2}$/.test(nextDate))return;
    if(hydrated&&!(await saveNow(entryRef.current)))return;
    setDate(nextDate);
    setMonthCursor(nextDate.slice(0,7));
  }
  function shiftDate(offset:number) {
    const [year,month,day]=date.split("-").map(Number);
    const next=new Date(year,month-1,day+offset);
    const nextDate=`${next.getFullYear()}-${String(next.getMonth()+1).padStart(2,"0")}-${String(next.getDate()).padStart(2,"0")}`;
    void navigateDate(nextDate);
  }
  async function openMonthDay(dayKey:string) {
    if(hydrated&&!(await saveNow(entryRef.current)))return;
    setDate(dayKey);
    setMonthCursor(dayKey.slice(0,7));
    setPlannerPage("day");
    setMonthStickerDate(null);
    setMonthStickerPending(null);
  }
  function addMonthSticker(sticker:string) {
    if(!monthStickerDate)return;
    setMonthStickerPending(sticker);
    setMonthStickerDate(null);
    setMonthStickerSearch("");
  }
  function addMonthStickerToDay(dayKey:string) {
    if(!monthStickerPending)return;
    const current=cover.monthEntries?.[dayKey]??{note:"",important:false,stickers:[]};
    if(current.stickers.length>=3){setAlert("날짜 칸에는 스티커를 최대 3개까지 추가할 수 있습니다.");return;}
    updateMonthEntry(dayKey,{stickers:[...current.stickers,monthStickerPending]});
    setMonthStickerPending(null);
  }
  function removeMonthSticker(dayKey:string,index:number) {
    const current=cover.monthEntries?.[dayKey];
    if(!current)return;
    updateMonthEntry(dayKey,{stickers:current.stickers.filter((_,itemIndex)=>itemIndex!==index)});
  }
  function cycleTodoStatus(id:string) {
    setEntry(v=>({...v,todos:v.todos.map(item=>{
      if(item.id!==id)return item;
      const current:TodoStatus=item.status??(item.checked?"done":"todo");
      const next:TodoStatus=current==="todo"?"doing":current==="doing"?"done":"todo";
      return {...item,status:next,checked:next==="done"};
    })}));
  }
  function selectNotebookFolder(folderKey:string) {
    if(!user)return;
    try {
      window.sessionStorage.setItem(`checkpoint-library-folder:${user.id}`,folderKey);
    } catch {
      // Keep folder navigation available when browser storage is unavailable.
    }
  }

  async function openNotebookList() {
    if(hydrated&&!(await saveNow(entryRef.current)))return;
    if(!await saveSettingsNow())return;
    setLibraryRefresh(value=>value+1);
    setActiveNotebookId(null);
    setActiveMarkdownNotebookId(null);
    setNotebookTypeChosen(false);
    
    setNotebookTypeNotice("");
  }

  async function createNotebook(type: NotebookType) {
    if(!client||!user||creatingNotebook)return;
    setCreatingNotebook(true);
    setNotebookTypeNotice("");
    setAlert("");
    const title=NOTEBOOK_LABELS[type];
    const folderId=pendingNotebookFolderId;
    const {data,error}=await client.from("notebooks").insert({user_id:user.id,notebook_type:type,title,folder_id:folderId})
      .select("id,notebook_type,title,created_at,updated_at,folder_id").single();
    if(error||!data){
      setNotebookTypeNotice("다이어리를 만들지 못했습니다: "+(error?.message??"알 수 없는 오류"));
      setCreatingNotebook(false);
      return;
    }
    const {error:settingsError}=await client.from("planner_settings").insert({
      user_id:user.id,
      notebook_id:data.id,
      theme:DEFAULT_NOTEBOOK_THEME,
      custom_color:DEFAULT_NOTEBOOK_CUSTOM_COLOR,
      cover:defaultCover
    });
    if(settingsError){
      await client.from("notebooks").delete().eq("id",data.id).eq("user_id",user.id);
      setNotebookTypeNotice("다이어리 설정을 만들지 못했습니다: "+settingsError.message);
      setCreatingNotebook(false);
      return;
    }

    setNotebooks(current=>[{
      ...(data as NotebookRecord),
      theme:DEFAULT_NOTEBOOK_THEME,
      custom_color:DEFAULT_NOTEBOOK_CUSTOM_COLOR,
      cover:defaultCover
    },...current]);
    setNotebookTypeChosen(false);
    setPendingNotebookFolderId(null);
    setNotebookTypeNotice("");
    if(type==="planner"){
      setActiveNotebookId(data.id);
      setView("planner");
      setPlannerPage("day");
      setDate(getLocalDateString());
    }else if(type==="free-notes"||type==="diary"){
      setView("planner");
      setActiveNotebookId(null);
      setActiveMarkdownNotebookId(data.id);
    }else{
      setNotebookTypeNotice(title+" 항목을 책장에 추가했습니다. 전용 편집 화면은 추후 제공될 예정입니다.");
    }
    setCreatingNotebook(false);
  }

  async function renameNotebook(notebook:NotebookRecord,title:string):Promise<boolean> {
    if(!client||!user)return false;
    const nextTitle=title.trim();
    if(!nextTitle){
      setNotebookTypeNotice("다이어리 이름을 입력해 주세요.");
      return false;
    }
    const {data,error}=await client.from("notebooks").update({title:nextTitle})
      .eq("id",notebook.id)
      .eq("user_id",user.id)
      .select("id")
      .single();
    if(error||!data){
      setNotebookTypeNotice("다이어리 이름을 변경하지 못했습니다: "+(error?.message??"변경된 항목을 확인할 수 없습니다."));
      return false;
    }
    setNotebooks(current=>current.map(item=>item.id===notebook.id?{...item,title:nextTitle}:item));
    setNotebookTypeNotice("");
    return true;
  }

  async function createNotebookFolder(name:string):Promise<boolean> {
    if(!client||!user)return false;
    const {data,error}=await client.from("notebook_folders").insert({
      user_id:user.id,
      name:name.trim()
    }).select("id,name,created_at,updated_at").single();
    if(error||!data){
      setNotebookTypeNotice(error?.code==="23505"?"같은 이름의 폴더가 이미 있습니다.":"폴더를 만들지 못했습니다: "+(error?.message??"저장된 폴더를 확인할 수 없습니다."));
      return false;
    }
    setNotebookFolders(current=>[...current,data as NotebookFolder].sort((a,b)=>a.created_at.localeCompare(b.created_at)));
    setNotebookTypeNotice("");
    return true;
  }

  async function renameNotebookFolder(folder:NotebookFolder,name:string):Promise<boolean> {
    if(!client||!user)return false;
    const {data,error}=await client.from("notebook_folders").update({
      name:name.trim(),
      updated_at:new Date().toISOString()
    }).eq("id",folder.id).eq("user_id",user.id)
      .select("id,name,created_at,updated_at").single();
    if(error||!data){
      setNotebookTypeNotice(error?.code==="23505"?"같은 이름의 폴더가 이미 있습니다.":"폴더 이름을 변경하지 못했습니다: "+(error?.message??"변경된 항목을 확인할 수 없습니다."));
      return false;
    }
    setNotebookFolders(current=>current.map(item=>item.id===folder.id?data as NotebookFolder:item));
    setNotebookTypeNotice("");
    return true;
  }

  async function deleteNotebookFolder(folder:NotebookFolder):Promise<boolean> {
    if(!client||!user)return false;
    const {data,error}=await client.from("notebook_folders").delete()
      .eq("id",folder.id).eq("user_id",user.id)
      .select("id").single();
    if(error||!data){
      setNotebookTypeNotice("폴더를 삭제하지 못했습니다: "+(error?.message??"삭제된 항목을 확인할 수 없습니다."));
      return false;
    }
    setNotebookFolders(current=>current.filter(item=>item.id!==folder.id));
    setNotebooks(current=>current.map(notebook=>notebook.folder_id===folder.id?{...notebook,folder_id:null}:notebook));
    setNotebookTypeNotice("");
    return true;
  }

  async function moveNotebookToFolder(notebook:NotebookRecord,folderId:string|null):Promise<boolean> {
    if(!client||!user)return false;
    const {data,error}=await client.from("notebooks").update({folder_id:folderId})
      .eq("id",notebook.id).eq("user_id",user.id)
      .select("id").single();
    if(error||!data){
      setNotebookTypeNotice("다이어리를 폴더로 이동하지 못했습니다: "+(error?.message??"변경된 항목을 확인할 수 없습니다."));
      return false;
    }
    setNotebooks(current=>current.map(item=>item.id===notebook.id?{...item,folder_id:folderId}:item));
    setNotebookTypeNotice("");
    return true;
  }

  async function deleteNotebook(notebook:NotebookRecord):Promise<boolean> {
    if(!client||!user)return false;
    const {error}=await client.from("notebooks").delete()
      .eq("id",notebook.id)
      .eq("user_id",user.id);
    if(error){
      setNotebookTypeNotice("다이어리를 삭제하지 못했습니다: "+error.message);
      return false;
    }
    setNotebooks(current=>current.filter(item=>item.id!==notebook.id));
    setNotebookTypeNotice("");
    return true;
  }

  async function openNotebook(notebook: NotebookRecord) {
    if(notebook.notebook_type!=="free-notes"&&notebook.notebook_type!=="diary"&&notebook.notebook_type!=="planner"){
      setNotebookTypeNotice(NOTEBOOK_LABELS[notebook.notebook_type]+" 편집 화면은 다음 단계에서 연결할게.");
      return;
    }
    if(activeNotebookId&&hydrated&&!(await saveNow(entryRef.current)))return;
    if(!await saveSettingsNow())return;
    if(notebook.notebook_type==="free-notes"||notebook.notebook_type==="diary"){
      setNotebookTypeNotice("");
      setView("planner");
      setActiveNotebookId(null);
      setActiveMarkdownNotebookId(notebook.id);
      return;
    }
    setActiveMarkdownNotebookId(null);
    setActiveNotebookId(notebook.id);
    setView("planner");
    setPlannerPage("day");
    setDate(getLocalDateString());
  }

  if(checking)return <div className="boot-screen"><AppIcon/><h1>CHECKPOINT</h1><p>CHECKPOINT를 불러오는 중입니다...</p></div>;
  if(!user)return <AuthScreen onUser={beginAuthTransition}/>;
  if(libraryReadyUserId!==user.id||navigationRestoredUserId!==user.id)return <div className="boot-screen"><AppIcon/><h1>CHECKPOINT</h1><p>이전 화면을 복원하고 있습니다...</p></div>;
  if(activeMarkdownNotebookId && client){
    const markdownNotebook=notebooks.find(notebook=>notebook.id===activeMarkdownNotebookId);
    if(!markdownNotebook||!settingsHydrated)return <div className="boot-screen"><AppIcon/><h1>CHECKPOINT</h1><p>다이어리 설정을 불러오는 중입니다...</p></div>;

    if(view==="cover")return <>
      <div className="app-shell cover-view" data-theme={theme} style={vars}>
        <SiteHeader
          diaryTitle={markdownNotebook.title}
          onBrandClick={()=>setView("planner")}
          menu={
            <AppSidebar
              key={activeMarkdownNotebookId}
              email={user.email??""}
              currentView="markdown-cover"
              themeStyle={vars}
              notebooks={notebooks}
              folders={notebookFolders}
              currentNotebookId={activeMarkdownNotebookId}
              onFolderSelect={selectNotebookFolder}
              onOpenNotebook={notebookId => {
                const target = notebooks.find(notebook => notebook.id === notebookId);
                if (target) void openNotebook(target);
              }}
              onOpenNotebookList={()=>{void openNotebookList();}}
              onViewChange={setView}
              theme={theme}
              customColor={customColor}
              onThemeChange={setTheme}
              onCustomColorChange={setCustomColor}
              onSignOut={()=>{void signOut();}}
              onDeleteAccount={()=>{setDeleteEmail("");setShowDeleteAccount(true);}}
            />
          }
        />
        <main className="main-area">
          {alert&&<div className="message-banner" role="alert"><CircleHelp size={17}/><span>{alert}</span><button aria-label="알림 닫기" onClick={()=>setAlert("")}><X size={15}/></button></div>}
          <div className="workspace-shell">
            <div className="workspace-canvas">
              <CoverPage cover={cover} setCover={setCover} theme={theme} handleUpload={handleUpload} photoUrls={photoUrls}/>
            </div>
          </div>
        </main>
      </div>
      {deleteAccountModal}
    </>;

    const DiaryEditor = markdownNotebook.notebook_type === "diary" ? PictureDiary : MarkdownDiary;
    return <>
      <DiaryEditor
        key={activeMarkdownNotebookId}
        client={client}
        userId={user.id}
        email={user.email??""}
        notebookId={activeMarkdownNotebookId}
        notebookTitle={markdownNotebook.title}
        themeStyle={vars}
        notebooks={notebooks}
        folders={notebookFolders}
        onFolderSelect={selectNotebookFolder}
        onOpenNotebook={async notebookId => {
          const target = notebooks.find(notebook => notebook.id === notebookId);
          if (target) await openNotebook(target);
        }}
        theme={theme}
        customColor={customColor}
        onThemeChange={setTheme}
        onCustomColorChange={setCustomColor}
        onBack={openNotebookList}
        onOpenCover={()=>setView("cover")}
        onSignOut={signOut}
        onDeleteAccount={()=>{setDeleteEmail("");setShowDeleteAccount(true);}}
      />
      {deleteAccountModal}
    </>;
  }
  if(!activeNotebookId)return <>
    <NotebookLibrary
      key={user.id}
      userId={user.id}
      email={user.email??""}
      themeStyle={libraryThemeStyle}
      darkMode={libraryDarkMode}
      onDarkModeChange={setLibraryDarkMode}
      notebooks={notebooks}
      folders={notebookFolders}
      coverPhotoUrls={notebookCoverPhotoUrls}
      loading={libraryLoading}
      notice={notebookTypeNotice}
      onCreate={folderId=>{setNotebookTypeNotice("");setPendingNotebookFolderId(folderId??null);setNotebookTypeChosen(true);}}
      onCreateFolder={createNotebookFolder}
      onRenameFolder={renameNotebookFolder}
      onDeleteFolder={deleteNotebookFolder}
      onMoveNotebook={moveNotebookToFolder}
      onOpen={notebook=>{void openNotebook(notebook);}}
      onDelete={deleteNotebook}
      onRename={renameNotebook}
      onSignOut={()=>{void signOut();}}
      onDeleteAccount={()=>{setDeleteEmail("");setShowDeleteAccount(true);}}

    />
    {deleteAccountModal}

    {notebookTypeChosen&&<NotebookTypeSelection
      themeStyle={libraryThemeStyle}
      notice={notebookTypeNotice}
      creating={creatingNotebook}
      onContinue={type=>{void createNotebook(type);}}
      onClose={()=>{
        if(creatingNotebook)return;
        setNotebookTypeChosen(false);
        setPendingNotebookFolderId(null);
        setNotebookTypeNotice("");
      }}
    />}
  </>;
  return <div className={view==="planner"?"app-shell planner-view":"app-shell cover-view"} data-theme={theme} style={vars}>
    <SiteHeader
      diaryTitle={notebooks.find(notebook=>notebook.id===activeNotebookId)?.title ?? ""}
      onBrandClick={()=>setView("planner")}
      menu={
        <AppSidebar
          key={activeNotebookId}
          email={user.email??""}
          currentView={view}
          themeStyle={vars}
          notebooks={notebooks}
          folders={notebookFolders}
          currentNotebookId={activeNotebookId}
          onFolderSelect={selectNotebookFolder}
          onOpenNotebook={notebookId => {
            const target = notebooks.find(notebook => notebook.id === notebookId);
            if (target) void openNotebook(target);
          }}
          onOpenNotebookList={()=>{void openNotebookList();}}
          onViewChange={setView}
          theme={theme}
          customColor={customColor}
          onThemeChange={setTheme}
          onCustomColorChange={setCustomColor}
          onSignOut={()=>{void signOut();}}
          onDeleteAccount={()=>{setDeleteEmail("");setShowDeleteAccount(true);}}
        />
      }
    />

    <main className="main-area">

      {alert&&<div className="message-banner" role="alert"><CircleHelp size={17}/><span>{alert}</span><button aria-label="알림 닫기" onClick={()=>setAlert("")}><X size={15}/></button></div>}
      <div className="workspace-shell">
        <div className="workspace-canvas">
      {view==="cover"? <CoverPage cover={cover} setCover={setCover} theme={theme} handleUpload={handleUpload} photoUrls={photoUrls}/> : <>
        {loading?<div className="page-loading">페이지를 불러오는 중입니다...</div>:plannerPage==="month" ? (
          <PlannerSpread className="book-frame month-book-frame">
            
            <div className="book-spine" aria-hidden="true">{Array.from({length:13},(_,i)=><span key={i}/>)}</div>
            <section className="paper-page month-page">
              <div className="month-page-header">
                <div className="month-page-heading">
                  <div className="month-page-title-row">
                    <button type="button" className="month-nav-button" aria-label="이전 달" onClick={()=>shiftMonth(-1)}><ChevronLeft size={17}/></button>
                    <h2 className="month-page-title">{monthTitle}</h2>
                    <button type="button" className="month-nav-button" aria-label="다음 달" onClick={()=>shiftMonth(1)}><ChevronRight size={17}/></button>
                  </div>
                </div>
                <div className="month-page-controls">
                  <button type="button" className="month-today-button" onClick={()=>setMonthCursor(todayKey.slice(0,7))}>오늘</button>
                  {monthStickerPending ? (
                    <div className="month-sticker-pending">
                      <span>{monthStickerPending} 날짜를 선택하세요</span>
                      <button type="button" onClick={()=>setMonthStickerPending(null)}>취소</button>
                    </div>
                  ) : (
                    <button ref={monthStickerTriggerRef} type="button" className="month-sticker-add-button" onClick={()=>{
                      if(monthStickerDate){setMonthStickerDate(null);return;}
                      setMonthStickerSearch("");
                      setMonthStickerDate("picker");
                    }}>
                      <Plus size={12}/> 스티커 추가
                    </button>
                  )}
                  
                </div>
              </div>
              <div className="month-spread-grid">
                <section className="month-half month-half-left" aria-label="일요일부터 수요일">
                  <div className="month-weekdays month-weekdays-left" aria-hidden="true">
                    {["SUN","MON","TUE","WED"].map(day=><span key={day}>{day}</span>)}
                  </div>
                  <div className="month-calendar-grid month-calendar-grid-left">
                    {monthCalendarDays.filter((_,index)=>index%7<4).map(dayKey=>{
                      const inMonth=dayKey.slice(0,7)===monthCursor;
                      const dayNumber=Number(dayKey.slice(-2));
                      const dayEntry=cover.monthEntries?.[dayKey]??{note:"",important:false,stickers:[]};
                      return <div key={dayKey} className={`month-day-cell${inMonth?"":" is-outside"}${dayKey===todayKey?" is-today":""}`}>
                        <div className="month-day-topline">
                          <div className="month-day-date-group">
                              <button type="button" className={`month-day-date${monthStickerPending&&inMonth?" is-sticker-target":""}`} onClick={()=>monthStickerPending?(inMonth&&addMonthStickerToDay(dayKey)):openMonthDay(dayKey)} title={monthStickerPending&&inMonth?"선택한 스티커를 날짜에 추가":"해당 날짜의 DAY 페이지 열기"}>{dayNumber}</button>
                              {dayEntry.stickers.map((sticker,index)=><button type="button" className="month-day-inline-sticker" key={`${sticker}-${index}`} title="스티커 제거" aria-label={`${dayKey} 스티커 제거`} onClick={()=>removeMonthSticker(dayKey,index)}>{sticker}</button>)}
                            </div>
                          {inMonth&&<button type="button" className={dayEntry.important?"month-day-important is-active":"month-day-important"} aria-label={dayEntry.important?"중요한 날 표시 해제":"중요한 날 표시"} aria-pressed={dayEntry.important} title="중요한 날" onClick={()=>updateMonthEntry(dayKey,{important:!dayEntry.important})}><Star size={13} fill={dayEntry.important?"currentColor":"none"}/></button>}
                        </div>
                        <textarea className="month-day-note" rows={1} maxLength={100} aria-label={`${dayKey} 일정`} value={dayEntry.note} disabled={!inMonth} onChange={e=>updateMonthNote(dayKey,e.currentTarget)}/>

                      </div>;
                    })}
                  </div>
                </section>
                <section className="month-half month-half-right" aria-label="목요일부터 토요일 및 메모">
                  <div className="month-weekdays month-weekdays-right" aria-hidden="true">
                    {["THU","FRI","SAT"].map(day=><span key={day}>{day}</span>)}
                    <span className="month-memo-heading">MEMO</span>
                  </div>
                  <div className="month-right-content">
                    <div className="month-calendar-grid month-calendar-grid-right">
                      {monthCalendarDays.filter((_,index)=>index%7>=4).map(dayKey=>{
                        const inMonth=dayKey.slice(0,7)===monthCursor;
                        const dayNumber=Number(dayKey.slice(-2));
                        const dayEntry=cover.monthEntries?.[dayKey]??{note:"",important:false,stickers:[]};
                        return <div key={dayKey} className={`month-day-cell${inMonth?"":" is-outside"}${dayKey===todayKey?" is-today":""}`}>
                          <div className="month-day-topline">
                            <div className="month-day-date-group">
                              <button type="button" className={`month-day-date${monthStickerPending&&inMonth?" is-sticker-target":""}`} onClick={()=>monthStickerPending?(inMonth&&addMonthStickerToDay(dayKey)):openMonthDay(dayKey)} title={monthStickerPending&&inMonth?"선택한 스티커를 날짜에 추가":"해당 날짜의 DAY 페이지 열기"}>{dayNumber}</button>
                              {dayEntry.stickers.map((sticker,index)=><button type="button" className="month-day-inline-sticker" key={`${sticker}-${index}`} title="스티커 제거" aria-label={`${dayKey} 스티커 제거`} onClick={()=>removeMonthSticker(dayKey,index)}>{sticker}</button>)}
                            </div>
                            {inMonth&&<button type="button" className={dayEntry.important?"month-day-important is-active":"month-day-important"} aria-label={dayEntry.important?"중요한 날 표시 해제":"중요한 날 표시"} aria-pressed={dayEntry.important} title="중요한 날" onClick={()=>updateMonthEntry(dayKey,{important:!dayEntry.important})}><Star size={13} fill={dayEntry.important?"currentColor":"none"}/></button>}
                          </div>
                          <textarea className="month-day-note" rows={1} maxLength={100} aria-label={`${dayKey} 일정`} value={dayEntry.note} disabled={!inMonth} onChange={e=>updateMonthNote(dayKey,e.currentTarget)}/>

                        </div>;
                      })}
                    </div>
                    <div className="month-memo-column">
                      <div className="month-memo-panel">
                        <textarea
                          className="month-memo-note"
                          aria-label={`${monthCursor} 월간 메모`}
                          maxLength={3000}
                          value={cover.monthMemos?.[monthCursor]??""}
                          onChange={e=>setCover(current=>({...current,monthMemos:{...(current.monthMemos??{}),[monthCursor]:e.target.value}}))}
                        />
                      </div>
                    </div>
                  </div>
                </section>
              </div>
              {monthStickerDate&&<div ref={monthStickerPickerRef} className="month-sticker-picker cover-emoji-picker" role="dialog" aria-label="이모지 및 기호">
                <div className="cover-emoji-picker-header"><span>이모지 및 기호</span><button type="button" aria-label="이모지 선택 닫기" onClick={()=>setMonthStickerDate(null)}><X size={17}/></button></div>
                <label className="cover-emoji-search"><Search size={17}/><input type="search" autoFocus value={monthStickerSearch} onChange={e=>setMonthStickerSearch(e.target.value)} placeholder="이모지 검색"/></label>
                <div className="cover-emoji-tabs" role="tablist" aria-label="이모지 카테고리">
                  <button type="button" role="tab" aria-selected={monthStickerCategory==="recent"} className={monthStickerCategory==="recent"?"active":""} title="최근 사용" aria-label="최근 사용" onClick={()=>{setMonthStickerCategory("recent");setMonthStickerSearch("");}}>🕘</button>
                  {EMOJI_CATEGORIES.map(category=><button key={category.id} type="button" role="tab" aria-selected={monthStickerCategory===category.id} className={monthStickerCategory===category.id?"active":""} title={category.label} aria-label={category.label} onClick={()=>{setMonthStickerCategory(category.id);setMonthStickerSearch("");}}>{category.icon}</button>)}
                </div>
                <div className="cover-emoji-results">
                  <div className="cover-emoji-category-title">{monthStickerSearch.trim()?"검색 결과":monthStickerCategory==="recent"?"최근 사용":EMOJI_CATEGORIES.find(category=>category.id===monthStickerCategory)?.label??"이모지"}</div>
                  {monthStickerItems.length>0?<div className="cover-emoji-grid">
                    {monthStickerItems.map((sticker,index)=><button type="button" key={`${sticker}-${index}`} title={EMOJI_SEARCH_TERMS[sticker]??sticker} aria-label={`${sticker} 스티커 추가`} onClick={()=>{addMonthSticker(sticker);setMonthRecentEmojis(current=>[sticker,...current.filter(value=>value!==sticker)].slice(0,32));}}>{sticker}</button>)}
                  </div>:<div className="cover-emoji-empty">{monthStickerSearch.trim()?"검색 결과가 없습니다.":"아직 사용한 이모지가 없습니다."}</div>}
                </div>
              </div>}
            </section>
            <div className="planner-index-tabs" role="tablist" aria-label="속지 페이지 선택">
              <button type="button" role="tab" aria-selected="true" className="planner-index-tab is-active" onClick={()=>setMonthStickerDate(null)}><span>MONTH</span></button>
              <button type="button" role="tab" aria-selected="false" className="planner-index-tab" onClick={()=>{setPlannerPage("day");setMonthStickerDate(null);}}><span>DAY</span></button>
            </div>
          </PlannerSpread>
        ) : (
          <PlannerSpread className="book-frame day-book-frame">
          
          <div className="book-spine" aria-hidden="true">{Array.from({length:13},(_,i)=><span key={i}/>)}</div>
          <section className="paper-page left-page">
            <div className="page-date">
              <div className="dday-field">
                <div className="dday-value-row">
                  <span className="dday-prefix">D-</span>
                  <input aria-label="D-day 숫자" type="text" inputMode="numeric" maxLength={4} value={entry.dday.replace(/^D-/i,"").replace(/^D\+/i,"")} onChange={e=>{const value=e.target.value.replace(/\D/g,"").slice(0,4);setEntry(v=>({...v,dday:value?"D-"+value:""}));}}/>
                </div>
              </div>
              <div className="date-main">
                <div className="date-main-row">
                  <button type="button" className="month-nav-button daily-date-nav-button" aria-label="이전 날짜" title="이전 날짜" onClick={()=>shiftDate(-1)}><ChevronLeft size={15}/></button>
                  <span className="date-value">{formatDateLabel(date)}</span>
                  <button type="button" className="month-nav-button daily-date-nav-button" aria-label="다음 날짜" title="다음 날짜" onClick={()=>shiftDate(1)}><ChevronRight size={15}/></button>
                  <div className="date-picker-trigger">
                    <button
                      type="button"
                      className="date-picker-trigger-button"
                      aria-label="달력에서 날짜 선택"
                      title="달력에서 날짜 선택"
                      onClick={()=>{
                        const picker=datePickerRef.current as (HTMLInputElement & {showPicker?:()=>void})|null;
                        if(!picker)return;
                        if(typeof picker.showPicker==="function")picker.showPicker();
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
                      onChange={e=>{void navigateDate(e.target.value);}}
                    />
                  </div>
                </div>
              </div>
            </div>
            <div className="small-info-block"><input className="header-label-input" aria-label="상단 항목 이름" maxLength={16} value={entry.headerLabel} onChange={e=>setEntry(v=>({...v,headerLabel:e.target.value}))} /><input className="header-value-input" aria-label="상단 항목 내용" maxLength={100} value={entry.headerValue} onChange={e=>setEntry(v=>({...v,headerValue:e.target.value}))} /></div>
            <div className="workspace-grid">
              <div className="paper-section time-section">
                <div className="section-heading time-heading">
                  <span>TIME TABLE</span>
                  <div className="time-heading-tools">
                    <div className="marker-colors">{PENS.map((c,i)=><button key={c} type="button" className={tool==="paint"&&pen===c?"marker selected":"marker"} style={{background:c}} aria-label={`형광펜 색상 ${i+1} 선택`} title={["분홍","노랑","연두","하늘","보라"][i]} onClick={()=>{setPen(c);setTool("paint");}}/>)}</div>
                  </div>
                </div>
                <Timetable value={entry.timetable} onChange={timetable=>setEntry(v=>({...v,timetable}))} highlighter={pen} tool={tool}/>
              </div>
              <div className="notes-stack">
                <div className="paper-section focus-section"><div className="section-heading"><span>COLOR GUIDE</span></div>
                  <div className="color-guide-list" aria-label="시간표 형광펜 색상별 의미">
                    {PENS.map((color,index)=><div className="color-guide-row" key={color}>
                      <span className="color-guide-swatch" style={{backgroundColor:color}} aria-hidden="true"/>
                      <input className="color-guide-input" type="text" value={entry.colorLabels[index]??""} aria-label={`${index+1}번째 색상 의미`} onChange={e=>setEntry(current=>({...current,colorLabels:PENS.map((_,i)=>i===index?e.target.value:(current.colorLabels[i]??""))}))}/>
                    </div>)}
                  </div>
                </div>
                <div className="memo-section"><div className="section-heading"><span>MEMO</span></div>
                  <textarea aria-label="자유 메모" value={entry.memo} onChange={e=>setEntry(v=>({...v,memo:e.target.value}))} />
                </div>
              </div>
            </div>
          </section>
          <section className="paper-page right-page">
            <span className="sr-only" role="status" aria-live="polite">{status}</span>
            <div className="right-top"><div className="section-heading todo-header">
              <div className="todo-heading-group"><span>TO DO LIST</span></div>
            </div>
            <div className="todo-list">{entry.todos.slice(0,7).map((todo,idx)=>{
              const todoStatus:TodoStatus=todo.status??(todo.checked?"done":"todo");
              const statusLabel=todoStatus==="todo"?"미완료":todoStatus==="doing"?"부분 완료":"완료";
              return <div className="todo-row" key={todo.id}>
                <span className="todo-number">{String(idx+1).padStart(2,"0")}</span>
                <input className={todoStatus==="done"?"todo-text checked":"todo-text"} value={todo.title}
                  onChange={e=>updateTodo(todo.id,{title:e.target.value})} aria-label={`${idx+1}번째 할 일`}/>
                
                <button type="button" className={`todo-status todo-status-${todoStatus}`} aria-label={`${idx+1}번째 할 일 상태: ${statusLabel}. 클릭하여 변경`} title={statusLabel} aria-pressed={todoStatus==="done"} onClick={()=>cycleTodoStatus(todo.id)}>
                  {todoStatus==="done"?"O":todoStatus==="doing"?"△":"X"}
                </button>
              </div>;
            })}</div></div>
            <div className="paper-section key-section"><div className="section-heading"><span>FREE NOTE</span></div>
              <div className="free-note-paper">
                <textarea
                  className="free-note-input"
                  rows={10}
                  aria-label="자유롭게 작성하는 다이어리"
                  value={entry.freeNote}
                  onChange={event=>{
                    const value=event.currentTarget.value;
                    const next={...entryRef.current,freeNote:value};
                    entryRef.current=next;
                    setEntry(next);
                    if(user&&activeNotebookId){
                      writePlannerFreeNoteDraft(plannerFreeNoteDraftKey(user.id,activeNotebookId,next.date),value);
                    }
                  }}
                  onBlur={()=>{void saveNow(entryRef.current);}}
                />
              </div>
            </div>
            
          </section>
          <div className="planner-index-tabs" role="tablist" aria-label="속지 페이지 선택">
            <button type="button" role="tab" aria-selected="false" className="planner-index-tab" onClick={()=>{setPlannerPage("month");setMonthCursor(date.slice(0,7));setMonthStickerDate(null);}}><span>MONTH</span></button>
            <button type="button" role="tab" aria-selected="true" className="planner-index-tab is-active" onClick={()=>setMonthStickerDate(null)}><span>DAY</span></button>
          </div>
        </PlannerSpread>
        )}
      </>}
        </div>
      </div>
    </main>

    {deleteAccountModal}

  </div>;
}
