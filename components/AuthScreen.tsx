"use client";

import { useState } from "react";
import type { User } from "@supabase/supabase-js";
import { Sparkles } from "lucide-react";
import SiteHeader from "@/components/SiteHeader";
import { supabase } from "@/lib/supabase";

function AuthBookCover() {
  return (
    <img
      src="/checkpoint-study-planner-cover.avif"
      alt="CHECKPOINT STUDY PLANNER 표지"
      draggable={false}
      style={{
        display: "block",
        width: "100%",
        height: "100%",
        objectFit: "contain",
        objectPosition: "center",
      }}
    />
  );
}

export default function AuthScreen({ onUser }: { onUser: (u: User) => void }) {
  const [mode,setMode]=useState<"login"|"signup">("login");
  const [email,setEmail]=useState("");
  const [password,setPassword]=useState("");
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const client=supabase();
  const selectAuthMode=(nextMode:"login"|"signup")=>{
    setMode(nextMode);
    setMessage("");
  };
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if(!client) return;
    setBusy(true); setMessage("");
    try {
      if(mode==="signup") {
        const {data,error}=await client.auth.signUp({email:email.trim(),password,options:{emailRedirectTo:"https://checkpoint-plan.vercel.app/email-confirmed"}});
        if(error) throw error;
        if(data.session?.user) onUser(data.session.user);
        else setMessage("인증 메일을 보냈습니다. 받은편지함에서 이메일 인증을 완료한 후 로그인해 주세요.");
      } else {
        const {data,error}=await client.auth.signInWithPassword({email:email.trim(),password});
        if(error) throw error;
        if(data.user) onUser(data.user);
      }
    } catch(err) {
      const errorMessage=err instanceof Error ? err.message : "";
      const errorCode=typeof err==="object"&&err!==null&&"code" in err ? String(err.code) : "";
      if(errorCode==="over_email_send_rate_limit"||/email rate limit exceeded/i.test(errorMessage)) {
        setMessage("인증 메일 발송이 일시적으로 제한되었습니다. 현재 이메일 발송 한도에 도달했습니다. 잠시 후 다시 시도해 주세요.");
      } else if(errorCode==="invalid_credentials"||/invalid login credentials/i.test(errorMessage)) {
        setMessage("이메일 또는 비밀번호가 올바르지 않습니다. 입력한 정보를 다시 확인해 주세요.");
      } else {
        setMessage(errorMessage ? "로그인 중 문제가 발생했습니다: " + errorMessage : "로그인 중 문제가 발생했습니다.");
      }
    } finally {setBusy(false);}
  }
  return <div className="auth-page">
    <SiteHeader />
    <div className="auth-wrap">
    <div className="auth-left">
      <div className="auth-book">
        <AuthBookCover/>
      </div>
    </div>
    <div className="auth-right">
      <div className="auth-card">
      <div className="eyebrow">WELCOME TO YOUR SPACE</div>
      <h2>{mode==="login"?"다시 시작하는 오늘":"나만의 플래너 시작하기"}</h2>
      <p className="sub">하루를 가볍게 기록해 보세요.</p>
      {!client ? <div className="alert error">Supabase 연결 정보가 없습니다. <code>.env.local</code> 파일에 환경변수를 설정해 주세요.</div> : null}
      <form onSubmit={submit} className="auth-form">
        <label>이메일<input type="email" autoComplete="email" placeholder="name@example.com" value={email} onChange={e=>setEmail(e.target.value)} required/></label>
        <label>비밀번호<input type="password" placeholder="6자 이상 입력해 주세요." autoComplete={mode==="login"?"current-password":"new-password"} minLength={6} value={password} onChange={e=>setPassword(e.target.value)} required/></label>
        {message&&<div className="alert" role="status">{message}</div>}
        <button disabled={busy||!client} className="primary-btn auth-submit" type="submit">{busy?"처리 중입니다...":mode==="login"?"로그인":"회원가입"}</button>
      </form>
      <div className="auth-switch">{mode==="login"?"아직 계정이 없으신가요?":"이미 계정이 있으신가요?"}
        <button type="button" onClick={()=>selectAuthMode(mode==="login"?"signup":"login")}>{mode==="login"?"회원가입":"로그인"}</button>
      </div>
      <div className="auth-footnote"><Sparkles size={14}/> 매일 완벽하지 않아도 괜찮아요. 멈췄던 곳에서 언제든 다시 시작할 수 있어요.</div>
    </div></div>
    </div>
  </div>;
}
