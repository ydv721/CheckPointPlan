# CHECKPOINT

계획이 바뀌어도 부담 없이 다시 시작하고, 나만의 속도로 기록하는 스터디 플래너 및 다이어리.

**Next.js 15 · React 19 · TypeScript · Supabase Auth/PostgreSQL/Storage · Vercel**

## 주요 기능

### 다이어리 관리
- 플래너·프리 노트·그림일기 생성 및 관리
- 다이어리 이름 변경·삭제
- 폴더 생성·이름 변경·삭제 및 다이어리 이동
- 다이어리별 표지 편집: 배경색·패턴·이미지·텍스트·스티커
- 다이어리 목록의 라이트·다크 모드 전환

### 플래너
- DAY·MONTH 양면 속지 및 날짜 이동
- 날짜별 플래너 데이터 저장·복원
- D-Day, 날씨, 노래, 기분, 메모 등 자유 항목
- 클릭·드래그 방식의 10분 단위 시간표 및 지우개
- To-do List 추가·삭제·완료 체크
- Today's Focus, Key Point, Memo 기록
- 화이트·핑크·블루·블랙·커스텀 HEX 테마
- **Progress/달성률 영역은 제공하지 않음**

### 프리 노트
- Markdown 편집: 굵게·기울임·밑줄·취소선·제목·목록·인용·코드·구분선
- 글자색 및 문단 정렬 설정
- 여러 페이지 추가·삭제 및 전체 페이지 PDF 내보내기
- 필기 모드: 직선·자유형 형광펜, 메모지, 이미지 스티커, 지우개
- 이미지 스티커 이동·크기 조절·회전

### 그림일기
- 날짜별 제목·날씨·일어난 시간·잠잘 시간 기록
- 일기 본문·메모·하루 돌아보기 작성
- 스케치 또는 이미지 업로드 방식의 그림 추가
- 스케치 작업실: 펜·지우개·올가미·채우기·도형·스포이드
- 레이어 추가·삭제·순서·표시·불투명도 관리
- 캔버스 비율·배경 설정, 확대·축소 및 회전
- 실행 취소·다시 실행 및 PNG 다운로드

### 계정 및 데이터
- Supabase 이메일 회원가입·로그인
- 사용자별 데이터 저장 및 RLS 기반 접근 제어
- 비공개 Storage bucket을 통한 표지·그림 이미지 관리
- 이미지 미리보기를 위한 서명 URL 사용

## 기술 스택

- Next.js 15 / React 19
- TypeScript
- Supabase Auth, PostgreSQL, Storage
- lucide-react
- Vercel

## 로컬 실행

Node.js 22.x 사용 필수. `package.json`의 `engines`에서 Node.js 22.x 범위 지정.

### 1. 저장소 복제 및 의존성 설치

```bash
git clone https://github.com/ydv721/CheckPointPlan.git
cd CheckPointPlan
npm ci
```

- `package-lock.json` 기반 재현 가능한 의존성 설치에는 `npm ci` 사용
- 최초 설치 또는 잠금 파일 갱신 시 `npm install` 사용

### 2. 환경변수 파일 생성

macOS/Linux:

```bash
cp .env.example .env.local
```

Windows PowerShell:

```powershell
Copy-Item .env.example .env.local
```

`.env.local`에 Supabase 프로젝트 URL과 publishable key 입력.

```env
NEXT_PUBLIC_SUPABASE_URL=https://uuzktppatmhhoxapwdxk.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
```

Supabase 대시보드의 **Project Settings → API Keys**에서 publishable key 확인.

**보안 주의사항**
- `service_role` 키, secret key, DB 비밀번호를 `NEXT_PUBLIC_*` 환경변수에 저장하지 않음
- 실제 `.env.local` 파일은 Git 커밋 대상에서 제외

### 3. 개발 서버 실행

```bash
npm run dev
```

