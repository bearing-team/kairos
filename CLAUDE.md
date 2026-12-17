# Kairos (카이로스) — Claude Code 작업 가이드

베어링(주) 팀이 **내부에서 쓰는** 정부지원사업 자동화 웹 툴.
공고를 모으고(소싱) → 우리 회사 정보 기준으로 맞는 공고를 점수 매겨 추천하고 → 공고 첨부 양식을 받아 초안을 쓰고 → 사람이 리뷰해서 제출까지 가는 흐름을 한 곳에서 관리한다.

## 먼저 읽을 문서 (순서대로)
1. `docs/PRD.md` — 무엇을, 왜. 범위(MVP / 이후), 사용자 시나리오, 기능 요구사항
2. `docs/ARCHITECTURE.md` — 스택, 데이터 모델, 소싱 API, 매칭·초안 파이프라인, 디렉토리 구조, 마일스톤
3. `docs/DESIGN.md` — 디자인 원칙, 토큰, 컴포넌트 명세, 화면별 레이아웃
4. `design/tokens.css` — 디자인 토큰 (CSS 변수). Tailwind 설정에 그대로 옮긴다
5. `design/source/violet/*.dc.html` — **지금 기준인 보라 한 색 테마 시안**(홈·초안 리뷰·사이드바, 2026-12-10, `docs/briefs/redesign-violet.md`)
6. `design/reference/main-b.html`·`board-c.html` — 이전 홈(B안)·보드(C안). 배치·문구 참고용이고 색·그라데이션은 기준이 아니다

`design/source/*.dc.html`은 Claude Design 캔버스의 원본 소스다. 참고만 하고 앱 코드로 직접 가져오지 않는다.

## 작업 원칙
- **내부 툴이 1순위 목적이다.** 외부 판매용 기능(결제, 멀티테넌시, 마케팅 페이지)은 만들지 않는다. 예외는 로그인 전 `/`의 소개 페이지 하나(DESIGN.md 5.9).
- **한 번에 하나의 마일스톤만.** `docs/ARCHITECTURE.md`의 M0 → M1 → … 순서를 지킨다. 마일스톤마다 동작하는 상태로 커밋한다.
- **외부 API는 실제 명세를 먼저 확인한다.** 문서에 "확인 필요"로 표시된 필드명, 파라미터를 추측으로 하드코딩하지 않는다. 응답 샘플을 `fixtures/`에 저장하고 그걸로 파서를 테스트한다.
- **LLM 출력은 항상 구조화(JSON 스키마)하고 검증한다.** 점수·근거·초안 섹션 모두.
- **지어낸 사실을 초안에 넣지 않는다.** 회사 프로필에 없는 숫자, 실적, 고객사는 `【확인 필요: …】` 표시로 남긴다. 이건 디자인보다 중요한 규칙이다.
- 비밀값(API 키)은 `.env` 또는 화면의 "연결 키"(DB에 `AUTH_SECRET`으로 암호화)에만. 커밋 금지. `.env.example`을 유지한다. 키 값을 화면·로그에 그대로 내보내지 않는다(끝 4자리만).

