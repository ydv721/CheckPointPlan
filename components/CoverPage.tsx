"use client";

import { useMemo, useRef, useState, type CSSProperties, type Dispatch, type SetStateAction, type PointerEvent as ReactPointerEvent } from "react";
import { Check, ChevronDown, Expand, ImagePlus, Plus, RotateCw, Search, Trash2 } from "lucide-react";
import PlannerSpread from "@/components/PlannerSpread";
import { clamp, createId } from "@/lib/utils";
import { COVER_PATTERNS } from "@/lib/cover";
import { EMOJI_CATEGORIES, EMOJI_SEARCH_TERMS } from "@/lib/emoji";
import { themes, type Cover, type CoverItem, type CoverPattern, type ThemeName } from "@/lib/types";

export default function CoverPage({cover,setCover,theme,handleUpload,photoUrls}: {
  cover:Cover;setCover:Dispatch<SetStateAction<Cover>>;
  theme:ThemeName;handleUpload:(file:File,asBackground?:boolean)=>Promise<void>;photoUrls:Record<string,string>;
}) {
  const fileInput=useRef<HTMLInputElement>(null);
  const backgroundInput=useRef<HTMLInputElement>(null);
  const [patternMenuOpen,setPatternMenuOpen]=useState(false);
  const [emojiCategory,setEmojiCategory]=useState("smileys");
  const [emojiSearch,setEmojiSearch]=useState("");
  const [recentEmojis,setRecentEmojis]=useState<string[]>([]);
  const backgroundPanRef=useRef<{pointerId:number;startX:number;startY:number;originX:number;originY:number;overflowX:number;overflowY:number}|null>(null);
  const activePattern:CoverPattern=cover.backgroundPattern??"grid";
  const patternColor=cover.patternColor||(theme==="white"?"#788393":theme==="black"?"#A9B4D5":"#FFFFFF");
  const patternLabel=COVER_PATTERNS.find(pattern=>pattern.value===activePattern)?.label??"모눈";
  type CoverInteraction =
    | {kind:"move";id:string;startX:number;startY:number;originX:number;originY:number;w:number;h:number}
    | {kind:"rotate";id:string;centerX:number;centerY:number;startAngle:number;originRotation:number}
    | {kind:"resize";id:string;centerX:number;centerY:number;startDistance:number;originSize:number;originWidth:number;originHeight:number};
  const [selectedItemId,setSelectedItemId]=useState<string|null>(null);
  const interactionRef=useRef<CoverInteraction|null>(null);

  function startBackgroundPan(e:ReactPointerEvent<HTMLImageElement>) {
    const image=e.currentTarget;
    if(!image.naturalWidth||!image.naturalHeight)return;
    const rect=image.getBoundingClientRect();
    const scale=Math.max(rect.width/image.naturalWidth,rect.height/image.naturalHeight);
    const overflowX=Math.max(0,image.naturalWidth*scale-rect.width);
    const overflowY=Math.max(0,image.naturalHeight*scale-rect.height);
    if(overflowX<1&&overflowY<1)return;
    e.preventDefault();
    backgroundPanRef.current={
      pointerId:e.pointerId,startX:e.clientX,startY:e.clientY,
      originX:cover.backgroundPositionX??50,originY:cover.backgroundPositionY??50,
      overflowX,overflowY
    };
    image.setPointerCapture(e.pointerId);
  }
  function moveBackgroundPan(e:ReactPointerEvent<HTMLImageElement>) {
    const active=backgroundPanRef.current;
    if(!active||active.pointerId!==e.pointerId)return;
    const backgroundPositionX=active.overflowX>0
      ?clamp(active.originX-(e.clientX-active.startX)/active.overflowX*100,0,100)
      :active.originX;
    const backgroundPositionY=active.overflowY>0
      ?clamp(active.originY-(e.clientY-active.startY)/active.overflowY*100,0,100)
      :active.originY;
    setCover(c=>({...c,backgroundPositionX,backgroundPositionY}));
  }
  function finishBackgroundPan(e:ReactPointerEvent<HTMLImageElement>) {
    if(backgroundPanRef.current?.pointerId===e.pointerId)backgroundPanRef.current=null;
  }

  function addSticker(s:string) {
    const item:CoverItem={id:createId(),kind:"sticker",value:s,x:50,y:50,size:60,rotation:0};
    setCover(c=>({...c,items:[...c.items,item]}));
    setSelectedItemId(item.id);
  }
  function selectEmoji(emoji:string) {
    addSticker(emoji);
    setRecentEmojis(current=>[emoji,...current.filter(value=>value!==emoji)].slice(0,32));
  }
  const emojiSearchTerm=emojiSearch.trim();
  const normalizedEmojiSearch=emojiSearchTerm.toLocaleLowerCase();
  const activeEmojiCategory=EMOJI_CATEGORIES.find(category=>category.id===emojiCategory);
  const visibleEmojiItems=useMemo(()=>{
    if(normalizedEmojiSearch) {
      return Array.from(new Set(EMOJI_CATEGORIES.flatMap(category=>category.items.filter(emoji=>
        category.label.toLocaleLowerCase().includes(normalizedEmojiSearch)||
        (EMOJI_SEARCH_TERMS[emoji]??"").toLocaleLowerCase().includes(normalizedEmojiSearch)||
        emoji.includes(emojiSearchTerm)
      ))));
    }
    return emojiCategory==="recent"?recentEmojis:activeEmojiCategory?.items??[];
  },[normalizedEmojiSearch,emojiSearchTerm,emojiCategory,recentEmojis,activeEmojiCategory]);
  function addText() {
    const item:CoverItem={id:createId(),kind:"text",value:"새 텍스트",x:50,y:58,size:16,rotation:0,width:76,height:20};
    setCover(c=>({...c,items:[...c.items,item]}));
    setSelectedItemId(item.id);
  }
  function pointerDown(e:ReactPointerEvent<HTMLElement>,item:CoverItem) {
    if((e.target as HTMLElement).closest(".cover-object-handle"))return;
    const stage=e.currentTarget.closest(".cover-art") as HTMLElement|null;
    const p=stage?.getBoundingClientRect();if(!p)return;
    setSelectedItemId(item.id);
    interactionRef.current={kind:"move",id:item.id,startX:e.clientX,startY:e.clientY,originX:item.x,originY:item.y,w:p.width,h:p.height};
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function startRotate(e:ReactPointerEvent<HTMLButtonElement>,item:CoverItem) {
    e.preventDefault();e.stopPropagation();
    const object=e.currentTarget.parentElement;
    const rect=object?.getBoundingClientRect();if(!rect)return;
    const centerX=rect.left+rect.width/2;
    const centerY=rect.top+rect.height/2;
    interactionRef.current={
      kind:"rotate",id:item.id,centerX,centerY,
      startAngle:Math.atan2(e.clientY-centerY,e.clientX-centerX),
      originRotation:item.rotation??0
    };
    setSelectedItemId(item.id);
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function startResize(e:ReactPointerEvent<HTMLButtonElement>,item:CoverItem) {
    e.preventDefault();e.stopPropagation();
    const object=e.currentTarget.parentElement;
    const rect=object?.getBoundingClientRect();if(!rect)return;
    const centerX=rect.left+rect.width/2;
    const centerY=rect.top+rect.height/2;
    const startDistance=Math.max(8,Math.hypot(e.clientX-centerX,e.clientY-centerY));
    interactionRef.current={
      kind:"resize",id:item.id,centerX,centerY,startDistance,
      originSize:item.size,originWidth:item.width??(item.kind==="photo"?40:76),originHeight:item.height??20
    };
    setSelectedItemId(item.id);
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function pointerMove(e:ReactPointerEvent<HTMLElement>) {
    const active=interactionRef.current;if(!active)return;
    if(active.kind==="move") {
      setCover(c=>({...c,items:c.items.map(i=>i.id===active.id?{...i,
        x:clamp(active.originX+(e.clientX-active.startX)/active.w*100,2,98),
        y:clamp(active.originY+(e.clientY-active.startY)/active.h*100,2,98)}:i)}));
      return;
    }
    if(active.kind==="rotate") {
      const angle=Math.atan2(e.clientY-active.centerY,e.clientX-active.centerX);
      const delta=(angle-active.startAngle)*180/Math.PI;
      const rotation=((active.originRotation+delta+180)%360+360)%360-180;
      setCover(c=>({...c,items:c.items.map(i=>i.id===active.id?{...i,rotation}:i)}));
      return;
    }
    const distance=Math.hypot(e.clientX-active.centerX,e.clientY-active.centerY);
    const ratio=clamp(distance/active.startDistance,.25,10);
    setCover(c=>({...c,items:c.items.map(i=>{
      if(i.id!==active.id)return i;
      const size=clamp(active.originSize*ratio,8,180);
      if(i.kind==="photo") {
        const aspectRatio=typeof i.aspectRatio==="number"&&Number.isFinite(i.aspectRatio)&&i.aspectRatio>0?i.aspectRatio:1;
        const maxWidth=Math.max(5,Math.min(95,94*aspectRatio/.72));
        return {...i,size,width:clamp(active.originWidth*ratio,5,maxWidth)};
      }
      if(i.kind!=="text")return {...i,size};
      return {
        ...i,size,
        width:clamp(active.originWidth*ratio,12,98),
        height:clamp(active.originHeight*ratio,8,94)
      };
    })}));
  }
  function finishInteraction() {
    interactionRef.current=null;
  }
  const updateItem=(id:string,patch:Partial<CoverItem>)=>setCover(c=>({...c,items:c.items.map(item=>item.id===id?{...item,...patch}:item)}));
  const removeItem=(id:string)=>{setCover(c=>({...c,items:c.items.filter(item=>item.id!==id)}));setSelectedItemId(current=>current===id?null:current);};

  return <PlannerSpread as="section" className="cover-layout">
    <div className="cover-stage"><div className="spiral-cover">
      <div className="spiral-binding">{Array.from({length:13},(_,i)=><span key={i}/>)}</div>
      <div className={`cover-art cover-${theme}`} style={{backgroundColor:cover.backgroundColor||undefined}} onPointerDown={e=>{if(e.target===e.currentTarget)setSelectedItemId(null);}}>
        {cover.backgroundImage&&photoUrls[cover.backgroundImage]&&<img className="cover-background-image" src={photoUrls[cover.backgroundImage]} alt="" draggable={false} style={{objectPosition:(cover.backgroundPositionX??50)+"% "+(cover.backgroundPositionY??50)+"%"}} onPointerDown={startBackgroundPan} onPointerMove={moveBackgroundPan} onPointerUp={finishBackgroundPan} onPointerCancel={finishBackgroundPan}/>}
        {activePattern!=="none"&&<div className={`cover-pattern-layer cover-pattern-${activePattern}`} style={{"--pattern-color":patternColor,"--pattern-thickness":(cover.patternThickness??2)+"px","--pattern-preview-thickness":Math.max(1,(cover.patternThickness??2)*0.45)+"px","--pattern-frame-border":(6+(cover.patternThickness??2)*2)+"px","--pattern-frame-bottom":((6+(cover.patternThickness??2)*2)*4.4)+"px","--pattern-preview-frame-border":(3+(cover.patternThickness??2))+"px","--pattern-preview-frame-bottom":(6+(cover.patternThickness??2)*2)+"px"} as CSSProperties} aria-hidden="true"/>}
        <div className="cover-signature" aria-label="CHECKPOINT — YOUR PACE, YOUR CHECKPOINT">
          <svg className="cover-signature-mark" viewBox="0 0 32 32" fill="none" aria-hidden="true">
            <rect x="3.5" y="5" width="21" height="21" rx="6.5" stroke="currentColor" strokeWidth="1.8"/>
            <path d="m9 15.5 4.1 4 7.4-8" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/>
            <path d="M26 2.5c.45 1.65 1.1 2.3 2.7 2.75-1.6.45-2.25 1.1-2.7 2.75-.45-1.65-1.1-2.3-2.7-2.75 1.6-.45 2.25-1.1 2.7-2.75Z" fill="currentColor"/>
          </svg>
          <span className="cover-signature-text">YOUR PACE, YOUR CHECKPOINT</span>
        </div>
        {cover.items.map(item=>{
          const rotation=Number(item.rotation??0);
          const safeRotation=Number.isFinite(rotation)?rotation:0;
          const selected=selectedItemId===item.id;
          const itemStyle:CSSProperties={
            left:String(item.x)+"%",top:String(item.y)+"%",fontSize:item.size,
            transform:"translate(-50%,-50%)",
            rotate:safeRotation===0?"none":String(safeRotation)+"deg",
            ...(item.kind==="photo"?{width:String(item.width??40)+"%"}:item.kind==="text"?{width:String(item.width??76)+"%",height:String(item.height??20)+"%",color:item.color||undefined,fontWeight:item.weight??800}:{})
          };
          return <div key={item.id}
            className={"placed-sticker placed-object "+(item.kind==="photo"?"placed-photo":item.kind==="text"?"placed-text":"placed-decor")+(selected?" is-selected":"")}
            role="group" tabIndex={0}
            aria-label={item.kind==="text"?"텍스트":"표지 장식"}
            style={itemStyle}
            onPointerDown={e=>pointerDown(e,item)}
            onPointerMove={pointerMove}
            onPointerUp={finishInteraction}
            onPointerCancel={finishInteraction}
            onFocus={()=>setSelectedItemId(item.id)}>
            {item.kind==="text"
              ? <span className="placed-text-content">{item.value}</span>
              : item.kind==="photo"
                ? <img src={photoUrls[item.value]||""} alt="표지 장식 사진" draggable={false} onLoad={event=>{
                  const image=event.currentTarget;
                  if(item.width&&item.aspectRatio)return;
                  const art=image.closest(".cover-art");
                  const rect=art?.getBoundingClientRect();
                  if(!rect?.width||!image.naturalWidth||!image.naturalHeight)return;
                  const aspectRatio=image.naturalWidth/image.naturalHeight;
                  const width=item.width??clamp(item.size*1.6/rect.width*100,5,95);
                  updateItem(item.id,{width,aspectRatio});
                }}/>
                : <span className="placed-sticker-content">{item.value}</span>}
            <button type="button" className="cover-object-handle cover-object-delete" aria-label="요소 삭제"
              onPointerDown={e=>{e.preventDefault();e.stopPropagation();}}
              onClick={e=>{e.stopPropagation();removeItem(item.id);}}>
              <Trash2 size={14}/>
            </button>
            <button type="button" className="cover-object-handle cover-object-rotate" aria-label="요소 회전"
              onPointerDown={e=>startRotate(e,item)}>
              <RotateCw size={14}/>
            </button>
            <button type="button" className="cover-object-handle cover-object-resize" aria-label="요소 크기 조절"
              onPointerDown={e=>startResize(e,item)}>
              <Expand size={14}/>
            </button>
          </div>;
        })}
      </div>
    </div></div>
    <div className="cover-editor">
      <div className="cover-editor-section">
        <div className="cover-editor-section-heading"><span>표지 배경</span></div>
        <div className="cover-background-options">
          <label className="cover-color-control cover-background-option"><span>단색 배경</span><input type="color" aria-label="표지 배경 색상" value={cover.backgroundColor||themes[theme].cover} onChange={e=>setCover(c=>({...c,backgroundColor:e.target.value}))}/></label>
          <div className="cover-pattern-wrap" onBlur={e=>{const next=e.relatedTarget;if(!(next instanceof Node)||!e.currentTarget.contains(next))setPatternMenuOpen(false);}}>
            <div className="cover-pattern-option cover-background-option">
              <button type="button" className="cover-pattern-trigger" aria-label="배경 패턴 선택" aria-expanded={patternMenuOpen} onClick={()=>setPatternMenuOpen(open=>!open)}>
                <span>패턴</span><span className="cover-pattern-value">{patternLabel}</span><ChevronDown size={13}/>
              </button>
              <input type="color" aria-label="패턴 색상" value={patternColor} onChange={e=>setCover(c=>({...c,patternColor:e.target.value}))}/>
            </div>
            {patternMenuOpen&&<div className="cover-pattern-menu" role="group" aria-label="패턴 종류">
              {COVER_PATTERNS.map(pattern=><button key={pattern.value} type="button" className="cover-pattern-choice" aria-pressed={activePattern===pattern.value} onClick={()=>{setCover(c=>({...c,backgroundPattern:pattern.value}));setPatternMenuOpen(false);}}>
                <span className={`cover-pattern-preview cover-pattern-preview-${pattern.value}`} style={{"--pattern-color":patternColor,"--pattern-thickness":(cover.patternThickness??2)+"px","--pattern-preview-thickness":Math.max(1,(cover.patternThickness??2)*0.45)+"px","--pattern-frame-border":(6+(cover.patternThickness??2)*2)+"px","--pattern-frame-bottom":((6+(cover.patternThickness??2)*2)*4.4)+"px","--pattern-preview-frame-border":(3+(cover.patternThickness??2))+"px","--pattern-preview-frame-bottom":(6+(cover.patternThickness??2)*2)+"px"} as CSSProperties} aria-hidden="true"/>
                <span>{pattern.label}</span>
                {activePattern===pattern.value&&<Check size={14}/>}
              </button>)}
            </div>}
          </div>
        </div>
        <div className="cover-pattern-thickness-row">
          <label htmlFor="cover-pattern-thickness">패턴 굵기</label>
          <input id="cover-pattern-thickness" type="range" min={1} max={8} step={1} value={cover.patternThickness??2} disabled={activePattern==="none"} onChange={e=>setCover(c=>({...c,patternThickness:Number(e.target.value)}))}/>
          <span>{cover.patternThickness??2}</span>
        </div>
        <div className="cover-image-actions">
          <button type="button" className="outline-btn upload-btn" onClick={()=>backgroundInput.current?.click()}><ImagePlus size={16}/> 배경 이미지 업로드</button>
          {cover.backgroundImage&&<button type="button" className="cover-remove-background" onClick={()=>setCover(c=>({...c,backgroundImage:"",backgroundPositionX:50,backgroundPositionY:50}))}><Trash2 size={14}/> 배경 이미지 제거</button>}
        </div>
        <input ref={backgroundInput} className="sr-only" type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const f=e.target.files?.[0];if(f)void handleUpload(f,true);e.target.value="";}}/>
      </div>

      <div className="cover-editor-section">
        <div className="cover-editor-section-heading"><span>텍스트</span><button type="button" className="cover-add-text" onClick={addText}><Plus size={14}/> 텍스트 추가</button></div>
        {cover.items.filter(item=>item.kind==="text").map(item=><div className="cover-object-editor" key={item.id}>
          <div className="cover-text-editor-row">
            <input aria-label="텍스트 내용" maxLength={75} value={item.value} onChange={e=>updateItem(item.id,{value:e.target.value})}/>
            <label className="cover-text-color-control" title="텍스트 색상">
              <input type="color" aria-label="텍스트 색상" value={item.color||themes[theme].coverInk} onChange={e=>updateItem(item.id,{color:e.target.value})}/>
            </label>
          </div>
          <div className="cover-text-weight-row">
            <span className="cover-text-weight-label">굵기</span>
            <input type="range" min={400} max={900} step={100} value={item.weight??800} onChange={e=>updateItem(item.id,{weight:Number(e.target.value)})}/>
            <span>{item.weight??800}</span>
          </div>
        </div>)}
      </div>

      <div className="cover-editor-section cover-sticker-section">
        <div className="cover-editor-section-heading"><span>스티커</span></div>
        <button type="button" className="outline-btn upload-btn cover-sticker-upload" onClick={()=>fileInput.current?.click()}><ImagePlus size={17}/> 스티커 이미지 업로드</button>
        <div className="cover-sticker-picker-anchor">
          <div className="cover-emoji-picker" role="region" aria-label="이모지 선택기">
            <div className="cover-emoji-picker-header"><span>이모지 및 기호</span></div>
            <label className="cover-emoji-search"><Search size={17}/><input autoFocus type="search" value={emojiSearch} onChange={e=>setEmojiSearch(e.target.value)} placeholder="이모지 검색"/></label>
            <div className="cover-emoji-tabs" role="tablist" aria-label="이모지 카테고리">
              <button type="button" role="tab" aria-selected={emojiCategory==="recent"} className={emojiCategory==="recent"?"active":""} title="최근 사용" aria-label="최근 사용" onClick={()=>{setEmojiCategory("recent");setEmojiSearch("");}}>🕘</button>
              {EMOJI_CATEGORIES.map(category=><button key={category.id} type="button" role="tab" aria-selected={emojiCategory===category.id} className={emojiCategory===category.id?"active":""} title={category.label} aria-label={category.label} onClick={()=>{setEmojiCategory(category.id);setEmojiSearch("");}}>{category.icon}</button>)}
            </div>
            <div className="cover-emoji-results">
              <div className="cover-emoji-category-title">{normalizedEmojiSearch?"검색 결과":emojiCategory==="recent"?"최근 사용":activeEmojiCategory?.label??"이모지"}</div>
              {visibleEmojiItems.length>0?<div className="cover-emoji-grid">
                {visibleEmojiItems.map((emoji,index)=><button key={`${emoji}-${index}`} type="button" title={EMOJI_SEARCH_TERMS[emoji]??emoji} aria-label={`${emoji} 스티커 추가`} onClick={()=>selectEmoji(emoji)}>{emoji}</button>)}
              </div>:<div className="cover-emoji-empty">{normalizedEmojiSearch?"검색 결과가 없어.":"아직 사용한 이모지가 없습니다."}</div>}
            </div>
          </div>
        </div>
        <input ref={fileInput} className="sr-only" type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={e=>{const f=e.target.files?.[0];if(f)void handleUpload(f);e.target.value="";}}/>
      </div>


    </div>
  </PlannerSpread>;
}
