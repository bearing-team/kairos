# ARCHITECTURE — Kairos (카이로스)

PRD의 기능을 어떻게 만들지. 1절 스택은 M0(2026-11-23)에서 아래처럼 확정했다.

> **M0 확정 버전**: Next.js 16.4 (App Router, `cacheComponents` + Partial Prefetching, `src/proxy.ts`) · React 19.3 · Tailwind CSS 4.3 (CSS `@theme`) · Prisma 7.10 (`prisma.config.ts`, `@prisma/adapter-pg`) · PostgreSQL 17 (docker, 호스트 5433) · Auth.js v5 beta (`next-auth@5.0.0-beta.32`, JWT 세션 + Prisma 어댑터) · lucide-react · Pretendard(npm, variable dynamic subset) · vitest.
> 인증: Google만 + `ALLOWED_EMAIL_DOMAIN` 화이트리스트(`email_verified` 필수, 도메인 미설정이면 전원 거부). 개발 전용 로그인(`AUTH_DEV_LOGIN=1`, production에서는 비활성).
> **2026-11-27 변경**: 로그인(Auth.js·Google)을 없앴다. 모두 공용 팀 계정 하나(`src/server/session.ts`)로 쓰고, 배포 주소는 Amplify Access control로 막는다. `Account`·`Session`·`VerificationToken` 테이블과 `next-auth` 의존성 제거. 배포는 Railway → AWS(Amplify + Fargate, DB는 Neon) — `docs/DEPLOY.md`
> Prisma 스키마는 M0에서 Auth.js 테이블 + `Company`만 만들었다. 나머지 모델은 해당 마일스톤에서 3절 이름 그대로 추가한다.
> **M1 반영**: `ItemCard`, `ExclusionRule`, `Announcement`, `Attachment`, `SyncRun` 추가. `Announcement`에 3절 외 필드 `applyPeriodText`(날짜로 못 바꾸는 원문), `applyUrl`, `contentHash`(변경 감지), `duplicateOfId`(소스 간 중복 묶음), `firstSeenAt` 추가. 날짜는 KST 자정을 UTC로 저장. pg-boss는 Node 20 때문에 10.x, 스키마 `pgboss`. URL 추출 모델은 `LLM_MODEL_EXTRACT`(기본 `claude-opus-5-5`, effort low).
> **M2 반영**: `Match`에 `scoreStatus`(pending|running|scored|failed|skipped), `filterNotes`(통과했지만 확인 못 한 요건), `eligibility`, `scoredHash`(점수 때의 contentHash), `scoreError` 추가. `Application`은 `(announcementId, companyId)`로 `Match`와 1:1로 묶고 `autoExcluded`(하드필터 제외 → 조건이 바뀌면 자동 복귀), `statusChangedAt` 추가. 상태 변경은 `ApplicationEvent`(from, to, reason, userId)에 남긴다(PRD F3.4). 하드필터는 "확실할 때만 제외": 업력은 트랙 중 하나라도 맞으면 통과, 설립일·소재지가 없으면 통과 + 메모. 지역은 지역 필드 → 공고명 `[부산]` → 광역 지자체 이름의 주관 기관 순으로 본다. 점수는 하드필터 통과분만, 한 번에 `SCORE_MAX_PER_RUN`(기본 30)개, 마감 가까운 순. 회사 프로필이 바뀌어도 점수를 자동으로 다시 매기지 않는다(비용) → 상세의 "점수 다시 매기기". 새 공고 → 검토 전은 상세를 실제로 연 때(마운트 후 액션, 프리패치로 바뀌지 않게).

---

## 1. 스택 제안

| 영역 | 선택 | 이유 |
|---|---|---|
| 웹 | **Next.js (App Router) + TypeScript** | 화면과 API를 한 저장소에서. 서버 액션으로 폼 처리 단순화 |
| 스타일 | **Tailwind CSS** + `design/tokens.css`의 변수 | 토큰을 Tailwind theme에 매핑 |
| UI 부품 | Radix UI primitives(필요한 것만) + 직접 만든 컴포넌트 | 접근성 확보, 디자인은 우리 것 |
| 아이콘 | lucide-react | 한 세트, stroke 2 |
| 폰트 | Pretendard (self-host, `pretendard` npm 패키지) | |
| DB | **PostgreSQL** + Prisma | 로컬은 docker compose |
| 잡 큐 | **pg-boss** (Postgres 기반) | 별도 Redis 없이 소싱·매칭·초안 잡 처리 |
| 스케줄 | pg-boss cron (매일 08:00 소싱, 월 09:00 다이제스트) | |
| LLM | Anthropic API (`@anthropic-ai/sdk`), 모델은 env로 | 점수·초안 모두 JSON 출력 강제 |
| 인증 | 이메일·비밀번호 + DB 세션 (가입 때 소속 회사 = 등록된 Company) | 2026-11-27에 Auth.js 제거 → 자체 로그인 |
| 파일 저장 | 로컬 디스크(개발) → S3 호환(Cloudflare R2 등) | 첨부, 업로드 문서, 내보내기 |
| 문서 처리 | **Node만 (M4 결정)**: HWPX·DOCX zip+XML, HWP 5 OLE+레코드, PDF unpdf | 실제 양식 12/12 성공. doc-worker는 배포용 HWP가 잦거나 원본 양식 채우기(F4.6) 때 다시 검토 — `docs/forms-parsing.md` |
| 배포 | 단일 VM + docker compose (web, worker, postgres) | 내부 툴, 4명 사용 |

## 2. 구성

```
┌───────────────┐      ┌────────────────────┐
│  Next.js web  │◀────▶│ PostgreSQL         │
│  (UI + API)   │      │  + pg-boss 테이블   │
└──────┬────────┘      └─────────▲──────────┘
       │ enqueue                  │
┌──────▼──────────────────────────┴─────────┐
│ worker (Node, 같은 저장소)                  │
│  sync:bizinfo / sync:kstartup / sync:url   │
│  match:score                               │
│  docs:fetch / docs:parse                   │
│  draft:generate / draft:regenerate-section │
│  notify:slack-digest / notify:deadline     │
└──────┬─────────────────────────────────────┘
       │ (M4에서 안 두기로 함)
┌──────▼─────────┐
│ doc-worker      │  HWP/HWPX/DOCX/PDF → 구조화 텍스트
│ (Python, 옵션)  │
└─────────────────┘
```

## 3. 데이터 모델 (요약)

Prisma 스키마로 옮길 때 이름은 그대로 쓴다. 모든 테이블에 `id`(cuid), `createdAt`, `updatedAt`.