## 디자인 원칙 요약 (자세한 건 DESIGN.md)
- 밝고 차분한 "친근한 프리미엄". 라벤더 회색 바탕 + **회색 패널 안 흰 카드** + **포인트 보라 #6B45F0 하나**(랜딩과 같은 색)
- 보라는 데이터 표시(적합도 링·진행 막대·타임라인·활성 메뉴·배지)에만. **주요 버튼은 잉크(#1C1A3A)**
- **앱 안에는 그라데이션·글래스를 쓰지 않는다**(랜딩·로그인 배경만). 그라데이션 글자, 글로우, 장식용 블롭 금지
- 둥근 모서리(패널 16·카드 12), 알약형 버튼, Pretendard, 헤드라인 28/600. 묶음은 `components/ui/Panel.tsx`
- 기술 티 내는 장식(모노스페이스, 터미널, 모눈) 금지. 이모지 아이콘 금지 → lucide 아이콘
- 시그니처: 접수 기간 타임라인 바 + 오늘 위치 점, 7일 이내면 주황

## 명령어 (M0 확정)
```
pnpm install          # 의존성 + prisma generate (postinstall)
pnpm db:up            # 로컬 Postgres (docker, 호스트 포트 5433)
pnpm db:migrate       # 마이그레이션 + 클라이언트 생성
pnpm db:seed          # 회사 1개(베어링(주)) 생성
pnpm db:deploy        # 배포용: migrate deploy + 시드(회사 없을 때만). Amplify 빌드의 preBuild
pnpm dev              # 개발 서버 http://localhost:3000
pnpm test             # vitest
pnpm lint / pnpm typecheck / pnpm build
pnpm sync [소스]      # 공고·행사 소싱 1회 (bizinfo | kstartup | boards | events, 생략하면 전부). 키 없는 소스는 건너뜀
pnpm sync:probe       # 실제 API 응답을 fixtures/<소스>/live-YYYYMMDD.json으로 저장 (DB에 안 씀). 기업마당 행사는 fixtures/events/bizinfo-live-*.json
pnpm worker           # pg-boss 워커(KST): 매일 08:00 기업마당, 08:05 K-Startup, 08:10 연결한 게시판, 08:20 행사 소스(+행사 추천), 평일 매시 30분 점수 대기분(+행사 추천 남은 것), 월 09:00 다이제스트, 매일 09:05 마감 알림·요청 기한 알림, 09:06 지원 일정 알림, 09:07 행사 알림
pnpm score [개수|all] # 하드필터 다시 + 점수 대기 공고 LLM 점수 (기본 SCORE_MAX_PER_RUN=30)
pnpm score events     # 검토 전 행사 추천 지금 만들기 (하루 상한 EVENT_SCORE_MAX_PER_DAY=20)
pnpm boards:refill    # 접수 기간이 빈 게시판 공고를 다시 읽어(공고문 첨부 포함) 빈 칸만 채움
pnpm notify <digest|deadline|tracking|due|events> [--dry-run]  # Slack 다이제스트·마감·지원 일정·요청 기한·행사 알림 지금 보내기 (--dry-run은 출력만)
pnpm draft <공고 id|application id>  # 첨부 받기 → 양식 읽기 → 섹션별 초안 (새 버전, 상태는 안 바꿈)
pnpm forms:measure    # fixtures/forms/ 양식 샘플 파싱 측정 (샘플은 커밋 안 함)
pnpm ext:build        # 크롬 확장 → extension/dist (chrome://extensions에서 "압축해제된 확장 프로그램 로드")
pnpm ext:zip          # + public/downloads/kairos-extension.zip (pnpm build가 같이 만든다)
```

처음 세팅: `cp .env.example .env` → `AUTH_SECRET`(openssl rand -base64 32) 채우기 → 위 순서대로.
로그인은 이메일·비밀번호(`/login`, 가입은 `?mode=signup`). 가입할 때 **소속 회사**를 넣고, 등록된 `Company.name`과 맞아야 한다((주)·주식회사·띄어쓰기 무시, `normalizeCompanyName`). 회사를 새로 만들지는 않는다. 처음엔 `pnpm db:seed`로 회사를 만든 뒤 가입한다. 배포 주소는 Amplify Access control로 한 겹 더 막아도 된다.

## 구현 메모 (M0에서 정한 것)
- Next.js 16: `middleware`는 `src/proxy.ts`(`/`만: 로그인했으면 `/home`, 아니면 소개 페이지. 화면 접근 확인은 `requireUser()`). 홈 주소는 `src/lib/routes.ts`의 `HOME_PATH`만 쓴다. `cacheComponents` 켜져 있음 → DB를 읽는 컴포넌트는 `<Suspense>` 안에 두고 `connection()`/`requireUser()`로 요청 시점에 읽는다. 버전별 API는 `node_modules/next/dist/docs/`를 먼저 본다 (AGENTS.md)
- 데이터 접근 전 `src/server/session.ts`의 `requireUser()`: 요청 시점으로 만들고(`connection()`), 세션 쿠키(`kairos_session`, DB `Session.id`=토큰 sha256)로 사용자를 찾고(없으면 `/login`), 연결 키를 읽는다. `CurrentUser.companyId`로 같은 회사 데이터만. 비밀번호는 `src/server/auth/password.ts`(scrypt). 예전 공용 팀 계정(`team@kairos.local`)은 기록으로만 남고 로그인할 수 없다(같은 이메일로 가입하면 이어받음)
- Tailwind v4: 토큰 매핑은 `src/app/globals.css`의 `@theme inline`. 값 자체는 `design/tokens.css`만 고친다. 기본 스타일은 `@layer base` 안에(밖에 두면 유틸리티를 덮어씀)
- Prisma 7: 설정은 `prisma.config.ts`, 클라이언트는 `src/generated/prisma`(커밋 안 함), `@prisma/adapter-pg` 사용
- DB 왕복을 줄인다(운영 DB는 서울 RDS. 예전 싱가포르 Neon 때 쿼리 한 번에 약 74ms였다): 서로 기다릴 필요 없는 조회는 `Promise.all`로 보내고, 관계는 `relationJoins`(미리보기 기능)로 한 번에 읽는다. 연결은 `db.ts`에서 4분 유지, 회사는 `getCompany()`/`findCompany()`(요청마다 한 번)로 읽는다
- 사이드바 메뉴는 `nav-items.ts`(묶음 `group`: 메뉴·관리). 활성은 가장 긴 주소 하나만(`isActive`)
- 상태 표기·색은 `src/lib/status.ts`, KST 날짜 계산은 `src/lib/kst.ts`, D-day·타임라인은 `src/lib/dday.ts`만 쓴다
- 이 Mac은 Node 20 → vitest는 3.x, pg-boss는 10.x로 고정 (최신은 Node 22 필요)
- 폼은 `<form action={action} onSubmit={submitWith(action)}>` (`src/components/form/useFormAction.ts`). React 19가 액션 후 폼을 비워 검증 오류 때 입력이 사라지는 걸 막는다
- `usePathname()` 쓰는 클라이언트 컴포넌트는 Suspense 안에 둔다 (cacheComponents 빌드 오류)
- 스키마를 바꾸면 dev 서버를 재시작한다 (전역에 남은 이전 Prisma 클라이언트)

## 연결 키
- `ANTHROPIC_API_KEY`, `SLACK_WEBHOOK_URL`, `BIZINFO_API_KEY`, `DATA_GO_KR_SERVICE_KEY`는 `src/server/secrets.ts`의 `secret(name)`으로만 읽는다 (`process.env` 직접 읽기 금지). `.env`가 먼저, 없으면 화면에서 넣은 값(`AppSecret`, AES-256-GCM)
- 화면: 회사 프로필 → "연결 키" 탭, 공고 소스 화면의 기본 소스 줄·Anthropic 안내. 저장 전에 실제로 한 번 확인(`src/server/secretCheck.ts`). Slack은 메시지가 가므로 주소 형식만
- 캐시는 `ensureSecrets()`(1분). 웹은 `requireUser()`가, 워커는 작업마다, tsx 스크립트는 `main()` 첫 줄에서 부른다. 새 스크립트도 그렇게
- `AUTH_SECRET`을 바꾸면 저장된 키를 못 읽는다 → 화면에 "다시 넣어 주세요"

## 소싱 (M1)
- 확인된 API 명세: `docs/sources/bizinfo.md`, `docs/sources/kstartup.md`. "아직 확인 못 한 것"은 실제 응답(`pnpm sync:probe`)으로 확인 후 파서를 좁힌다
- 흐름: `src/server/sources/{bizinfo,kstartup}.ts`(fetch+파싱) → `upsert.ts`(source+externalId upsert, contentHash 변경 감지, dedupeKey로 소스 간 중복을 `duplicateOfId`로 묶음) → `SyncRun` 기록
- URL 수동 추가: `fetchPage.ts`(내부망 차단, 메뉴·스크립트 뺀 본문 전체) → `manual.ts`(LLM 구조화, 프롬프트 `src/server/prompts/url-extract.v2.ts`). 본문에 접수 기간이 없으면 `noticeAttachment.ts`가 공고문 첨부(이름에 "공고", 양식 아님)를 받아 `<attachment>`로 같이 넣는다(bipa.kr처럼 본문 없이 첨부만 있는 게시판) → 사람이 확인 후 저장. `ANTHROPIC_API_KEY`가 없으면 직접 입력
- 게시판 소스: 헤더 "공고 관리하기" → `/announcements/sources`(연결된 소스·가져온 뉴스레터 목록, "새 소스 연결하기"·"지금 모두 가져오기") → `/announcements/sources/new`에서 종류(게시판·뉴스레터, `ConnectSource`의 `KINDS`)를 골라 연결. `boards.ts`의 `checkBoard()`가 목록 → 새 링크만 LLM(`board-list.v1`, 번호로만 고름) → 글마다 `extractFromUrl` → `source=board`로 저장. 공고 한 건 주소를 넣으면 `openBoardPage()`(`boardUrl.ts`)가 목록 주소로 바꾸고 이름은 기관 이름(og:site_name)으로. 판단 끝난 링크는 `BoardSource.knownLinks`. 자세한 건 ARCHITECTURE 4.3.1
- 게시판 테스트용 목록 원본은 `fixtures/boards/`. 글을 스크립트로 여는 게시판은 연결 때 거절한다(`scriptRows`/`linkRows`). 목록을 JSON API로 그리는 게시판(bsia)은 `jsonBoards.ts`의 사이트별 어댑터로 읽는다(필드는 `fixtures/boards/*-api-*.json` 실제 응답 기준)
- `manual.ts`·`boards.ts`·`boardList.ts`는 워커에서도 쓰므로 `server-only`를 붙이지 않는다
- 뉴스레터: "새 소스 연결하기" → 뉴스레터(`/announcements/sources/new?type=newsletter`)(지금은 피트페이퍼 링크) → `featpaper.ts`(PDF+링크 상자) → `newsletterPdf.ts`(표 줄 묶기) → `newsletter.ts`(모든 줄을 `source=newsletter` 공고로, 기업마당·K-Startup 링크는 그 ID로 중복 처리). 뉴스·투자는 점수 안 매김. 자세한 건 ARCHITECTURE 4.3.2

## 매칭 (M2)
- 흐름: 소싱 → `src/server/matching/run.ts`의 `refreshMatches()`(하드필터 `hardFilter.ts`, LLM 없음) → `scorePending()`(LLM, 프롬프트 `src/server/prompts/score.v2.ts`). 프롬프트를 고치면 새 버전 파일을 만들고 `promptVersion`이 바뀌게 한다
- 1차 분류는 상세 화면에서: 분류 전(new·triage) 공고 상세 아래 `TriageBar`(관심 → `interested` / 관심 없음 → `excluded` + 사유 칩 / 건너뛰기) → 다음 분류 전 공고로. 순서는 `unsortedQueue()`(목록 "분류 전" 탭 기본 정렬과 같음), 목록의 "분류 시작"이 첫 공고. 되돌리기 토스트는 `(app)/layout`의 `TriageProvider`(`components/announcements/Triage.tsx`, 액션 `quickTriage`). 목록 줄에는 분류 버튼을 두지 않는다(제목만 보고 고르지 않게). 사이드바 "관심 공고" = `/announcements?status=interested`
- 하드필터는 확실할 때만 제외한다. 애매하면 통과 + `filterNotes`(→ LLM 입력, 상세의 "확인 필요")
- 상태 전이는 `src/lib/transitions.ts`로 서버에서만 검증, 변경은 `setStatus()`로 해서 `ApplicationEvent`가 남게 한다. 사람이 정한 상태는 하드필터가 덮어쓰지 않는다(`autoExcluded`만 자동 복귀)
- 회사 프로필·제외 규칙 저장 → `refreshMatches()` 바로. 소싱·URL 추가 → 규칙 검사 바로, 점수는 `runInBackground()`로 응답 뒤에
- `src/server/{llm,company,matches,matching/*,notify/*}.ts`는 tsx 스크립트·워커에서도 쓰므로 `server-only`를 붙이지 않는다

## 알림 (M3)
- `src/server/notify/`: `slack.ts`(웹훅 발송, 주소는 hooks.slack.com만 · 개발 중엔 localhost 허용), `messages.ts`(문구, 순수 함수·테스트), `run.ts`(대상 조회·발송·기록)
- 다이제스트 대상은 홈 헤드라인과 같은 `focusWhere()`. 일정 발송은 `Notification.dedupeKey = digest:<그 주 월요일>`로 주 1회, 수동은 매번
- 마감 알림은 초안 작성 중·리뷰 중만, 구간(7/3/1)마다 한 번(`DeadlineAlert`). 하루를 놓치면 다음 구간에서 보낸다. 발송 실패는 기록만 하고 다음 실행에서 다시
- 지원 일정 알림(M7-3) `sendTrackingAlerts()`: 남은 일정은 `scheduleItems()`, 구간은 `trackingBucket()`에서만 정한다. `TrackingAlert`(일정 + 날짜 + 구간)마다 한 번이라 날짜가 바뀌면 다시 보낸다. `recordOnly` 지원도 알린다
- 행사 알림(M6-2) `sendEventAlerts()`: 무엇을 알릴지는 `src/server/notify/eventAlerts.ts`의 `eventAlertsDue()`에서만 정한다(신청 마감 D-3·D-1은 검토 전·갈 예정, 전날·끝난 뒤는 갈 예정·신청 완료). `EventAlert`(행사 + 항목 + 날짜 + 구간)마다 한 번이라 마감일이 바뀌면 다시 보낸다. 다이제스트 끝의 "검토 전 행사"(다음 주 일요일까지 신청 마감, 최대 5개)도 같은 파일
- 요청 기한 알림 `sendDueReminders()`: 하루 전·당일·하루 지남은 `dueReminder()`(`src/lib/requests.ts`)에서만 정한다. 받는 사람마다 묶고 `request-due:<받는 사람>:<날짜>`로 **수동 발송까지** 하루 한 번. 사람·날짜별 DB 잠금을 잡고 다시 읽은 뒤 보낸다
- 앱: 회사 프로필 → "Slack 알림" 탭에서 미리보기·지금 보내기·보낸 기록
- 로컬 확인은 가짜 웹훅(`SLACK_WEBHOOK_URL=http://127.0.0.1:<port>/…`)으로. 실제 팀 채널로 테스트 발송은 사람이 한다

## 초안 (M4)
- 흐름: drafting 전환·"초안 만들기" → `createDraft()` → `runInBackground({ kind: "draft-run" })`: `drafting/attachments.ts`(상세 페이지 다시 열어 새 링크 → 내려받기 → `storage/` → `server/docs` 파싱) → `form-sections.v1`(섹션·평가 기준·제출 서류) → `draft-section.v1`(섹션마다). 자세한 건 ARCHITECTURE 6절
- 파서는 Node만 (`src/server/docs/`, doc-worker 없음 — `docs/forms-parsing.md`). unpdf는 0.12.1 고정 (2.x는 Node 22 필요)
- 양식 채우기(`templateSource=fill`): 짧은 HWP 서식(참여의향서·신청서)에서 `src/server/docs/hwpForm.ts`의 `readHwpForm()`이 표의 "제목 칸 → 값 칸"(빈 칸, `(휴대전화)` 머리말 칸, `(예시)` 칸, `□` 보기 칸)을 칸으로 찾으면 섹션 대신 칸(`DraftSection.field`)을 만들고 `form-fill.v1`로 한 번에 채운다. 모르는 칸은 빈 값 + 확인 필요(HWP에 【확인 필요】 글자를 넣지 않음). 화면은 `FormFillSheet`, 받기는 `/api/drafts/[id]/export?format=hwp` → `fillHwp()`(원본 레코드를 그대로 두고 값 칸 문단만 고침, 고른 보기는 □→■). 인적사항은 회사 프로필 "신청서 인적사항"(주소·대표자·담당자·연락처). HWPX 양식은 아직 서술형으로
- `【확인 필요: …】` 찾기·하이라이트·글자 수는 `src/lib/needsCheck.ts`만 쓴다. 색은 토큰 `check-bg`/`check-fg`
- 초안 화면 `/applications/[id]/draft`: 작업 중이면 `DraftPoller`가 3초마다 `router.refresh()`
- `src/server/drafting/*`, `src/server/docs/*`는 tsx 스크립트에서도 쓰므로 `server-only`를 붙이지 않는다 (`src/server/drafts.ts`는 화면 전용)
- LLM 없이 화면 확인: 가짜 Anthropic 서버를 띄우고 `.env`에 `ANTHROPIC_BASE_URL=http://127.0.0.1:<port>` + 아무 키. 끝나면 되돌린다

## 신청 사이트 자동 채우기 (크롬 확장)
- 명세 `docs/briefs/autofill-extension.md`, 구조는 ARCHITECTURE 6.6. **확장은 저장·제출·다음 버튼을 누르지 않고, 비밀번호·파일 칸은 읽지도 채우지도 않는다.** 사이트 계정은 Kairos·확장 어디에도 두지 않는다
- 확장 코드 `extension/src/`(background·content·shared), 칸 읽기·값 정하기·넣기는 확장과 서버가 같이 쓰는 `src/lib/autofill/`(서버 코드를 import하지 않는다, linkedom으로 테스트, 양식 원본 `fixtures/webforms/`). 타입 검사는 `tsc -p extension`(typecheck에 들어 있음)
- 연결은 `ExtensionToken`(DB에는 sha256, 화면에는 끝 4자리), API는 `/api/ext/*`를 `withExtension()`으로 감싼다(출처·토큰·`companyId`). 칸 연결 `WebFormMap`은 회사·사이트·칸 이름마다 대상만 저장하고 값은 저장하지 않는다
- 사이트 칸으로 만든 초안은 `templateSource=web`, 칸 모양은 `DraftSection.field`의 `WebFieldMeta`(`src/lib/autofill/webDraft.ts`). 만들기는 `src/server/drafting/webForm.ts`, 화면은 `WebFormSheet`
- 로컬 확인: 브랜드 Chrome은 `--load-extension`을 받지 않는다 → `--remote-debugging-pipe --enable-unsafe-extension-debugging`로 띄우고 CDP `Extensions.loadUnpacked`. 아이콘 클릭 대신 서비스 워커에서 `chrome.scripting.executeScript`(테스트 사이트 주소를 dist 사본의 host_permissions에 더해서). 패널은 콘텐츠 스크립트 세계의 `window.__kairosPanel.shadow`로 읽는다

## 보드·리뷰·내보내기 (M5)
- 상태 변경은 전부 `src/server/applications.ts`의 `transition()`으로 (초안 자동 생성 같은 부수 효과가 여기 한 곳에). 단, 초안 작성 중 → 리뷰 중은 `src/server/reviews.ts`의 `requestReview()`로만 된다
- 보드 `/board`: `src/server/board.ts` + `components/board/BoardView.tsx`(드래그 + "옮기기" 메뉴, 서버 거절 시 원위치). 자동화 도구의 마우스 드래그로는 HTML5 DnD가 안 되니 확인은 JS로 `DragEvent`+`DataTransfer`를 보낸다
- 코멘트 `ReviewComment`(섹션·칸 단위), `Application.reviewers`는 마지막 차수의 리뷰어(따로 바꾸지 않음), AI 원본 `DraftSection.aiContent` → "AI 초안과 비교"(`src/lib/diff.ts`)
- 내보내기 `src/server/export/`: DOCX(`docx`)·MD는 `/api/drafts/[id]/export?format=`, PDF는 `/print/drafts/[id]`에서 브라우저 인쇄
- `<details>` 팝오버는 `src/components/ui/useDismiss.ts`로 바깥 클릭·Esc 닫기
- "로/으로"는 `withRo()` (`src/lib/format.ts`)
- Tailwind 브레이크포인트는 **rem으로만** (`--breakpoint-xl: 75rem`, 임의 값도 `min-[87.5rem]:`). px로 쓰면 sm/md(rem)보다 앞에 정렬돼 덮어써진다

## 리뷰 (M5 보완, 3단계까지)
- 기획은 `docs/REVIEW-PROCESS.md`, 구조는 ARCHITECTURE 6.3·6.5. 상태는 제출 전까지 `review` 하나고, 누구 차례인지는 마지막 차수(`ReviewRound`)로 `src/lib/review.ts`에서만 계산한다(DB에서 읽는 건 `src/server/reviewState.ts`)
- 요청·리뷰어·결과·거절·담당자는 `src/server/reviews.ts`에서만 바꾼다. 리뷰어별 요청은 `WorkRequest(roundId)`, 기록은 `WorkRequestEvent`
- **잠금 순서는 지원 → 초안.** 본문을 바꾸는 코드를 새로 쓰면 `reviewState.ts`의 `lockDraft()`로 초안 행을 잠근 트랜잭션에서 저장한다(보지 않은 내용이 승인되지 않게). 결과는 화면에서 본 내용의 해시가 지금과 같아야 저장된다
- 답하지 않은 리뷰는 `setStatus()`(리뷰 중을 벗어날 때)와 `createDraft()`가 취소한다
- "제출할 수 있어요"가 아닐 때 제출하려면 사유가 필수다. 제출할 때의 사실은 `submitFacts()`가 기록에 남긴다
- 초안·섹션·코멘트·제출 서류를 읽거나 바꾸는 코드에는 `companyId` 확인을 넣는다. 양식은 이 화면에서 고친 칸만 저장한다
- 바뀐 곳은 저장하지 않고 `reviewedContent`와 비교한다. 내 기준은 `lastReview()` + `changedSinceReview()`(지금 초안에서 내가 마지막으로 보낸 결과, 없으면 전체 보기). 화면(`Changes.tsx`)은 칸을 없애거나 주소를 바꾸지 않고 `hidden`으로만 거른다(저장하지 않은 입력이 남게). 섹션·칸을 새로 그리면 `useChange()`와 `id="sec-N"`을 같은 요소에 둔다
- 답글(`ReviewComment.parentId`)은 한 단계만, 해결은 첫 코멘트에만. **코멘트를 세거나 읽는 코드를 새로 쓰면 `parentId: null`을 넣는다.** 답글 달기·지우기는 `lockComment()`로 잠근 트랜잭션에서
- 화면은 `components/review/`. 초안 내용을 고치는 입력을 새로 만들면 `useMarkUnsaved()`로 알린다(저장 전에는 리뷰 요청을 막음)
- 수정 제안(`ReviewComment.suggestion`, GitHub suggested changes): 첫 코멘트에 바꿀 글 전체와 그때 본 본문(`suggestionBase`)을 둔다. 고르는 칸·이전 버전에는 없다. 적용은 `src/server/suggestions.ts`의 `applySuggestionFor()`만(초안 → 코멘트 순서로 잠그고, 화면에서 본 본문이 지금과 같을 때만 바꾸고 해결까지). 적용한 제안은 지우지 않는다. 저장하지 않은 입력이 있으면 화면이 적용을 막는다
- 초안 화면 위 단계 표시(초안 작성 → 차수별 리뷰 → 제출 준비 → 제출)는 `src/lib/reviewSteps.ts`에서만 계산한다(저장하지 않음, 차수는 `allRounds()`). 지난 차수 기록은 `ReviewHistory`
- 리뷰 넘기기(전자결재 대결) `delegateReview()`: 내 요청은 취소(`handoffCancelNote()` 문구), 같은 차수에 넘겨받은 사람 요청을 열고 Slack은 `review-handoff`(넘겨받은 사람에게만). 리뷰어 더하기와 같은 `openReviewFor()`를 쓴다
- 진행 기록(초안 화면 오른쪽 아래): 새로 저장하지 않고 상태 변경·초안·차수·요청 기록·적용한 제안을 `src/server/activity.ts`가 모은다. 문구는 `src/lib/activity.ts`만

## 구성원·요청
- 구성원 = 같은 `companyId`의 가입한 사용자(`passwordHash` 있음). 회사 프로필 → "구성원" 탭(목록, 내 이름·Slack 멤버 ID, 로그아웃)
- 도움 요청 `WorkRequest`(작성·보강·기타, 지원 단위 + 섹션 선택, 기한은 KST 그날 끝): `src/server/requests.ts`에서만 만들고 바꾼다(받는 사람·지원·섹션이 내 회사 것인지 확인). 차수가 있는 리뷰는 여기서 바꾸지 않는다(`reviews.ts`). 차수가 없는 예전 리뷰 요청만 예전처럼 끝낼 수 있다. 누가 무엇을 할 수 있는지는 `src/lib/requests.ts`의 `requestActionError()`에서만 정한다
- 완료·거절·취소·다시 열기는 `updateRequest()`가 요청 행을 잠그고 상태와 `WorkRequestEvent`를 같이 저장한다. 다시 열면 `reply`는 지워지지만 이전 답은 기록에 남는다(기록이 없던 예전 답은 그때 옮긴다). 비어 있는 칸의 작성 요청을 완료하면 `confirm`으로 한 번 묻는다
- 요청 창: 초안 화면 전체를 감싼 `HelpRequestProvider`(`components/requests/HelpRequest.tsx`)가 그린다. 양식 전체가 `<form>` 하나라서 칸의 버튼(`SectionHelpButton`)은 여는 것만 한다. 섹션·칸은 최신 초안 것만 고를 수 있다
- 사이드바 "요청" `/requests`: 내 차례(리뷰할 초안·부탁받은 일·내가 담당한 초안) / 기다리는 일(리뷰는 차수로 묶음) / 끝난 일. **배지 = "내 차례" 수**라서 `myTurn()`과 `myTurnCount()`는 같은 조건(`receivedOpen`·`ownedTurns`)을 쓰고 목록을 자르지 않는다. 받은 사람은 완료·거절(사유 필수), 보낸 사람은 취소, 끝난 건 둘 다 다시 열기(이유 필수)
- 알림은 `runInBackground({ kind: "work-request" })` → `sendWorkRequest()`(팀 채널 웹훅, Slack 멤버 ID가 있으면 `<@U…>` 멘션). 완료·거절·취소·다시 열기는 `request-update`(`WorkRequestEvent` id) → `sendRequestUpdate()`가 상대방에게 보낸다. 표기는 `src/lib/requests.ts`

## 행사 (M6, 3단계까지)
- 공고와 별도 모델 `Event`·`EventOption`(참가 방식마다 신청 마감·링크)·`EventLog`. 화면 `/events`(검토 전·갈 행사·전체·지난 행사), `/events/new`, `/events/[id]`, `/events/[id]/edit`
- 추가: 주소·안내문 → `src/server/events/eventPage.ts`(JSON-LD `Event` 먼저, 본문·신청 링크) → `extract.ts`(`event-extract.v1` → `reconcile()`이 날짜·주소를 입력과 다시 맞춤) → 사람이 확인하고 저장. 구글폼은 열지 않고 링크로만, 안내에 없는 마감은 비워 둔다(상세의 "확인 필요"). 테스트 원본은 `fixtures/events/`
- 행사 모음(`/events/new?type=list`): `eventList.ts`의 `findEvents()`(JSON-LD 목록 + 링크 카드 → `event-list.v1`이 번호로만 고름 → `toCandidates()`가 제목·날짜를 그 줄과 다시 맞춤) → 사람이 고른 것만 `importListedEvent()`로 한 건씩 저장. 목록에서 이어서 여는 페이지는 `sources/robots.ts`로 robots.txt를 따른다(한 건씩 넣은 주소는 제외)
- 행사 소스(`/events/sources`, `EventSource`): `sources.ts`의 `checkEventSource()`가 처음 보는 줄만 골라 `importEvent()`로 저장(한 번에 10개). 본 행사인지는 주소가 아니라 `ListItem.key`(`itemKeys()`)로 보고, 판단이 끝난 것만 `knownLinks`에 넣는다. 매일 08:20 워커 `sync-events`, 직접은 `pnpm sync events`
- 저장·상태·참석자는 `src/server/events/store.ts`에서만(모두 `companyId`로 제한), 상태 규칙·신청 마감 계산은 `src/lib/events.ts`
- 고치기는 `Event.version`이 폼을 열었을 때와 같아야 저장된다. 화면 상태가 보존돼(cacheComponents의 Activity) 다시 연 폼에 예전 값이 남을 수 있으니, 서버 값으로 시작하는 폼은 내용이 바뀌면 달라지는 `key`를 주고, 바로 저장하는 체크박스는 `useOptimistic`으로 서버 값을 따른다(`components/ui/MemberPicker.tsx`)
- 추천(2단계 ③): 규칙은 `src/lib/eventFit.ts`의 `eventRuleNotes()`(지역이 확실히 멀 때·예비창업자만 대상일 때만, 제외하지 않음), LLM은 `src/server/events/fit.ts`의 `scorePendingEvents()`(`event-score.v1`). 검토 전·안 끝난 행사만, 하루 상한, `eventFitHash()`가 바뀌면 다시. 실패는 다음 날, "다시 추천받기"는 바로. 웹은 저장·고치기·가져오기 뒤 `runInBackground({ kind: "event-score" })`, 워커는 행사 수집·매시 점수 때
- 자동 수집(3단계, `docs/briefs/m6-3-event-collect.md`): 행사 소스에 종류 `EventSource.kind`(`page` | `bizinfo_api`). 기업마당 행사정보 API(명세 `docs/sources/bizinfo-event.md`)는 `src/server/events/bizinfoEvents.ts`가 파싱하고 **규칙으로만** 거른다(끝남·접수 끝·먼 지역은 `isReachableRegion()`, 애매하면 넣음). 페이지를 다시 읽지 않고 API 값으로 저장, 장소는 비우고 확인할 점, 한 번에 20개(넘친 건 `knownLinks`에 안 넣어 다음 날). LLM이 필요 없어 "지금 확인"은 `BIZINFO_API_KEY`만 본다. 추천 소스(기업마당·부산창업포털 첫 화면)는 `src/lib/eventSources.ts`
- 뉴스레터 행사 줄은 공고가 아니라 행사로 저장한다(`src/server/events/fromNewsletter.ts`, 줄의 값만 쓰고 페이지는 안 읽음). 예전에 공고로 들어온 행사 줄은 소식(`NEWSLETTER_UNSCORED`)으로 빠지고 상세의 "행사로 옮기기"(`moveToEvent`)로 옮긴다. 같은 제목·날짜면 그 행사로 간다
- 캘린더에 추가: `/api/events/[id]/ics`(`src/lib/ics.ts`, 하루 종일 일정, 일시 원문은 설명에)
- `eventPage.ts`·`extract.ts`·`eventList.ts`·`importEvent.ts`·`sources.ts`·`store.ts`·`fit.ts`·`bizinfoEvents.ts`·`fromNewsletter.ts`는 워커도 쓰므로 `server-only`를 붙이지 않는다

## 지원 현황 (M7, 4단계까지)
- 제출한 뒤부터 최종 결과·협약까지. 화면 `/history`, `/history/new`(이미 낸 지원), `/history/[id]`. 기획과 남은 확인은 `docs/APPLICATION-TRACKING.md`, 자세한 구조는 ARCHITECTURE 6.2
- 지원 중(`applying`): Kairos 초안 없이 직접 신청하는 공고. 명세 `docs/briefs/applying.md`. 읽기·시작·준비할 것·신청 정보는 `src/server/tracking/applying.ts`에서만, 진행 줄·큰 제목은 `src/lib/applying.ts`. 준비할 것은 `RequiredDoc` 재사용, 제출은 기존 제출 창(사유 없음). "지원 중" 탭은 `PRE_SUBMIT`(applying·drafting·review)
- 최종 결과는 `Application.status`만 기준으로 하고 중간 단계는 `ApplicationStep`. 다음 일정·단계 줄은 `src/lib/tracking.ts`에서만 계산한다. 모르는 날짜는 비우거나 문구로 두고 지어내지 않는다
- 저장은 `src/server/tracking/store.ts`에서만. 고칠 때는 `trackingVersion`을 확인한다(메모는 제외). 제출한 뒤에는 `excluded`가 아니라 `withdrawn`
- `submittedAt`은 제출을 기록할 때와 사람이 제출 정보를 고칠 때만 바꾼다
- 제출 파일 `SubmissionFile`은 `src/server/tracking/files.ts`에서만(올릴 자리 → 브라우저가 올림 → 크기·해시 확인). S3는 서명 주소로 브라우저와 직접 주고받고(Amplify 응답 5.72MB 제한, 버킷 CORS 필요), 로컬은 `/api/submission-files/[id]`. **화면에 보이거나 세는 조회에는 `uploadedAt`이 있는 것만** 쓴다. 저장된 파일은 지우지 않고 LLM에 보내지 않는다. 형식·크기·이전 파일 묶기는 `src/lib/submissionFiles.ts`
- 결과 안내문(기관에서 받은 선정·탈락 안내)은 `SubmissionFile.origin=result_notice`. 올리기·빼기는 제출 파일과 같은 함수를 쓰지만 **제출본·제출 서류·파일 수에 넣지 않는다**(`stepId`가 없으면 최종 결과). 올려도 상태는 바뀌지 않는다. 상세는 `ResultNotices`, 모아 보기는 `/history/notices`(`listNotices()`). `?view=1`은 `viewType()`의 이미지·PDF만 브라우저에서 바로 연다(HTML·SVG는 넣지 않는다)
- 이미 낸 지원 등록은 `transition()`을 거치지 않는 유일한 예외(`checkRecordSubmission` → `setStatus`)로, 초안·점수를 만들지 않는다. 없는 공고는 `Announcement.recordOnly=true`로 만든다. **공고를 조회하거나 세는 코드를 새로 쓰면 `recordOnly: false`를 넣는다**
- 안내문에서 일정 찾기: `src/server/tracking/notice.ts`(`schedule-extract.v1`). LLM은 안내문의 글자를 옮기기만 하고, 날짜는 `src/lib/noticeDates.ts`만 정한다(안내문에 없거나 하나로 정할 수 없으면 비움). 안내문과 후보는 저장하지 않고, 사람이 단계 창에서 확인한 값만 저장한다. `notice.ts`는 tsx에서도 쓰므로 `server-only`를 붙이지 않는다
- 회고(`lessonNote`)는 아직 초안에 넣지 않는다(이유와 다시 볼 조건은 `docs/APPLICATION-TRACKING.md` 8절)

## 전자서명·전자 직인 (문서 관리)
- 명세 `docs/briefs/signatures.md`. **이미지 날인**이다(공동인증서 전자서명 아님). 서명·도장 이미지와 문서는 LLM에 보내지 않는다
- 등록: 회사 프로필 → "서명·도장" 탭(`components/signing/SignSettings.tsx`). 개인 서명(그리기·이미지)·도장은 `ownerId`=본인, 법인 도장은 `ownerId` 없음. 브라우저가 투명 PNG로 만들어(`components/signing/image.ts`: 흰 바탕 지우기·여백 자르기) 서버 액션으로 올린다. 바꾸면 이전 것은 `retiredAt`만 찍고 남긴다(`src/server/signing/marks.ts`)
- 문서: 사이드바 "문서 관리" `/documents`, `/documents/[id]`. PDF만(HWP·DOCX는 PDF로 저장해 올리기). 올리기는 제출 파일과 같은 순서(`startDocUpload` → 브라우저 PUT → `finishDocUpload`가 해시·PDF 열기 확인). 저장·날인·다시 날인은 `src/server/signing/docs.ts`에서만, 문서 행을 잠그고 `SignDoc.version`이 화면에서 연 판과 같을 때만
- 권한·좌표 규칙은 `src/lib/signing.ts`에서만: 내 개인 표지와 지금 법인 도장만 놓고 옮긴다(`canUseMark`·`planPlacements`, 남의 서명은 그대로 남김). 좌표는 화면에 보이는(회전 적용) 페이지 대비 비율, PDF에 찍을 때만 `toPdfPlacement()`(크롭 상자·회전 반영)
- 날인 PDF는 `src/server/signing/stamp.ts`(pdf-lib)가 원본 위에 그린 새 파일(`SignDocResult`, 이전 결과도 남김). 사용 기록은 `SignMarkUse`(법인 도장 "최근 사용")
- 화면의 PDF는 브라우저에서 pdfjs-dist 4.x(Node 20 때문에 고정)로 그린다(`components/signing/usePdf.tsx`, 서버에서 불러오지 않음). S3면 버킷 CORS에 GET이 필요하다(DEPLOY.md)
- 이미지 보기 `/api/sign-marks/[id]`(같은 회사), 문서 받기 `/api/sign-docs/[id]?file=original|signed&download=1`

## 응답 뒤 작업
- 초안·점수·게시판 확인·리뷰 요청 Slack은 `src/server/jobs/background.ts`의 `runInBackground(job)`으로만 (`after()` 직접 쓰지 않기). 작업 내용은 `jobs/handlers.ts`의 `runJob()` 한 곳
- 기본(로컬)은 `after()`로 웹에서 바로. `BACKGROUND_JOBS=queue`면 pg-boss `background` 큐 → 워커가 처리 (Amplify는 서버리스라 응답 뒤 작업이 보장되지 않음). 로컬에서 큐 모드를 보려면 `pnpm worker`를 같이 띄운다
- 새 작업 종류는 `BackgroundJob` 유니온에 추가. 데이터는 JSON으로 직렬화되니 id만 넘긴다

## 배포 (AWS: Amplify + Fargate)
- 웹: Amplify Hosting, `amplify.yml`. Next 16은 Amplify의 Next.js 자동 지원(15까지) 밖이라 **배포 명세**로 올린다: `NEXT_OUTPUT=standalone pnpm build` → `scripts/amplify-bundle.mjs`가 `hosting/.amplify-hosting/`(compute/default + static + deploy-manifest) 생성. 컴퓨트 묶음은 220MB 제한(지금 약 55MB) → `next.config.ts`의 `outputFileTracingExcludes`
- Amplify 콘솔 환경 변수는 SSR 런타임에 안 들어간다 → `amplify-bundle.mjs`의 `RUNTIME_ENV`만 `server-env.json`으로 묶는다. 런타임에 쓰는 환경 변수를 새로 만들면 거기에도 추가
- 파일 경로를 `process.env` 등 동적 값으로 만들면 Turbopack이 프로젝트 전체를 묶는다(.env까지) → `/*turbopackIgnore: true*/` 또는 고정 하위 폴더로
- 워커·AWS 리소스: `infra/aws/kairos.yml`(CloudFormation: S3·ECR·ECS Fargate·IAM), 이미지 `Dockerfile.worker`, 배포 `.github/workflows/worker.yml`(main 푸시 → ECR → 서비스 재배포). 워커 비밀값은 SSM `/kairos/*`
- DB는 RDS PostgreSQL(서울, 스택 `kairos-db`, `infra/aws/kairos-db.yml`). 2026-12-17 Neon 무료 사용량 초과로 옮겼다. `DATABASE_URL`·`DATABASE_URL_UNPOOLED`는 같은 주소이고 `sslmode`를 붙이지 않는다(인증서는 `src/server/dbSsl.ts`의 `pgSsl()`이 RDS CA로 확인). pg 연결(Prisma 어댑터·pg-boss)을 새로 만들면 `ssl: pgSsl(주소)`를 넣는다
- 파일은 `STORAGE_DRIVER=s3`(Amplify 컴퓨트 역할·ECS 작업 역할로 접근, 키 없음)
- 순서는 `docs/DEPLOY.md`. 워커·빌드가 런타임에 쓰는 `prisma`·`tsx`·`dotenv`는 dependencies에 둔다
- Slack 링크 주소: `APP_BASE_URL` (웹·워커 둘 다)
- 웹 첫 접속이 느려지지 않게 워커가 2분마다 `APP_BASE_URL`의 `/api/health`를 부른다(`src/server/jobs/keepWarm.ts`, https 주소일 때만)
