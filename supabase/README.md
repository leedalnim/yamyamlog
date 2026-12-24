# Supabase 설정 순서

> **SQL Editor의 탭 내용은 Save를 안 누르면 사라진다.**
> 하지만 Run 한 결과(테이블·함수)는 DB에 영구히 남는다 — 다시 실행할 필요 없다.
> 헷갈리면 `00-verify.sql` 을 돌려서 지금 상태를 확인하면 된다.


SQL Editor에 파일 내용을 붙여넣고 Run. **번호 순서대로** 실행해야 한다.

| 파일 | 내용 | 상태 |
| --- | --- | --- |
| `01-tables.sql` | 기본 테이블 (households / cats / snacks) | ✅ 실행 완료 |
| `02-sync.sql` | 가구 코드·구성원·RLS 접근 규칙 | ✅ 실행 완료 |
| `03-short-code.sql` | 우리집 코드 4자리 숫자 + 무차별 대입 차단 | ✅ 실행 완료 |
| `04-favorite.sql` | 즐겨찾기 컬럼 | ✅ 실행 완료 |
| `05-discontinued.sql` | 단종 표시 컬럼 | ✅ 실행 완료 |
| `06-photos.sql` | 사진 보관함(Storage) + 접근 규칙 | ✅ 실행 완료 (버킷 1 · 규칙 4 확인) |
| `07-code-match.sql` | 코드를 글자 전체로 맞춰보기 | ✅ 실행 완료 ('글자 전체' 확인) |
| `08-reset-attempts.sql` | 쌓인 참여 실패 기록 지우기 | — 필요할 때만 (지금은 불필요) |
| `09-birthday.sql` | 냥이 생년월일 컬럼 | ✅ 실행 완료 (birthday date 확인) |
| `10-cat-photo.sql` | 냥이 사진 위치 컬럼 | ✅ 실행 완료 (photo_path 확인) |

## 지금 남은 것

없다. 앱이 쓰는 테이블·컬럼·사진 보관함·코드 비교가 모두 서버에 있다.
헷갈리면 `00-verify.sql` 을 돌려서 지금 상태를 눈으로 확인하면 된다.

## 이름으로 사진 찾기 (서버 함수 `photo-search`)

새 기록·기록 수정에서 제품 이름으로 **네이버 이미지 검색(NAVER API HUB)** 을 해서
사진을 고른다. 네이버 열쇠는 앱에 넣으면 누구나 볼 수 있으므로, 서버 함수가 열쇠를
들고 대신 검색한다. (2026-10 다음(카카오) 이미지 검색에서 바꿈 — 국내 간식 사진이 너무 적었다)

1. **네이버 열쇠** — 네이버 클라우드 콘솔 → NAVER API HUB → Application 등록 →
   '이미지 (NAVER Search Image API)' 선택 → Client ID / Client Secret ✅ 받음
   - 2026-10 현재 한시적 무료(검색 카테고리 월 77만 5천 건). 유료 전환 시 사전 공지
   - 2027-01-25 부터: 하루 5,000번 · 초당 20번 · 한 번에 20장 · 모두 200장까지 (함수는 맞춰 둠)
2. **Supabase 비밀 값** — Edge Functions → Secrets
   - `NAVER_HUB_ID` = Client ID, `NAVER_HUB_SECRET` = Client Secret ✅ 넣음
   - 예전 `KAKAO_REST_KEY` 는 이제 안 쓴다 (지워도 된다)
3. **함수 올리기** — Edge Functions → `photo-search` → Code
   - 내용: `functions/photo-search/index.ts` 전체를 붙여넣고 Deploy
4. **JWT 확인 끄기** — 함수 `photo-search` → Details → *Verify JWT* 끔
   - 함수가 안에서 직접 '우리 앱으로 로그인한 기기인지' 확인한다

함수 코드를 고치면 3번을 다시 하면 된다. 확인은 GitHub Actions 의
'Check photo search' 를 손으로 돌린다.

## 참여가 안 될 때

코드를 넣어도 참여가 안 되면 순서대로 확인한다.

1. **`08-reset-attempts.sql`** — 한 시간에 10번 실패하면 코드가 맞아도 막힌다.
   코드가 잘려서 가던 시기에 여러 번 시도했다면 여기에 걸려 있을 수 있다.
2. **`07-code-match.sql`** — 코드를 글자 전체로 맞춰보게 한다.
3. 화면에 뜨는 문구를 본다. '그런 코드가 없어요'(코드 문제)와
   '지금 서버에 연결할 수 없어요'(네트워크 문제)는 원인이 전혀 다르다.

사진 경로는 `<우리집 id>/<사진 id>.jpg` 라서, 맨 앞 폴더만 확인하면
남의 집 사진에는 손도 못 대게 된다.

## 대시보드에서 한 설정 (SQL 아님)

- Authentication → Sign In / Providers → **Allow anonymous sign-ins: 켬** ✅
- 캡차는 켜지 않음 (개인 앱이라 불필요, 나중에 필요하면 켠다)

## 사진은 얼마나 들어가나

무료 플랜 저장 용량 1GB. 사진은 올리기 전에 긴 변 1280px · 품질 82% 로
줄여서 넣으므로 한 장에 보통 100~300KB다. 넉넉잡아 **3,000장 이상** 들어간다.
기록을 지우면 서버에 있던 사진도 다음 동기화 때 같이 치워진다.