```
Company            회사 (지금은 1개)
  name, foundedAt, region, ksicCodes[], bizType(법인/개인), certifications[],
  headcount, revenueBand, ceoBirthYear?, description

ItemCard           주력 아이템 (예: ONDECKK)
  companyId, name, problem, solution, customer, differentiation,
  traction(자유 텍스트, 숫자는 사람이 넣은 것만), links[]

LibraryDoc         문서 라이브러리
  companyId, kind(사업자등록증|사업계획서|IR|기타), title, fileKey,
  extractedText, chunks(→ LibraryChunk, 임베딩은 이후)

ExclusionRule      제외 규칙
  companyId, kind(keyword|region|target|industry), value, note

Announcement       공고 (소스 무관 정규화)
  source(bizinfo|kstartup|manual|newsletter), externalId, url,
  title, organization, executingOrg, summary, target, regionLimit?,
  applyStart?, applyEnd?, supportAmountText?, category, hashtags[],
  raw(JSON 원본), dedupeKey, lastSeenAt
  @@unique([source, externalId])

Attachment         공고 첨부
  announcementId, fileName, url, fileKey?, mime, kind(공고문|양식|기타),
  parsed(JSON: 섹션 구조), parseStatus

Match              공고 × 회사 매칭 결과
  announcementId, companyId, hardFilterPassed, excludeReason?,
  score(0-100)?, reasons(JSON), risks(JSON), suggestedItemCardId?,
  model, promptVersion, scoredAt

Application        진행 단위 (상태 파이프라인의 주인공)
  announcementId, companyId, status(new|triage|interested|applying|drafting|review|submitted|
  result_pass|result_fail|withdrawn|excluded), ownerId?, reviewerIds[], excludedReason?,
  submittedAt?(제출일), submittedById?, submitMethod?, receiptNo?, agencyContact?,
  finalResultDate?, finalResultText?, resultAt?, awardText?, resultNote?, lessonNote?,
  trackingVersion
ApplicationStep    제출한 뒤의 단계 (최종 결과는 단계가 아니라 status)
  applicationId, order, kind(document|presentation|site|agreement|other), label,
  eventDate?, eventTime?, eventText?, place?, url?, resultDate?, resultText?,
  state(pending|passed|failed|done|canceled), attendeeIds[], memo?
SubmissionFile     제출한 파일, 초안 사본, 결과 안내문
  applicationId, origin(submitted|draft_copy|result_notice), stepId?, requiredDocId?, draftId?,
  replacesId?(이전 파일), fileName, fileKey(무작위), size, sha256, uploadedById?,
  uploadedAt?(없으면 올리는 중), removedAt?(목록에서 뺌, 파일은 남음)
TrackingAlert      지원 일정 알림을 보낸 기록 (applicationId + itemKey + date + bucket이 유일)
TrackingLog        일정·제출 정보·파일 변경과 메모 (상태 변경은 ApplicationEvent)

Draft              초안 (Application당 여러 버전)
  applicationId, version, templateSource(form|default:<type>),
  sections(→ DraftSection)

DraftSection
  draftId, order, key, title, guidance(작성 요령), limitChars?,
  content(markdown), needsCheck(JSON: 【확인 필요】 목록), generatedBy(ai|human)

ReviewComment
  sectionId, authorId, body, resolvedAt?, parentId?(답글이면 첫 코멘트)

RequiredDoc        제출 서류 체크리스트
  applicationId, name, libraryDocId?, status(ready|missing|na)

User               구성원 (companyId, passwordHash, slackUserId) · Session (쿠키 토큰 sha256)
WorkRequest        구성원 요청 (작성·보강·기타 + 리뷰, Application + 선택 섹션, open/done/declined/canceled)
  리뷰면 roundId, verdict?(approved|changes), reviewedContent?(결과를 보낼 때 본 내용)
  @@unique([roundId, toId])
ReviewRound        리뷰 차수 (applicationId, number, draftId, requestedById?, message?, dueAt?)
  @@unique([applicationId, number])
WorkRequestEvent   요청에 일어난 일 (보냄·완료·거절·취소·다시 열기, 리뷰는 승인·수정 요청)
Event              행사 (공고와 별도, 회사 단위)
  companyId, title, organizer?, startDate?, endDate?, dateText?, venue?, region?,
  target?, summary?, url?, sourceText?, checks[], dedupeKey, status, attendeeIds[], memo?, version
  @@unique([companyId, dedupeKey])
EventOption        참가 방식 (kind, label, applyEnd?, applyText?, applyUrl?, note?, selected)
EventLog           행사 상태 변경 기록 (from?, to, reason?, userId?)
EventAlert         행사 알림 보낸 기록 (eventId, itemKey, date, bucket) — 날짜가 바뀌면 다시
SyncRun            소싱 실행 기록 (source, startedAt, fetched, created, updated, error?)
```

상태 전이: `new → triage → drafting → review → submitted → result_*`. `excluded`(사유 필수)는 제출 전에만, 제출한 뒤에는 `submitted`·`result_pass → withdrawn`(사유 필수)이고 `submitted`로 되돌릴 수 있다. `applying`(지원 중, Kairos 초안 없이 직접 신청)은 `new·triage·interested·drafting`에서 오고 `submitted`·`drafting`·`interested`로 간다(직접 넣은 `recordOnly` 공고는 `submitted`·`excluded`만). 전이는 서버에서만 검증한다. 이미 낸 지원 등록만 `checkRecordSubmission()`으로 따로 검사한다.

## 4. 소싱

### 4.1 기업마당 API
- 엔드포인트: `https://www.bizinfo.go.kr/uss/rss/bizinfoApi.do`
- 인증: `crtfcKey` (기업마당 사이트에서 API 신청 후 발급)
- 공식 문서: `https://www.bizinfo.go.kr/web/lay1/program/S1T175C174/apiDetail.do`
- 응답(JSON)의 공고 배열과 주요 필드 (공개된 오픈소스 클라이언트 기준, **실제 응답으로 재확인 필요**):
  - `pblancId` 공고 ID → `externalId`
  - `pblancNm` 공고명, `bsnsSumryCn` 사업 요약(HTML 포함 가능)
  - `reqstBeginEndDe` 신청 기간(문자열 범위 → `applyStart/applyEnd`로 파싱, 형식 확인 필요)
  - `jrsdInsttNm` 소관 기관, `excInsttNm` 수행 기관
  - `pblancUrl` 상세 URL, `trgetNm` 지원 대상, `hashtags`
  - `pldirSportRealmLclasCodeNm` / `pldirSportRealmMlsfcCodeNm` 지원 분야 대/중분류
  - 분야 코드 예: 금융 PLD0001, 기술 PLD0002, 인력 PLD0003, 수출 PLD0004, 내수 PLD0005, 창업 PLD0006, 경영 PLD0007, 기타 PLD0008
- 요청 파라미터(dataType, 건수, 분야, 해시태그, 페이지)의 **정확한 이름은 공식 문서에서 확인 후 구현**
- 첨부파일 URL이 응답에 있는지 확인. 없으면 상세 페이지를 파싱한다

### 4.2 K-Startup (공공데이터포털)
- 데이터셋: 창업진흥원_K-Startup(사업소개,사업공고,콘텐츠 등)_조회서비스, ID `15125364`
- 오퍼레이션: `getAnnouncementInformation01` (지원사업 공고: 공고명, 접수기간, 지역, 신청대상, 모집 진행 여부 등)
- 인증: 공공데이터포털 `serviceKey` (활용신청 필요, 개발계정 일 10,000건)
- 베이스 URL, 파라미터, 응답 필드명은 **data.go.kr 명세 페이지에서 확인 후 구현** (추측 금지)
- 알려진 주의점: 지역 필터 파라미터가 서버에서 적용되지 않는 사례가 있다고 함 → 받아온 뒤 클라이언트에서 한 번 더 거른다

### 4.3 URL 수동 추가
- `POST /api/announcements/from-url` → 페이지 fetch → 본문 추출(readability) → LLM으로 공고 필드 구조화(JSON 스키마) → 사람이 확인 후 저장

- 본문은 메뉴·스크립트만 걷어 낸 페이지 전체 글자를 쓴다(readability는 기업마당 상세의 기관·신청기간 표를 잘라 냄). 60,000자를 넘을 때만 readability로 줄인다

