"use client";

import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent } from "react";

const HOURS = [...Array.from({ length: 18 }, (_, i) => i + 6), 0, 1, 2, 3, 4, 5];
const TIMES = ["00", "10", "20", "30", "40", "50"];

function Timetable({ value, onChange, highlighter, tool }: {
  value: Record<string,string>; onChange:(v:Record<string,string>)=>void;
  highlighter:string; tool:"paint"|"erase";
}) {
  const drawing=useRef(false);
  const eraseCurrent=useRef(false);
  const valueRef=useRef(value);
  useEffect(()=>{valueRef.current=value;},[value]);
  const apply=useCallback((key:string,erase:boolean)=>{
    const next=Object.fromEntries(Object.entries({...valueRef.current,[key]:erase?"":highlighter}).filter(([,c])=>!!c));
    valueRef.current=next;
    onChange(next);
  },[highlighter,onChange]);
  const start=(key:string,e:ReactPointerEvent<HTMLButtonElement>)=>{
    e.preventDefault(); drawing.current=true;
    eraseCurrent.current=tool==="erase"||valueRef.current[key]===highlighter;
    apply(key,eraseCurrent.current);
  };
  const over=(key:string)=>{if(drawing.current)apply(key,eraseCurrent.current);};
  useEffect(()=>{
    const stop=()=>{drawing.current=false;};
    window.addEventListener("pointerup",stop);window.addEventListener("pointercancel",stop);
    return()=>{window.removeEventListener("pointerup",stop);window.removeEventListener("pointercancel",stop);};
  },[]);
  return <div className="time-grid-wrap"><div className="time-table" aria-label="시간표: 누르거나 드래그하여 색칠할 수 있습니다.">
    <div className="time-head">시</div>{TIMES.map(m=><div className="time-head" key={m}>{m}</div>)}
    {HOURS.map((h,row)=><div className="time-row" key={`r-${row}`}>
      <div className="time-hour">{String(h).padStart(2,"0")}</div>
      {TIMES.map((m,col)=>{
        const key=`${row}-${col}`;const color=value[key];
        return <button key={key} type="button" className="time-cell" aria-label={`${String(h).padStart(2,"0")}:${m} ${color?"색칠됨":"비어 있음"}`}
          aria-pressed={Boolean(color)} style={{background:color||undefined}} onPointerDown={e=>start(key,e)} onPointerEnter={()=>over(key)} />;
      })}
    </div>)}
  </div></div>;
}

export default Timetable;