개발 서버 접속 주소: [http://localhost:3000](http://localhost:3000)

Windows에서는 프로젝트 루트의 `start-windows.ps1` 실행 가능. 해당 스크립트는 `.env.local`이 없을 경우 `.env.example`을 복사하고, 의존성 설치 후 개발 서버 실행.

## Supabase 설정

`supabase/schema.sql`은 다음 리소스의 기본 정의를 포함하는 참고 파일.

- `public.planner_entries`
- `public.planner_settings`
- 비공개 Storage bucket `checkpoint-covers`
- 플래너 데이터 및 표지 이미지의 사용자별 접근 정책

현재 애플리케이션에서 사용하는 추가 리소스:

- 테이블: `notebooks`, `notebook_folders`, `markdown_notes`, `picture_diary_entries`
- Storage bucket: `checkpoint-covers`, `picture-diary-assets`

**`supabase/schema.sql`만으로 현재 애플리케이션의 전체 데이터베이스 구성이 완료되지는 않음.** 신규 Supabase 프로젝트 구성 시 애플리케이션에서 사용하는 전체 테이블·컬럼·제약 조건·RLS 정책 및 Storage bucket·객체 접근 정책의 별도 구성 필요.

기존 CHECKPOINT 프로젝트 사용 시 데이터베이스에 참고 스키마를 중복 적용하지 않음. Supabase Authentication의 URL Configuration에는 로컬 주소와 배포 주소 등록 필요. 이메일 확인 기능 활성화 시 가입 후 인증 메일 확인 필요.

## Vercel 배포

1. Vercel에서 GitHub 저장소 `ydv721/CheckPointPlan` Import
2. Framework Preset: **Next.js**
3. Root Directory: 저장소 최상위 `./`
4. Environment Variables에 다음 항목 등록
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
5. Production 배포 실행
6. 배포 URL을 Supabase Authentication → URL Configuration의 Site URL 및 Redirect URLs에 등록
7. 회원가입·이메일 인증·로그인·날짜별 저장 및 복원·다이어리 관리·이미지 업로드 검증

GitHub `main` 브랜치에 변경 사항을 반영하면 연결된 Vercel 프로젝트에서 Production 배포 진행.

## 검사 명령

GitHub Actions의 `CHECKPOINT quality` workflow에서 Node.js 22.x 환경 기준으로 다음 항목 자동 검사.

- TypeScript 타입 검사
- ESLint 정적 분석
- Next.js 프로덕션 빌드

로컬 검사 명령:

```bash
npm run typecheck
npm run lint
npm run build
```

## 프로젝트 구조

```text
app/
  globals.css                 전역 스타일 및 반응형 레이아웃
  layout.tsx                  앱 메타데이터 및 루트 레이아웃
  page.tsx                    플래너 진입 페이지

components/
  AppSidebar.tsx              사이드바 및 폴더 탐색
  AuthScreen.tsx               회원가입 및 로그인 화면
  CoverPage.tsx                표지 편집
  MarkdownDiary.tsx            프리 노트 및 필기 기능
  NotebookLibrary.tsx          다이어리 목록 및 폴더 관리
  NotebookTypeSelection.tsx    다이어리 종류 선택
  PictureDiary.tsx             그림일기
  Planner.tsx                  인증·데이터 연동 및 화면 관리
  PlannerSpread.tsx            공통 양면 속지 프레임
  SiteHeader.tsx               공통 헤더
  SketchWorkspace.tsx          그림 스케치 작업실
  Timetable.tsx                시간표

lib/
  cover.ts                     표지 편집 공통 로직
  date.ts                      날짜·요일 변환 유틸리티
  emoji.ts                     이모지 데이터
  markdown.ts                  Markdown 변환 및 코드 하이라이팅
  supabase.ts                  Supabase 클라이언트
  types.ts                     데이터 및 테마 타입
  utils.ts                     공통 ID·숫자 유틸리티

supabase/
  schema.sql                   Supabase 참고 스키마

.github/
  workflows/
    quality.yml                TypeScript·ESLint·프로덕션 빌드 검사

.env.example                   환경변수 템플릿
start-windows.ps1              Windows 개발 환경 실행 스크립트
```

## 보안 및 검증 범위

- 비밀번호는 Supabase Auth에서 관리하며 애플리케이션 데이터 테이블에 별도 저장하지 않음
- 사용자별 데이터 접근은 RLS 정책으로 제한
- 표지·프리 노트 이미지와 그림일기는 용도별 Storage bucket 사용
- 이미지 접근 시 서명 URL을 통한 미리보기 처리
- 프리 노트 삽입 이미지: PNG·JPG·WEBP, 5MB 이하
- 그림일기 이미지 업로드: 10MB 이하
- 배포 환경에서 인증, 데이터 저장·복원, 사용자 간 데이터 격리 및 이미지 업로드 검증 필요