### 4.3.1 게시판 소스 (직접 연결)
- 화면: 헤더 "공고 관리하기" → `/announcements/sources`. 기본 API 소스(기업마당·K-Startup) 상태와 연결한 게시판 목록, 가져온 뉴스레터 목록. 연결은 "새 소스 연결하기"(`/announcements/sources/new`, 게시판·뉴스레터)에서. 지금 확인·매일 확인 끄기·연결 끊기, "지금 모두 가져오기"
- 모델 `BoardSource`(목록 주소, `knownLinks`, `checkingAt`, 마지막 결과). 찾은 공고는 `source=board`, `externalId=글 주소`, `boardSourceId`
- 흐름(`src/server/sources/boards.ts`의 `checkBoard`): 목록 HTML → `readListPage`(글 후보 링크 + 그 줄 글자) → 처음 보는 링크만 `board-list.v1`(LLM, 번호로만 고르게 해 주소를 지어내지 못함) → 고른 글을 `extractFromUrl`로 정리 → 마감 지난 글은 건너뛰고 저장. 한 번에 `BOARD_MAX_PER_RUN`개, 남은 건 다음 확인 때
- 판단이 끝난 링크(공고 아님·저장·이미 있음)는 `knownLinks`에 넣어 다시 LLM에 보내지 않는다. 글을 열다 실패한 건 남겨 두고 다시
- 연결 주소 읽기는 `boardUrl.ts`의 `openBoardPage()`: 공고 한 건(글 보기) 주소면 `findListUrl()`이 페이지 안의 링크에서 목록 주소를 찾아 그걸 연결한다("목록" 글자 링크 → 글 번호를 뗀 경로 → 글 번호·mode=view만 뺀 쿼리 순, 페이지에 없는 주소는 만들지 않음). 이름 기본값은 `siteName()`(og:site_name), 없으면 페이지 제목. 폼은 주소 칸을 벗어날 때 `previewBoard`로 미리 보여 주고, 저장할 때 서버가 다시 정한다
- 글을 스크립트(onclick·`#`)로 여는 게시판(예: 중기부)은 연결할 때 거절하고 한 건씩 주소로 추가하게 안내한다
- 목록 HTML에 글 링크가 없고 페이지 스크립트가 같은 출처 JSON API로 목록을 그리는 게시판은 `jsonBoards.ts`의 사이트별 어댑터(`JSON_BOARDS`)로 읽는다: 목록 HTML의 검색 폼 값으로 API 주소를 만들고(robots.txt 확인) → 응답을 zod로 검사해 글 주소·제목·기간 줄(`ListLink`)로 바꾼다. 그 뒤(LLM 고르기·글 열기)는 같다. 범용 감지(스크립트에서 API·링크 틀 추측)는 하지 않는다. 지금은 부산기술창업투자원(`/api/announcements`, `state=ipg`=진행 중, 글 `/announcements/{bsa_seq}`). 새 사이트는 실제 응답을 `fixtures/boards/<사이트>-api-*.json`에 두고 어댑터를 하나 더한다
- 화면에서 연결·지금 확인은 `claimBoard`로 확인 중 표시를 먼저 잡고 `after()`에서 돌린다. 화면은 확인 중이면 4초마다 새로 읽는다
- 워커: 매일 08:10 KST 켜 둔 게시판 전부. 수동: `pnpm sync boards`

### 4.3.2 뉴스레터 붙여 넣기
- 화면: `/announcements/sources`의 "뉴스레터 붙여 넣기" → 바로 읽어 저장(수 초) → 호 화면 `/announcements/sources/newsletters/[id]`(구역별 모든 줄, 새로 추가·이미 있음, 원문 링크)
- 지금은 피트페이퍼(featpaper.com) 공유 링크만. `featpaper.ts`: 공유 페이지의 `og:url`(문서 코드)·`og:image`(PDF uuid) → 뷰어가 쓰는 `/api/pdf/resource-file/<uuid>`(원본 PDF 주소)·`/api/pdf/annotations/<uuid>`(페이지별 링크 상자, 0~1 좌표). 공식 API가 아니어서 바뀌면 화면에 이유가 뜬다
- `newsletterPdf.ts`: pdf.js 글자 조각을 좌표로 줄로 묶고(`readPdfLines`), 표의 줄마다 오른쪽 링크(★) 상자의 세로 위치에 가까운 줄을 한 항목으로 묶는다(여러 줄 셀 대응). 구역 제목(`01 지원사업 …`)으로 분류(지원사업·행사·뉴스·투자)
- 분류 없이 **모든 줄을 공고로** 넣는다 (`source=newsletter`, `category`=분류, `newsletterIssueId`). 지원사업은 마감일, 행사는 행사일(기간이면 끝날)을 `applyEnd`로 → 지나면 기본 목록에서 빠진다. 뉴스·투자는 날짜 없음, 점수 안 매김(`NEWSLETTER_UNSCORED`), 목록에서는 바 대신 게시일
- 중복: 링크가 기업마당(`pblancId`)·K-Startup(`pbancSn`) 상세면 `externalId=<소스>:<ID>`. 그 공고가 이미 있으면 새로 안 만들고 "이미 있음". 나중에 API로 들어오면 `upsertAnnouncements`가 같은 ID·같은 주소·같은 dedupeKey의 뉴스레터 공고를 `duplicateOfId`로 묶는다. 뉴스레터 공고는 대표가 되지 않는다
- 모델 `NewsletterIssue`(key=`featpaper:<코드>` unique, items=줄+저장 결과). 같은 링크를 다시 넣으면 갱신. 호 기록을 지워도 공고는 남는다
- 테스트 원본은 `fixtures/newsletters/`(공유 페이지·링크 JSON·PDF에서 뽑은 줄 JSON. PDF 자체는 6.8MB라 커밋 안 함)

### 4.3.3 행사 추가 (M6-1)
- 화면 `/events/new`: 행사 주소와 안내문 중 하나 이상 → `src/server/events/extract.ts` → 사람이 확인·수정 → 저장. 저장 전에는 DB에 쓰지 않는다
- 주소: `eventPage.ts`가 `fetchHtml()`로 받은 원본에서 JSON-LD(schema.org `Event`, `@graph` 포함)를 먼저 읽고, 본문·설명 메타·신청 링크를 모은다. 컴업처럼 본문을 스크립트로 그리는 페이지도 날짜·장소는 읽힌다. 광고 추적 값(`utm_*`, `gclid` 등)은 저장 전에 뺀다
- 구글폼(`forms.gle`, `docs.google.com/forms`)은 열지 않는다. 신청 링크로만 둔다
- LLM(`event-extract.v1`)은 입력에 있는 사실만 구조화한다. 코드에서 다시 검사한다: 없는 날짜는 null, **입력에 없는 주소는 버림**, JSON-LD 행사가 하나면 날짜는 그 값을 쓰고 안내문과 다르면 확인 필요에 남긴다
- 키가 없거나 LLM이 실패해도 JSON-LD 값과 원문을 채운 폼이 나온다
- 같은 행사 = 제목(기호·띄어쓰기 무시) + 시작일(`dedupeKey`). 주소로는 묶지 않는다(매년 같은 주소를 쓰는 행사가 있음)
- 행사 정보를 고칠 때는 폼을 열었을 때의 `version`이 그대로여야 저장된다(오래된 화면·동시 수정이 참가 방식을 지우지 않게). Next가 화면 상태를 보존하므로 고치기 폼은 `version`을 key로 쓴다
- 상태 규칙은 `src/lib/events.ts`, 변경은 `src/server/events/store.ts`에서만 하고 `EventLog`를 남긴다

#### 2단계: 알림·추천·캘린더 (M6-2)
- 행사 알림 `sendEventAlerts()`(매일 09:07): 신청 마감 D-3·D-1(검토 전·갈 예정, 고른 방식이 있으면 그 방식만), 행사 전날(못 보냈으면 당일), 끝난 뒤(다음 날~3일 뒤 한 번, 갈 예정·신청 완료로 남은 것). 갈 사람을 멘션하고 검토 전은 멘션하지 않는다. 기록은 `EventAlert @@unique([eventId, itemKey, date, bucket])`, 성공했을 때만. 다이제스트 끝에 다음 주 일요일까지 신청이 끝나는 검토 전 행사(최대 5개)
- 추천: 규칙 메모(`eventRuleNotes()`, LLM 없음)는 확실할 때만 짚는다. LLM(`event-score.v1`)은 `companyBlock()`과 행사·참가 방식·규칙 메모를 보고 `fit`(good·maybe·low)·추천 방식(목록 이름 그대로만)·이유 2개·확인할 점 3개를 낸다. 결과는 `Event.fit*`. 다시 할지는 `fitHash`(내용 + 프롬프트 버전). 하루 상한 `EVENT_SCORE_MAX_PER_DAY`
- 캘린더: `/api/events/[id]/ics`, 같은 회사만. 원문 시간은 형식이 제각각이라 시각으로 바꾸지 않고 하루 종일 일정 + 설명에 원문

