# 기업마당 행사정보 API — 확인된 명세

- 확인일: 2026-12-08, 출처: https://www.bizinfo.go.kr/apiDetail.do?id=bizinfoEventApi (사이트 > 활용정보 > 정책정보 개방 > 행사정보 API. 상세 페이지 수정일 2025.09.08, 목록 페이지에는 2025.11.14)
- 설명: "중소기업이 참여 가능한 교육, 세미나, 전시회 정보 제공"
- URL: `https://www.bizinfo.go.kr/uss/rss/bizinfoEventApi.do`, **GET**, JSON/XML
- 인증키: 파라미터 설명은 "기업마당에서 발급받은 서비스 인증키". 지원사업정보 API와 같은 "API 사용 신청" 폼이 붙어 있지만, 같은 키로 두 API를 쓸 수 있는지는 페이지에 없다 → 코드는 `BIZINFO_API_KEY`를 쓰고, 실제 호출로 확인한다
- 제공 범위: 마감된 행사를 빼는지 페이지에 없다. 목록 페이지의 "마감되지 않은 공고에 한하여 제공"은 공고 기준 문구라 행사에 그대로 적용하지 않는다 → 코드에서 끝난 행사·접수가 끝난 행사를 거른다

## 요청 파라미터 (지원사업 API와 같음)
| 이름 | 필수 | 설명 |
|---|---|---|
| crtfcKey | Y | 서비스 인증키 |
| dataType | N | `rss`(XML) / `json` |
| searchCnt | N | 조회건수. 0 또는 없음 = 전체 |
| searchLclasId | N | 분야: 01 금융, 02 기술, 03 인력, 04 수출, 05 내수, 06 창업, 07 경영, 09 기타 |
| hashtags | N | 쉼표로 여러 개. 분야명, 지역명(서울, 부산, 대구, 인천, 전남광주, 대전, 울산, 세종, 경기, 강원, 충북, 충남, 전북, 경북, 경남, 제주) |
| pageUnit | N | 한 페이지 개수 |
| pageIndex | N | 페이지 번호 |

## 응답 항목 (명세 표, item 기준)
| 필드 | 뜻 | 예시 |
|---|---|---|
| seq | 행사정보 ID | EVEN_000000000058642 |
| title | 제목 | [전국] 2022년 4월 (예비)사회적기업 상시설명회 개최 안내 |
| areaNm | 지역 | 전국 |
| eventType | 행사유형 | 사업설명회 |
| description | 행사정보 내용 | |
| originOrg | 출처기관 | 커뮤니티와 경제 |
| rceptPd | 접수기간 | `2022-03-16 ~ 2022-04-13` |
| originUrl | 출처URL | |
| eventPeriod | 행사기간 | `20220413 ~ 20220413` |
| inqireCo | 조회수 | |
| lcategory | 지원분야 대분류명 | `경영@창업` |
| bizinfoUrl | 기업마당URL | `https://www.bizinfo.go.kr/web/lay1/bbs/S1T122C127/AX/210/view.do?eventInfoId=…` |
| registDe | 등록일자 | `20220316` |
| flpthNm / fileNm | 파일 경로 / 이름 | 포스터 이미지 |
| printFlpthNm / printFileNm | 본문출력파일 경로 / 이름 | 공고문·참가신청서 HWP |
| hashTags | 해시태그 | `2022,금융,충북,대전,중소벤처기업부` |
| totCnt | 전체건수 | |
| eventInfoId, nttNm, eventInfoTyNm, nttCn, originEngnNm, originUrlAdres, BeginEndDe, pldirSportRealmLclasCodeNm | 위 항목과 같은 값의 다른 이름 (명세에서 "필수 아님") | |

- **장소 칸, 신청 링크 칸이 없다.** 장소는 비우고 확인할 점으로 남긴다. 신청 링크는 출처 URL(`originUrl`)을 쓴다
- 행사기간은 `YYYYMMDD ~ YYYYMMDD`, 접수기간은 `YYYY-MM-DD ~ YYYY-MM-DD` (형식이 다르다)

## 아직 확인 못 한 것 (실제 응답으로)
- 같은 `BIZINFO_API_KEY`로 되는지 (2026-12-08 로컬에 키가 없어 부르지 못함)
- JSON 최상위 모양 (배열인지, 어느 키 아래인지). 파서는 `seq`나 `eventInfoId`를 가진 객체 배열을 찾는다
- 끝난 행사가 섞이는지, 전체 건수
- → `pnpm sync:probe`가 키가 있으면 `fixtures/events/bizinfo-live-YYYYMMDD.json`으로 저장한다. 받으면 이 절을 고치고 파서를 좁힌다

## 코드
- 파싱·거르기: `src/server/events/bizinfoEvents.ts` (테스트 `fixtures/events/bizinfo-spec-sample.json` — 명세 예시 값으로 만든 샘플, 실제 응답 아님)
- 저장: 행사 소스 `EventSource.kind = bizinfo_api` → `src/server/events/sources.ts`의 `checkEventSource()`