#### 행사 모음에서 가져오기
- 화면 `/events/new?type=list`: 목록 주소 → `findEvents()`(`src/server/events/eventList.ts`) → 후보를 사람이 고름 → `importListedEvent()`가 한 건씩 상세를 읽어(`extractEvent(…, { auto: true })`) 검토 전으로 저장. 요청이 길어지지 않게 화면이 차례로 부르므로, 화면을 벗어나면 읽던 것까지만 저장된다
- 후보 줄: JSON-LD 행사 중 주소가 있는 것(루마) + 링크와 그 카드의 글자(코엑스·부산창업포털, 글자가 없으면 이미지 alt). 최대 400줄. 페이지 넘김은 따라가지 않는다
- LLM(`event-list.v1`)은 **번호로만** 고른다(최대 40개, 웨딩·육아 같은 소비자 행사는 뺌). 코드에서 다시 검사한다: 제목은 그 줄에 있어야 하고 날짜는 연·월·일이 그 줄에 있어야 쓴다. JSON-LD 값이 있으면 그 값. 끝난 행사는 뺀다. LLM을 못 쓰면 JSON-LD 행사만 보여 준다
- 목록에서 이어서 여는 페이지는 robots.txt를 따른다(`src/server/sources/robots.ts`, 리다이렉트된 주소도, 10분 캐시). 4xx는 허용, 5xx·연결 실패는 열지 않음. 사람이 한 건씩 넣은 주소는 검사하지 않는다
- 저장할 때는 LLM 정리가 된 것만(실패하면 저장하지 않고 다시 고를 수 있게), 끝난 행사·행사가 아닌 글은 저장하지 않는다. 이미 있는지는 끝나지 않은 행사의 주소 → `dedupeKey` 순서로 본다
- 2026-11-29 확인: 루마 서울·코엑스 전체 일정·부산창업포털 첫 화면은 찾기와 저장까지 됨. 쇼알라는 후보 찾기만, 스타트업얼라이언스는 목록을 읽었지만 모두 끝난 행사였음. 이벤터스 검색은 스크립트로 불러와 안 됨. 온오프믹스는 robots.txt로 막혀 있음

#### 행사 소스 매일 확인
- 모델 `EventSource`(회사마다 주소 하나씩, `knownLinks`·`failedLinks`·`checkingAt`·마지막 결과), `Event.sourceId`(소스를 지우면 null). 화면 `/events/sources`
- `checkEventSource()`(`src/server/events/sources.ts`): 목록 → `knownLinks`에 없는 줄만 LLM → `planCheck()` → 한 번에 10개까지 `importEvent()`로 저장(나머지는 다음 확인). 사람이 고른 가져오기와 같은 함수라 검사도 같다
- 같은 행사인지는 주소가 아니라 `ListItem.key`로 본다. 코엑스처럼 상세 주소에 목록의 검색 날짜가 붙으면 주소가 매일 바뀌므로, 같은 폴더의 서로 다른 행사 5개 이상이 똑같이 가진 쿼리는 뺀다(`itemKeys()`)
- 판단이 끝난 것만 `knownLinks`에 넣는다(고르지 않음·끝남·행사 아님·저장함·이미 있음). LLM이 한도(40개)까지 골랐으면 마지막으로 고른 줄 뒤는 남긴다. 목록에서 LLM이 실패하면 아무것도 넣지 않고, 상세에서 실패하면 그 행사를 실패로 세고 멈춘다. 상세를 3번 못 읽으면 건너뛰고, 실패한 행사는 새 행사보다 뒤에 연다
- 처음 확인에서 행사를 하나도 못 고르면 실패로 남긴다(스크립트로 불러오는 사이트를 알 수 있게). 매년 같은 주소를 다시 쓰는 행사는 이듬해 새 행사로 잡히지 않는다
- 매일 08:20 `sync-events` 큐, 등록 직후와 "지금 확인"은 `runInBackground({ kind: "event-source-check" })`, 직접 실행은 `pnpm sync events`. 워커가 켜져 있어야 매일 돈다

#### 3단계: 자동 수집 (M6-3, `docs/briefs/m6-3-event-collect.md`)
- `EventSource.kind`: `page`(행사 모음, 위 흐름) | `bizinfo_api`(기업마당 행사정보 API, 명세 `docs/sources/bizinfo-event.md`). 화면·켜고 끄기·지금 확인·`knownLinks`는 같이 쓴다(API는 행사 ID를 넣음)
- 기업마당: `fetchBizinfoEvents()` → `planBizinfoEvents()`(처음 보는 것만, 행사가 끝남·접수 끝·먼 지역은 판단 끝으로 거름, 애매하면 넣음, 행사일 가까운 순 20개) → `createEvent()`로 API 값 그대로 저장. 장소 칸이 없어 비우고 확인할 점, 신청 마감은 접수기간 끝날, 행사 주소는 출처 URL(없으면 기업마당 상세). 지역은 `areaNm` → 제목 `[지역]` → 해시태그, 가까운지는 `isReachableRegion()`(2단계 규칙 메모와 같은 기준). LLM 없음, 저장 뒤 추천은 2단계 그대로
- 추천 소스(`src/lib/eventSources.ts`): 기업마당 API, 부산창업포털 첫 화면(목록 `/biz_sup`은 스크립트로 불러와 링크가 없음)
- 뉴스레터 행사 줄: 붙여 넣을 때 공고 대신 행사로(`fromNewsletter.ts`, 줄의 값만, 장소·신청 방법은 확인할 점). 예전에 공고로 들어온 행사 줄은 소식으로 분류하고(점수·기본 목록에서 빠짐) 상세의 "행사로 옮기기"로 옮긴다. 공고 상태는 바꾸지 않는다

### 4.4 공통 처리
- 수집 → `Announcement` upsert(`source+externalId`) → `dedupeKey = normalize(title) + organization + applyEnd`로 소스 간 병합 → 신규·변경분만 `match:score` 큐에 넣기
- 원본 응답은 `raw`에 저장하고, 개발 중 샘플은 `fixtures/bizinfo/*.json`, `fixtures/kstartup/*.json`로 커밋해서 파서 테스트에 쓴다
- 실패해도 다른 소스는 계속. `SyncRun`에 기록

## 5. 매칭·점수

### 5.1 하드필터 (규칙, LLM 없이)
| 조건 | 데이터 |
|---|---|
| 마감 지남 | `applyEnd < today` |
| 업력 | 공고 텍스트의 "업력 N년 이내/이상" 추출(정규식 + LLM 보조) vs `Company.foundedAt` |
| 지역 | `regionLimit` vs `Company.region` |
| 대상 | 예비창업자 전용, 소상공인 전용 등 |
| 제외 규칙 | `ExclusionRule` |

탈락하면 `Match.hardFilterPassed=false`, `excludeReason`을 사람이 읽을 문장으로 저장("업력 3~7년 요건 미달"). 화면에서는 "제외" 칩 + 흐리게.

### 5.2 LLM 점수
입력: 회사 프로필 요약, 아이템 카드들, 지원 이력 요약(최근 결과 포함), 공고 정규화 필드 + 본문 요약.
출력 JSON 스키마:

```json
{
  "score": 0,
  "reasons": ["string (최대 3개, 각 30자 안팎)"],
  "risks": ["string (확인이 필요한 요건)"],
  "suggestedItemCard": "string | null",
  "eligibility": "eligible | uncertain | ineligible"
}
```

- `eligibility = ineligible`이면 점수와 무관하게 제외 후보로 표시(사람이 확정)
- 프롬프트는 `src/server/prompts/score.v1.ts`처럼 버전 관리, `Match.promptVersion`에 기록
- 비용 관리: 하드필터 통과분만 점수화, 공고 본문은 요약본 사용

### 5.3 정렬·홈 구성
- 리스트 정렬: `score` 내림차순, 같으면 `applyEnd` 오름차순
- 홈 히어로("가장 잘 맞는 공고"): 진행 가능 상태(`new`, `triage`, `drafting`) 중 최고 점수 1개
- "마감 임박" 카드: 진행 중(`applying`, `drafting`, `review`) 중 D-day 최소
- "새로 맞는 공고" 카드: 지난 24시간 내 `new` 중 최고 점수
- 헤드라인 숫자 "이번 주에 챙길 공고 N개": 7일 이내 마감 또는 점수 85+ 이면서 상태가 `new | applying | drafting | review`

## 6. 문서 다운로드·파싱·초안 (M4)

**결정 (2026-11-23):** doc-worker 없이 Node만으로 간다. 실제 양식 12개 12/12 성공 — `docs/forms-parsing.md`

1. 진행 결정(`drafting` 전환, 또는 초안 화면의 "초안 만들기") → 초안 새 버전(`Draft.status=preparing`) → 응답 뒤(`after()`)에 `runDraft()`
2. 첨부 받기 `src/server/drafting/attachments.ts`
   - 기업마당 다운로드 링크는 토큰(`downloadToken`, iat)이 있어 만료된다 → **받을 때마다 상세 페이지를 다시 열어** 새 링크를 얻는다 (`links.ts`: 기업마당 `.file_name` + `fileDown.do`, K-Startup `.board_file a.file_bg[title]` + `/afile/fileDownload/`, 그 밖은 확장자 링크)
   - 같은 파일 이름이면 링크만 바꾼다. 내부망 차단·리다이렉트마다 재검사·30MB 제한(`download.ts`). xlsx·zip·이미지는 받지 않는다
   - 저장: `storage/attachments/<sha256>.<확장자>` (`STORAGE_DIR`). 앱에서는 `/api/attachments/[id]`로 내려받는다
3. 글자 뽑기 `src/server/docs/`: HWPX·DOCX(zip+XML), HWP 5(OLE+레코드), PDF(unpdf) → 문단·표 블록 → 텍스트(표는 "칸 | 칸")
4. 섹션·평가 기준·제출 서류: LLM 1회 (`prompts/form-sections.v1.ts`). 입력 = 양식(사업계획서 > 계획서 > 신청서 순, 합쳐서 6만 자) + 공고문(3만 자)
   - 섹션을 못 찾거나 키가 없으면 기본 템플릿 `drafting/templates.ts` (창업패키지형 PSST / 바우처형 / R&D형, 공고명으로 고름)
   - 제출 서류는 `RequiredDoc`(createMany skipDuplicates → 사람이 바꾼 상태 유지). 문서 라이브러리 매칭은 아직
5. 섹션별 초안: 섹션마다 LLM 1회, 동시 3개 (`prompts/draft-section.v1.ts`). 시스템(규칙+회사+공고+평가 기준+전체 목차)은 캐시, 사용자 메시지에 섹션 제목·요령·분량
   - 규칙: 입력에 없는 사실·수치 금지 → `【확인 필요: 무엇】`. 과장어 금지. 분량을 10% 넘게 넘기면 한 번 줄여 달라고 다시
   - 출력 JSON `{ content, needsCheck[] }` → `needsCheck`는 본문에서 찾은 표시와 합친다(`lib/needsCheck.ts`)
   - 사람이 고치면 `generatedBy=human`, 확인 필요는 본문에서 다시 센다. 섹션별 다시 쓰기(다시/더 구체적으로/짧게/평가 기준 반영)
6. 15분 넘게 preparing·generating이면 멈춘 것으로 보고 다시 만들 수 있다(`STALE_MS`, `src/lib/draftWork.ts`). 준비 단계에서 실패·멈춘 최신 초안은 글·코멘트가 없을 때 `retryDraft()`로 **같은 버전**을 다시 만든다
   - AI가 새로 쓸 섹션은 `needsWriting()`(비어 있거나, 글 없이 실패)만. 다시 쓰기에 실패하면 글을 그대로 두고 `status=done` + `error` (빈 섹션 쓰기가 사람이 쓴 글을 덮어쓰지 않게). 오류 문구는 `aiErrorText()`
   - 사람 저장(`saveSection()`)은 편집을 시작할 때의 내용(`base`)이 지금과 다르면 저장하지 않고 지금 내용을 돌려준다(같은 `lockDraft()` 트랜잭션). 화면은 비교 후 [내 글로 저장]/[지금 저장된 글 불러오기]
   - 편집 중인 글은 브라우저 `localStorage`(`kairos:section:<id>`)에만 잠시 보관하고(`components/draft/sectionBackup.ts`), 저장하지 않은 입력이 있으면 `beforeunload`로 묻는다
7. 아직 안 한 것: 원본 양식에 채워 내보내기(F4.6), 문서 라이브러리 검색(RAG)

### 6.1 보드·리뷰·내보내기 (M5)
- **상태 바꾸기는 한 곳**: `src/server/applications.ts`의 `transition()` — 전이 검사(`lib/transitions.ts`) → `setStatus()` → 부수 효과. 상태 버튼(`changeStatus`), 보드 드래그(`moveCard`, `expectFrom`으로 동시 변경 방지), "초안 만들기"가 모두 이걸 쓴다
  - `drafting`으로: 담당자가 비어 있으면 바꾼 사람, 초안이 없으면 `ensureDraft()` + `after(runDraft)`
  - `drafting → review`는 여기서 거절한다. `requestReview()`로만 된다(6.3)
- 보드 `/board` (`server/board.ts`, `components/board/BoardView.tsx`): 추천됨(신규·검토) / 초안 작성 / 리뷰 / 제출 완료. 카드에 초안 만드는 중·실패(`draftWork()`), 리뷰 카드에 "요청 N일째 · 기한 지남"(`reviewAge()`). 거르기 [전체]/[내 차례](`?mine=1`, 지금 차례인 사람에 내가 있음). xl 미만은 열 280 가로 스크롤. HTML5 드래그 → 낙관적 이동, 서버가 거절하면 원위치 + 토스트. 드래그 못 하는 사람용으로 카드마다 "옮기기" 메뉴. 놓을 수 없는 열은 드래그 중 표시 안 함
- 리뷰 코멘트 `ReviewComment`(섹션 단위, 해결/다시 열기, 본인 것만 삭제, 답글은 6.5). 양식 칸에도 단다. 양식 전체가 `<form>`이라 코멘트 입력은 `<form>` 없이 액션을 부른다. `Application.reviewers`는 마지막 차수의 리뷰어이고 따로 바꾸지 않는다
- 버전: 섹션마다 생성 시점 본문을 `DraftSection.aiContent`로 남겨 "AI 초안과 비교"(줄 단위 LCS, `lib/diff.ts`). 초안 전체 버전은 M4의 `Draft.version`(다시 만들면 새 버전)
- 내보내기 (`server/export/`): DOCX(`docx` 패키지, 맑은 고딕, `【확인 필요】`는 노란 형광, "- " 줄은 글머리), MD, PDF는 인쇄용 페이지 `/print/drafts/[id]` → 브라우저 "PDF로 저장"(서버에 Chromium 두지 않음). 확인 필요가 남아 있으면 메뉴에서 알려 준다

### 6.2 지원 현황 (M7-1·2·4)
- 다음 일정·단계 줄 계산은 `src/lib/tracking.ts`(순수, KST 달력 기준) 하나만 쓴다. 문구만 있는 일정에는 D-day가 없다
- 저장은 `src/server/tracking/store.ts`(파일은 `files.ts`)에서만 하고 모두 `companyId`로 제한한다. 제출 정보·단계·결과를 고칠 때는 `Application.trackingVersion`이 화면을 열었을 때와 같아야 하고, 먼저 올려서 행을 잠근다(거절하면 롤백). 메모는 버전을 보지 않는다
- `submittedAt`은 제출을 기록할 때만 정한다. 결과·취소를 되돌려도 제출일과 피드백은 남고 `resultAt`만 지운다. `transition()`은 `companyId`가 필수다
- 이미 낸 지원: 있는 공고는 `recordExisting()`, 없는 공고는 `recordNew()`가 `Announcement.recordOnly=true`로 만든다. 주소가 같은 공고가 있으면 거기에 기록하고, 직접 입력끼리는 공고명·기관·제출일이 모두 같을 때만 중복으로 본다(주소는 기관 홈페이지일 수 있음)
- `recordOnly`는 공고 목록·집계에서 빼고 제출 전으로 되돌릴 수 없다. `refreshMatches()`와 자동 점수는 `recordOnly`와 제출한 뒤의 공고(`TRACKED`)를 건너뛴다. 점수에 넣는 지원 기록은 제출일순이고, 결과를 기다리는 건의 피드백은 넣지 않는다
- 보드의 "제출 완료" 열은 `submittedAt`이 최근 60일인 것만 보여 준다(과거 지원을 넣어도 쏟아지지 않게)
- 결과 안내문(`origin=result_notice`)은 제출 파일과 같은 방법으로 올리고, 제출본·제출 서류·다시 낸 파일로는 다루지 않는다. `stepId`가 없으면 최종 결과. 모아 보기는 `/history/notices`(`listNotices()`). 받기 주소에 `?view=1`을 붙이면 이미지·PDF만 `inline`으로 연다(`viewType()`, 나머지는 늘 내려받기)
- 제출 파일 올리기: `startUpload()`(행 + 올릴 주소) → 브라우저가 PUT → `finishUpload()`(크기·SHA-256 확인 → `uploadedAt`, 두 번 불러도 안전). S3는 서명 주소(올리기 10분, 받기 60초)로 브라우저와 직접 주고받고 `x-amz-checksum-sha256`을 서명 헤더에 넣는다(Amplify 응답 5.72MB 제한). 로컬은 `/api/submission-files/[id]`의 PUT·GET. 버킷 CORS는 `AppBaseUrl`만 허용
- 받기 `/api/submission-files/[id]`: 같은 회사인지 확인한 뒤 S3면 302, 로컬이면 파일을 첨부로 보낸다. 키는 `submissions/<무작위>.<확장자>`이고 앱은 저장된 파일을 지우지 않는다
- 올리기·초안 사본(`keepDraftCopy()`)은 추가만 하므로 버전을 보지 않고 Application 행을 `FOR UPDATE`로 잠근다. 고치기·빼기·다시 넣기는 `edit()`으로 버전을 확인한다. 형식·크기·이전 파일 묶기는 `src/lib/submissionFiles.ts`(순수)
- 안내문에서 일정 찾기(M7-4): `findNoticeSchedule()`(같은 회사·상태를 먼저 확인) → `src/server/tracking/notice.ts`의 `extractSchedule()`(`schedule-extract.v1`, 날짜·시간은 원문 글자 그대로) → `toCandidates()`가 안내문에 있는 값만 남긴다. 날짜는 `src/lib/noticeDates.ts`의 `readDate()`·`readTime()`(순수)만 정한다. 고칠 단계(`stepId`)는 진행 전인 같은 종류가 하나로 정해질 때만, 찾을 때 한 번 정한다. 새 테이블은 없고 안내문과 후보는 저장하지 않는다
- 목록(2026-12-02): `listTracking(me, tab, q, now, year)`는 전부 읽은 뒤 메모리에서 연도(`trackingYear()`, 제출일의 KST 연도)·검색·탭으로 나눈다. "챙길 일정"·"날짜를 모르는 일정"(`isUndated()`)·연도별 건수(`yearSummaries()`)는 연도·탭과 상관없이 전체에서 계산한다
- 피드백과 회고 `/history/lessons`: `listLessons()`(결과가 나온 지원 중 `resultNote`·`lessonNote`가 있는 것). 사람이 읽는 화면 전용이고 초안·점수 프롬프트에는 넣지 않는다(APPLICATION-TRACKING 8절)
- 후보 저장: `components/tracking/NoticeSchedule.tsx`가 `mergeStep()`·`mergeDate()`(`src/lib/noticeSchedule.ts`)로 채운 창을 열고, 사람이 확인하면 기존 `saveTrackingStep`·`saveFinalResultDate`로 저장한다(입력 검사와 `trackingVersion` 확인이 그대로 적용된다)
- 지원 중(`applying`, `docs/briefs/applying.md`): 지원 현황의 "지원 중" 탭이 제출 전(`PRE_SUBMIT` = applying·drafting·review)을 같이 보여 준다(초안은 섹션 진행, 직접 신청은 준비할 것 진행). 읽기·시작·준비할 것·신청 정보는 `src/server/tracking/applying.ts`에서만. 준비할 것은 `RequiredDoc`(`assigneeId`·`readyAt`·`readyById`)을 그대로 쓰고, 공고에서 온 것이나 파일이 있는 것은 지우지 않고 `na`로 둔다. 없는 공고는 `recordOnly` 공고(externalId `applying:<해시>`)로 만든다. 제출은 기존 제출 창 → `transition()`이고 사유를 묻지 않는다(기록에 "직접 신청"). 진행 줄·큰 제목 계산은 `src/lib/applying.ts`

### 6.3 리뷰 한 바퀴 (M5 보완 1단계, `REVIEW-PROCESS.md`)
- 상태는 첫 요청부터 제출까지 `review` 하나다. 단계(리뷰어 정하기 / 새 초안 / 기다리는 중 / 고치는 중 / 제출할 수 있어요 / 리뷰어 다시 정하기)는 마지막 차수로 `src/lib/review.ts`의 `reviewPhase()`에서만 계산한다. DB에서 읽는 건 `src/server/reviewState.ts`이고 초안 화면·보드·홈·공고 상세가 같이 쓴다
- 요청, 리뷰어 더하기·빼기, 결과, 거절, 담당자는 `src/server/reviews.ts`에서만 바꾼다. 첫 요청은 차수·요청·담당자·상태·기록을 한 트랜잭션에 저장한다. 분류 전이나 관심에서 요청하면 기존 초안을 그대로 쓴다
- **잠금 순서는 지원 → 초안**(`lockApplication()` → `lockDraft()`). 본문을 바꾸는 저장(사람·AI)과 결과 저장이 같은 초안 행을 잠근다. 화면에서 본 내용의 해시(`contentHash()`)가 지금과 다르면 결과를 저장하지 않는다. 결과 창은 열었을 때의 해시를 쓰므로 바뀐 내용을 보고 다시 열어야 한다
- 답하지 않은 리뷰는 `review`를 벗어날 때 `setStatus()`가, 새 초안을 만들 때 `createDraft()`가 취소한다. Slack은 트랜잭션이 끝난 뒤 보낸다
- 제출: 단계가 "제출할 수 있어요"가 아니면 사유가 필수다. `submitFacts()`가 차수·승인·바뀐 곳·열린 코멘트·빈 칸 등을 세어 `ApplicationEvent.reason`에 남긴다. `drafting → submitted`도 사유가 있으면 된다
- 양식은 이 화면에서 고친 칸만 저장한다(숨은 칸 `o:<섹션 id>` = 화면을 열었을 때의 값). 저장하지 않은 내용이 있으면 리뷰를 요청할 수 없다(`components/review/Unsaved.tsx`)
- 차수가 없는 예전 리뷰 요청은 단계에 넣지 않고 지금처럼 완료·거절로 끝낸다

### 6.4 도움 요청과 내 차례 (M5 보완 2단계)
- 규칙은 `src/lib/requests.ts`의 `requestActionError()`(순수), 저장은 `src/server/requests.ts`. `updateRequest()`는 요청 행을 `FOR UPDATE`로 잠그고 상태와 `WorkRequestEvent`를 한 트랜잭션에 저장한 뒤 `request-update`를 보낸다
- 2단계 전에 끝난 요청은 기록이 없다. 다시 열 때 행에 남은 답(상태·`reply`·`respondedAt`)을 기록으로 먼저 옮긴다
- 작성 요청을 완료할 때 최신 초안의 그 칸이 비어 있으면 저장하지 않고 `confirm`을 돌려준다. 화면이 한 번 묻고 `confirmed`로 다시 부른다. 이전 버전의 칸은 묻지 않고, 새 요청은 최신 초안의 섹션만 받는다
- 요청 창은 양식 `<form>` 밖의 `HelpRequestProvider`가 그린다(폼이 겹치지 않고, 창의 입력이 저장하지 않은 내용으로 잡히지 않게)
- 내 차례 = 나에게 온 진행 중인 요청(리뷰 포함) + 내가 담당한 `review` 중 기다리는 중이 아닌 것. `myTurn()`과 배지 `myTurnCount()`가 같은 조건을 쓴다. 기다리는 일의 리뷰는 차수 하나로 묶는다. 담당한 초안은 공고 마감일을 기한으로 쓴다

### 6.5 다시 볼 때 (M5 보완 3단계)
- 바뀐 곳은 저장하지 않고 `reviewedContent`와 지금 내용을 비교한다(`src/lib/review.ts`의 `changedSince()`). 기준은 **내가 마지막으로 보낸 결과**(`lastReview()`)이고, 그때의 초안이 지금 초안일 때만 쓴다(`changedSinceReview()`). 처음 보거나 새 초안이면 전체를 보여 준다
- 승인 뒤 바뀐 곳은 승인한 사람들의 내용을 합친다(`changedSinceAny()`). 같은 곳은 **가장 먼저 승인한 내용**과 비교해야 바뀐 것이 모두 보인다
- 화면은 `components/review/Changes.tsx`. 주소를 바꾸거나 칸을 없애지 않고 `hidden`으로만 거른다(저장하지 않은 입력이 남게). 숨긴 칸으로 가는 `#sec-N` 링크를 누르면 전체를 펼친다. 비교는 `DiffView`(섹션·제출 전 확인)와 `BeforeAfter`(양식 칸). 결과를 보낼 때 확인하는 해시는 보기와 상관없이 초안 전체다
- 답글 `ReviewComment.parentId`는 한 단계만이고 해결은 첫 코멘트에만 한다. 열린 코멘트를 세거나 읽는 조회에는 `parentId: null`을 넣는다. 해결된 코멘트에는 답글을 달 수 없고, 답글이 달린 코멘트는 지울 수 없다. 답글 달기와 지우기는 그 코멘트를 `FOR UPDATE`로 잠근 뒤 확인한다

### 6.6 신청 사이트 자동 채우기 (크롬 확장, `docs/briefs/autofill-extension.md`)
- 로그인해야 보이는 온라인 신청서(예: KDB NextONE STEP 1~4)는 Kairos가 열 수 없다 → 사람이 연 화면에서 **크롬 확장**이 칸을 읽고 채운다. Kairos는 사이트에 로그인하지 않고, 확장은 저장·제출·다음 버튼을 누르지 않는다. 첨부 양식만 있는 공고는 그대로 `templateSource=fill`
- 확장 `extension/`(MV3, `activeTab`·`scripting`·`storage`): 아이콘을 누른 탭에만 `content.js`를 넣는다. 패널은 닫힌 Shadow DOM. 토큰은 백그라운드(`background.ts`)만 들고 API를 대신 부른다. 빌드 `scripts/build-extension.mjs`(esbuild → `extension/dist`, `--zip`이면 `public/downloads/kairos-extension.zip`, 웹 빌드가 같이 만든다). 확장 ID는 manifest `key`로 고정(`DEFAULT_EXTENSION_ID`)
- 연결: 패널 → `/login?next=/extension/connect` → 사람이 "연결" → `connectExtension()`이 `ExtensionToken`(`kx_…`, DB에는 sha256, 90일)을 만들어 `chrome.runtime.sendMessage`(externally_connectable)로 넘긴다. 화면에 토큰을 보이지 않는다. 회사 프로필 → "확장 프로그램" 탭에서 연결된 브라우저(끝 4자리)·연결 끊기
- API `/api/ext/{me,applications,plan,mappings,import}`: `withExtension()`이 출처(`chrome-extension://<ID>`, 다른 빌드는 `EXTENSION_ID`)와 Bearer 토큰을 확인하고 `companyId`로 제한한다. 401이면 확장이 연결을 지운다
- 칸 읽기 `src/lib/autofill/readFields.ts`(코드만, LLM 없음): 이름은 label[for] → 감싼 label → aria → 표 머리 칸 → dt → 앞 글자 → placeholder 순. 글자 수는 maxlength 또는 "(93/100)" 표시, 단위(억원·명), 보기, 같은 이름 select 연속은 연쇄 선택(`group`·`level`). 비밀번호·파일은 목록에만(값은 읽지 않음), "동의" 체크박스는 `agree`로 건너뛴다. 서버로는 값 없이 칸 모양만 보낸다
- 값 정하기 `src/lib/autofill/plan.ts`: 저장한 칸 연결(`WebFormMap`, 회사·사이트·칸 이름) → 규칙 사전(`profileKeys.ts`, 회사 프로필·회사 자료) → 같은 이름의 초안 칸 → 못 정한 칸만 LLM(`web-field-map.v1`, **대상 번호만** 고름). 형식은 `format.ts`(날짜·금액 단위·범위 보기·숫자). 값이 없거나 글자 수를 넘거나 보기가 없으면 `check`(넣지 않음). 이미 값이 있는 칸은 처음에 체크하지 않는다
- 넣기 `src/lib/autofill/fill.ts`: 네이티브 setter + input·change·blur(React·Vue 입력), 라디오·체크박스는 `click()`, 연쇄 선택은 앞 칸을 고른 뒤 같은 글자 보기가 생길 때까지(3초) 기다린다. 칸마다 되돌리기
- 초안 가져가기(`templateSource=web`): 패널의 "이 화면의 칸으로 초안 만들기" → `importWebForm()`(`src/server/drafting/webForm.ts`). 단계 이름마다 칸을 `DraftSection`으로(`field`에 `WebFieldMeta`), 회사 정보로 정해지는 칸은 바로 채우고(`generatedBy=profile`), 사람이 체크한 칸만 사이트 글을 가져간다(`human`). 나머지는 `generateSections()`가 짧은·고르는 칸은 `form-fill.v1`, 긴 칸은 `draft-section.v1`로. 웹 초안이 있고 리뷰 중이 아니면 같은 버전에 단계를 더하고, 아니면 새 버전. 파일 칸은 제출 서류(`RequiredDoc`)로. 화면은 `WebFormSheet`

## 7. 알림
- Slack Incoming Webhook (env `SLACK_WEBHOOK_URL`)
- 주간 다이제스트 포맷 (팀 요청: 링크·공고·마감만):
  ```
  이번 주에 챙길 공고 3개
  • <url|2027년 초기창업패키지> — 12.08 마감 (D-15) · 적합 92 · 초안 작성 중
  • <url|부산 SW기업 성장지원사업> — 11.28 마감 (D-5) · 리뷰 중
  • <url|2027년 AI 바우처 공급기업> — 12.19 마감 · 새 공고
  전체 보기: <앱 홈 URL>
  ```
- 마감 알림: 진행 중 공고(지원 중·초안 작성 중·리뷰 중) D-7/D-3/D-1, 하루 1회
- **M3 반영**: 진행 중 = 초안 작성 중·리뷰 중. 구간마다 한 번(`DeadlineAlert @@unique([applicationId, bucket])`), 놓친 날은 다음 구간으로. 다이제스트 대상은 홈 "이번 주에 챙길 공고"와 같은 조건이고, 접수 시작 전이면 "12.19 마감 · 12.01 접수 시작". 발송 기록은 `Notification`(성공 시에만 `dedupeKey`). 링크는 원문 공고, 없으면 앱 상세(`APP_BASE_URL`). 리뷰 알림(F6.3, `Notification.kind=review`): 요청은 차수마다 리뷰어를 모두 멘션한 메시지 한 개, 결과·거절은 담당자와 요청한 사람에게, 취소는 리뷰어에게 묶어서. 자기가 한 일은 자기에게 알리지 않고 코멘트는 알리지 않는다. 작업은 `review-round`·`review-response`(`WorkRequestEvent` id)·`review-canceled`. 도움 요청(`Notification.kind=request`)은 보낼 때 `work-request`, 완료·거절·취소·다시 열기는 `request-update`(`WorkRequestEvent` id)로 상대방 한 명에게 알린다. 새 작업 종류라 웹과 워커를 같이 배포한다
- **지원 일정 (M7-3)**: 매일 09:06 `notify-tracking` → `sendTrackingAlerts()`. 남은 일정은 `scheduleItems()`, 알릴 구간은 `trackingBucket()`(참석·할 일 7/3/1, 결과 발표 0 = 당일~2일 뒤 중 한 번, -3 = 3일 지남). 보낸 기록은 `TrackingAlert @@unique([applicationId, itemKey, date, bucket])`라서 날짜가 바뀌면 다시 알리고, 보내기에 실패하면 기록하지 않아 다음 실행에서 다시 본다. 참석자(같은 회사만)를 멘션하고 없으면 담당자. `recordOnly`도 알린다(`Notification.kind=tracking`, 링크는 `/history/[id]`). 다이제스트에는 D-7까지의 일정을 멘션 없이 더한다
- **요청 기한 (M5 보완 3단계)**: 매일 09:05 `notify-due` → `sendDueReminders()`. 진행 중인 도움 요청과 리뷰의 기한 하루 전·당일·하루 지남(`dueReminder()`)을 받는 사람별로 묶는다. 답할 수 없는 리뷰(리뷰 중이 아니거나 지난 차수·이전 초안)는 뺀다. `Notification.dedupeKey = request-due:<받는 사람>:<날짜>`라서 수동으로 보내도 하루 한 번이다. 사람·날짜별 DB 잠금(`pg_try_advisory_xact_lock`)을 잡고 다시 읽은 뒤 보낸다. 한 사람에게 실패해도 나머지는 보내고, 실패한 사람에게는 같은 날 다시 실행할 때 다시 보낸다(자동으로 다시 실행하지는 않는다). 워커 일정이라 워커를 배포해야 나간다

## 8. 디렉토리 구조 (제안)

```
/
├─ CLAUDE.md
├─ docs/                     PRD, ARCHITECTURE, DESIGN
├─ design/                   tokens.css, reference/*.html, source/*.dc.html
├─ fixtures/                 bizinfo/, kstartup/, forms/ (실제 응답·양식 샘플)
├─ prisma/schema.prisma
├─ src/
│  ├─ app/
│  │  ├─ (landing)/page.tsx            소개 페이지 `/` (로그인하면 proxy.ts가 /home으로)
│  │  ├─ (app)/home/page.tsx           홈 `/home` (B안)
│  │  ├─ (app)/announcements/page.tsx  전체 공고
│  │  ├─ (app)/announcements/[id]/     공고 상세
│  │  ├─ (app)/board/                  초안·리뷰 보드
│  │  ├─ (app)/applications/[id]/draft 초안 에디터
│  │  ├─ (app)/history/                지원 현황 (목록, new, [id])
│  │  ├─ (app)/company/                회사 프로필
│  │  └─ api/...
│  ├─ components/ui/          Button, Chip, ScoreBadge, TimelineBar, Card, Tabs, Sidebar ...
│  ├─ components/home/        FocusHeroCard, UrgentCard, NewMatchCard, AnnouncementRow
│  ├─ server/
│  │  ├─ sources/             bizinfo.ts, kstartup.ts, url.ts, normalize.ts, dedupe.ts
│  │  ├─ matching/            hardFilter.ts, score.ts
│  │  ├─ drafting/            parseForm.ts, templates/, generate.ts
│  │  ├─ notify/              slack.ts
│  │  ├─ prompts/             score.v2.ts, draft-section.v1.ts, url-extract.v1.ts
│  │  └─ jobs/                pg-boss 등록·핸들러
│  └─ lib/                    dday.ts, status.ts, format.ts
└─ worker.ts                  pg-boss 워커 엔트리
```

## 9. 환경 변수

- `ANTHROPIC_API_KEY`·`SLACK_WEBHOOK_URL`·`BIZINFO_API_KEY`·`DATA_GO_KR_SERVICE_KEY`는 화면(회사 프로필 → 연결 키)에서도 넣을 수 있다. DB `AppSecret`에 `AUTH_SECRET`에서 만든 키로 AES-256-GCM 암호화해 두고, `.env` 값이 있으면 그쪽이 먼저다 (`src/server/secrets.ts`)

```
DATABASE_URL=
AUTH_SECRET=
BIZINFO_API_KEY=
DATA_GO_KR_SERVICE_KEY=
ANTHROPIC_API_KEY=
LLM_MODEL_EXTRACT=
LLM_MODEL_SCORE=
LLM_MODEL_DRAFT=
SLACK_WEBHOOK_URL=
STORAGE_DRIVER=local|s3
S3_ENDPOINT= S3_BUCKET= S3_ACCESS_KEY= S3_SECRET_KEY=
APP_BASE_URL=
EXTENSION_ID=        # 선택: 기본 확장 ID 말고 다른 빌드(웹스토어 등)를 허용할 때, 쉼표로 여러 개
```

## 10. 마일스톤 (순서대로, 각 단계 끝에 동작 확인)

| # | 내용 | 완료 기준 |
|---|---|---|
| **M0** | 저장소 세팅: Next.js, Tailwind+토큰, Prisma+Postgres(docker), Auth.js(Google), 레이아웃(사이드바) | 로그인 후 빈 홈이 B안 사이드바·헤더와 같은 모양으로 뜬다 |
| **M1** | 회사 프로필·아이템 카드·제외 규칙 CRUD, 공고 모델, 기업마당·K-Startup 소싱 잡, URL 수동 추가 | `pnpm sync`로 실제 공고가 DB에 쌓이고 전체 공고 화면에 나온다. fixtures 기반 파서 테스트 통과 |
| **M2** | 하드필터 + LLM 점수, 홈 B안 완성(히어로·보조 카드·리스트·필터 탭), 공고 상세, 상태 변경 | 홈이 `design/reference/main-b.html`과 시각적으로 일치. 제외 사유가 보인다 |
| **M3** | Slack 주간 다이제스트, 마감 알림 | 월요일 09:00 다이제스트가 팀 채널에 온다(수동 트리거로 확인) |
| **M4** | 첨부 다운로드, 양식 파싱(성공률 측정 후 doc-worker 결정), 섹션별 초안, 확인 필요 표시, 제출 서류 체크리스트 | 실제 공고 1건으로 초안이 섹션별로 생성되고 `【확인 필요】`가 하이라이트된다 |
| **M5** | 보드(C안 참고), 초안 에디터, 리뷰 코멘트·리뷰어·버전, 내보내기(DOCX/PDF) | 팀원이 리뷰 코멘트를 달고 해결 처리, DOCX로 내보낼 수 있다. 보완 ① 요청 → 수정 요청 → 2차 승인 → 제출까지 이어진다 (`REVIEW-PROCESS.md`, ② 도움 요청의 기록·알림과 "내 차례" 수가 맞는다, ③ 다시 볼 때 바뀐 곳만 보이고 기한 알림은 사람마다 하루 한 번) |
| **M6** | 행사. ① 주소·안내문으로 추가, 목록·상세, 상태·참석자·참가 방식 ② 추천, Slack 보고·알림 ③ 기업마당 행사정보 API·부산창업포털 수집, 뉴스레터 행사 옮기기 | ① LIPS 안내문과 컴업 주소로 행사 2건을 저장하고, 안내에 없는 신청 마감은 확인 필요로 보인다. ② 가짜 웹훅으로 행사 알림이 구간마다 한 번만 가고, 검토 전 행사에 추천이 보인다 (2026-12-03 구현) ③ 기업마당 행사 소스로 가까운 지역·전국·온라인 행사만 중복 없이 들어오고, 뉴스레터 행사 줄이 행사로 간다 (2026-12-08 구현, 실제 API 응답 확인은 남음) |
| **M7** | 지원 현황. ① 현황과 일정 ② 제출 서류 ③ 알림 ④ 입력 줄이기 (`APPLICATION-TRACKING.md`). M6의 남은 단계보다 ①을 먼저 만든다 | ① 실제 지원 2건의 단계와 다음 일정이 맞게 보이고, 결과를 되돌려도 제출일이 그대로이며, 과거 등록이 점수 대기가 되지 않는다 |

## 11. 테스트
- 단위: 소스 파서(fixtures), 정규화·중복 제거, D-day 계산(KST 기준!), 하드필터, 상태 전이
- LLM: 응답 스키마 검증 실패 시 1회 재시도 후 오류 상태 저장. 프롬프트 변경 시 고정 공고 5건으로 점수 회귀 확인
- 날짜는 전부 `Asia/Seoul` 기준으로 계산하고 저장은 UTC
