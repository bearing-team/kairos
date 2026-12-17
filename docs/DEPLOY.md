# 배포 (AWS: Amplify Hosting + ECS Fargate + RDS PostgreSQL)

## 구성

| 리소스 | 하는 일 | 설정 |
| --- | --- | --- |
| Amplify Hosting | Next.js 화면·API (서버리스 컴퓨트) | `amplify.yml`, `scripts/amplify-bundle.mjs` |
| ECS Fargate `kairos-worker` | pg-boss 워커 1개: 일정 작업(소싱·점수·Slack) + 웹이 맡긴 응답 뒤 작업(초안·점수·게시판 확인·리뷰 요청) | `infra/aws/kairos.yml`, `Dockerfile.worker` |
| S3 버킷 | 공고 첨부·양식 파일(`attachments/`), 제출 파일(`attachments/submissions/`, 브라우저가 서명 주소로 직접 올리고 받음) | `infra/aws/kairos.yml` |
| RDS PostgreSQL 17 `kairos` (서울, db.t4g.micro) | DB | `infra/aws/kairos-db.yml` (스택 `kairos-db`) |
| GitHub Actions `worker` | main 푸시 → 워커 이미지 ECR → 서비스 재배포 | `.github/workflows/worker.yml` |

왜 이렇게 나눴나:
- Amplify의 Next.js 자동 지원은 15까지다. Next 16은 **배포 명세**(`hosting/.amplify-hosting/deploy-manifest.json`)로 standalone 서버를 일반 Node 컴퓨트(nodejs22.x, 포트 3000)에 올린다. 컴퓨트 묶음 220MB 제한, 실행 최대 15분, 쓸 수 있는 디스크는 `/tmp`(512MB)뿐
- 서버리스라 응답 뒤 작업(`after()`)이 보장되지 않고 계속 떠 있는 프로세스도 없다 → `BACKGROUND_JOBS=queue`로 pg-boss 큐에 넣고 Fargate 워커가 처리. 디스크가 남지 않으니 파일은 S3
- 비용 감: Fargate 0.5 vCPU/1GB 1개 상시 + 공인 IPv4 ≈ 월 $25 (ap-northeast-2), Amplify는 빌드 시간·요청량 기준(내부 툴이면 몇 달러). RDS db.t4g.micro + gp3 20GB + 공인 IPv4는 대략 월 $20 안팎 (정확한 값은 AWS 요금 계산기)
- DB는 원래 Neon(싱가포르)이었다. 2026-12-17 무료 사용량 초과로 접속이 막혀(워커·keep-warm이 DB를 계속 깨워 둠) 서울 RDS로 옮겼다. 데이터는 옮기지 못하고 새로 시작했다. Neon 프로젝트는 지우지 않았다

## 처음 한 번

리전은 서울(`ap-northeast-2`) 기준. AWS CLI가 대상 계정으로 로그인돼 있어야 한다.

### 1. DB (RDS)

Amplify SSR 컴퓨트는 VPC 밖에서 돌고 고정 IP가 없어서 DB를 인터넷에 연다(5432). 대신 TLS만 받고(PostgreSQL 15+ RDS 기본 `rds.force_ssl=1`), 앱은 RDS CA로 인증서를 확인한다(`src/server/dbSsl.ts`, CA는 `src/server/rdsCa.ts`). 비밀번호는 영문·숫자 24자 이상.

```bash
aws cloudformation create-stack --stack-name kairos-db --template-body file://infra/aws/kairos-db.yml --parameters ParameterKey=VpcId,ParameterValue=<vpc-id> 'ParameterKey=SubnetIds,ParameterValue="<subnet-a>,<subnet-b>"' ParameterKey=DbPassword,ParameterValue=<비밀번호>
```

주소는 `postgresql://kairos:<비밀번호>@<DbEndpoint>:5432/kairos` 하나를 `DATABASE_URL`·`DATABASE_URL_UNPOOLED` 둘 다에 쓴다(풀러 없음). **`sslmode`를 붙이지 않는다** — 붙이면 pg가 Node 기본 CA로 확인하다 실패한다. 마이그레이션(Prisma)은 TLS를 먼저 시도한다. 스택을 지워도 스냅숏을 남기고, 인스턴스는 삭제 보호가 켜져 있다

### 2. 비밀값을 SSM에 (워커용)

`AUTH_SECRET`은 `openssl rand -base64 32`. **한 번 정하면 바꾸지 않는다** (화면에서 넣은 연결 키가 이 값으로 암호화됨). 웹(Amplify)에도 같은 값을 넣는다.

```bash
aws ssm put-parameter --name /kairos/DATABASE_URL --type SecureString --value '<DB 주소>'
```
```bash
aws ssm put-parameter --name /kairos/DATABASE_URL_UNPOOLED --type SecureString --value '<DB 주소>'
```
```bash
aws ssm put-parameter --name /kairos/AUTH_SECRET --type SecureString --value '<AUTH_SECRET>'
```

### 3. AWS 리소스 (CloudFormation)

기본 VPC의 퍼블릭 서브넷이면 충분하다 (워커는 들어오는 연결 없이 공인 IP로 나가기만 함). 처음엔 `WorkerDesiredCount=0`(이미지가 아직 없음).

```bash
aws cloudformation deploy --stack-name kairos --template-file infra/aws/kairos.yml --capabilities CAPABILITY_IAM --parameter-overrides VpcId=<vpc-id> SubnetIds=<subnet-a>,<subnet-b> WorkerDesiredCount=0
```
```bash
aws cloudformation describe-stacks --stack-name kairos --query "Stacks[0].Outputs" --output table
```

출력: `FilesBucketName`, `AmplifyComputeRoleArn`, `WorkerRepositoryUri`, `GitHubDeployRoleArn`.
계정에 GitHub OIDC 공급자가 이미 있으면 `CreateGitHubOidcProvider=false`를 같이 넘긴다.

### 4. Amplify 앱

1. Amplify 콘솔 → 새 앱 → GitHub `blast-dev-team/kairos`, 브랜치 `main`. 빌드 설정은 저장소의 `amplify.yml`을 그대로 쓴다
2. **앱 설정 → IAM roles → Compute role**에 `AmplifyComputeRoleArn` 역할을 고른다 (S3 접근)
3. **환경 변수** (빌드 때 `server-env.json`으로 묶여 런타임에 들어간다. 목록은 `scripts/amplify-bundle.mjs`의 `RUNTIME_ENV`)

   | 이름 | 값 |
   | --- | --- |
   | `DATABASE_URL` | DB 주소 (1번) |
   | `DATABASE_URL_UNPOOLED` | 같은 DB 주소 (빌드 때 마이그레이션에만 쓰고 묶지 않음) |
   | `AUTH_SECRET` | 2번과 같은 값 |
   | `BACKGROUND_JOBS` | `queue` |
   | `STORAGE_DRIVER` | `s3` |
   | `S3_BUCKET` | `FilesBucketName` |
   | `S3_REGION` | `ap-northeast-2` |
   | `AMPLIFY_MONOREPO_APP_ROOT` | `hosting` (아래 "빌드에서 하는 일" 참고) |
   | `APP_BASE_URL` | Amplify 도메인 (예 `https://main.xxxx.amplifyapp.com`) — 첫 배포 뒤 알 수 있으니 그때 넣고 다시 배포 |

   Amplify는 `AWS_`로 시작하는 이름을 못 쓰게 해서 `S3_REGION`을 따로 둔다.
4. **접근 제어(Access control)를 켠다(권장).** 앱 로그인은 있지만, 소속 회사 이름만 알면 누구나 가입할 수 있다. 앱 설정 → Access control → 브랜치 `main`에 사용자 이름·비밀번호를 걸고 팀에만 공유한다
5. 배포가 끝나면 도메인으로 들어가 본다 (`/api/health` → `{"ok":true}`)

빌드에서 하는 일: 환경 변수 확인 → Node 22 → `pnpm install`(hoisted) → `pnpm db:deploy`(마이그레이션 + 회사가 없을 때만 시드) → `NEXT_OUTPUT=standalone pnpm build` → `node scripts/amplify-bundle.mjs`(결과는 `hosting/.amplify-hosting`).

Amplify는 앱 루트의 `package.json`에 `next`가 있으면 배포 명세 대신 자기 Next 어댑터(15까지)를 요구한다 (`Can't find required-server-files.json`, `your app's framework looks wrong`). 그래서
- **앱 루트를 `hosting/`으로 둔다**: 환경 변수 `AMPLIFY_MONOREPO_APP_ROOT` = `hosting` (amplify.yml의 `appRoot`와 같아야 함). `hosting/package.json`에는 의존성이 없고, 빌드 명령은 저장소 루트로 옮겨서 돈다
- 브랜치 프레임워크는 `Web` (CloudShell): `aws amplify update-branch --app-id <앱 ID> --branch-name main --framework "Web"`

### 5. 워커 이미지 올리고 켜기

GitHub 저장소 Settings → Secrets and variables → Actions → **Variables**:
- `AWS_REGION` = `ap-northeast-2`
- `AWS_WORKER_DEPLOY_ROLE_ARN` = `GitHubDeployRoleArn`

Actions 탭에서 `worker` 워크플로를 한 번 수동 실행(workflow_dispatch)해 이미지를 올린 뒤, 서비스를 1개로 켠다.

```bash
aws cloudformation deploy --stack-name kairos --template-file infra/aws/kairos.yml --capabilities CAPABILITY_IAM --parameter-overrides WorkerDesiredCount=1 AppBaseUrl=https://main.xxxx.amplifyapp.com
```

`VpcId`·`SubnetIds`는 앞서 넣은 값이 유지된다 (`--parameter-overrides`에 없으면 이전 값).
`AppBaseUrl`은 끝에 `/` 없이 사람들이 실제로 여는 주소와 똑같이 넣는다. 제출 파일 업로드를 허용하는 주소(버킷 CORS)로도 쓰여서, 비었거나 다르면 업로드만 실패한다.

로그에 `워커 시작: …`이 보이면 된다.

```bash
aws logs tail /kairos/worker --follow
```

## 넣지 않는 것

- `ANTHROPIC_API_KEY`, `SLACK_WEBHOOK_URL`, `BIZINFO_API_KEY`, `DATA_GO_KR_SERVICE_KEY` — 앱의 회사 프로필 → "연결 키"에서 넣는다 (DB에 암호화, 웹·워커가 같이 읽음). 환경 변수로 넣어도 되고 그러면 그쪽이 먼저. Amplify에 넣으면 웹 묶음에 들어가고, 워커에는 따로 넣어야 하니 화면으로 넣는 쪽이 간단하다
- `STORAGE_DIR`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` — 역할로 접근한다

## 이후

- `main`에 푸시하면 Amplify가 웹을, GitHub Actions가 워커를 다시 배포한다. 마이그레이션은 Amplify 빌드에서 돈다 (워커가 먼저 뜨면 잠깐 옛 스키마를 볼 수 있다. 스키마를 크게 바꿀 땐 웹 배포가 끝난 뒤 워커 워크플로를 다시 돌린다)
- 웹은 한동안 요청이 없으면 꺼져서 다음 첫 접속이 약 4초 걸린다. 워커가 2분마다 `AppBaseUrl`의 `/api/health`를 불러 켜 둔다(워커 로그의 `[keep-warm]`). 서버 하나만 켜 두므로 동시 접속·새 배포 직후에는 여전히 느릴 수 있다
- Amplify 환경 변수를 바꾸면 **다시 배포해야** 반영된다 (빌드 때 묶임)
- 런타임에 쓰는 환경 변수를 새로 만들면 `scripts/amplify-bundle.mjs`의 `RUNTIME_ENV`와 `infra/aws/kairos.yml`의 작업 정의에도 추가
- 컴퓨트 묶음 크기는 빌드 로그의 `Amplify 묶음 완료` 줄 근처에서 확인 (220MB 제한, 지금 약 55MB)

## 제출 파일 (M7 2단계)

Amplify는 서버가 보내는 응답을 [5.72MB까지만 지원한다](https://docs.aws.amazon.com/amplify/latest/userguide/troubleshooting-SSR.html)(요청 크기 제한은 문서에서 찾지 못함). 그래서 S3일 때는 서버가 짧게 쓰는 서명 주소만 만들고 브라우저가 S3와 직접 주고받는다. 새 환경 변수와 IAM 권한은 필요 없다(기존 `attachments/*` 읽기·쓰기).

1. **웹을 배포하기 전에 스택부터 업데이트한다.** 버킷 CORS가 없으면 업로드가 안 된다. 워커가 켜져 있으면 `WorkerDesiredCount`는 이전 값(1)이 유지된다

   ```bash
   aws cloudformation deploy --stack-name kairos --template-file infra/aws/kairos.yml --capabilities CAPABILITY_IAM --parameter-overrides AppBaseUrl=https://main.xxxx.amplifyapp.com
   ```
2. 웹을 배포한 뒤 6MB가 넘는 PDF와 HWP를 하나씩 올렸다가 받아서, 원본과 해시가 같은지 본다 (`shasum -a 256 <파일>`)
3. 올리기가 실패하면 브라우저 콘솔을 본다. CORS 오류면 `AppBaseUrl`, 403이면 컴퓨트 역할을 확인한다

올리다 만 파일과 목록에서 뺀 파일은 S3에 남는다 (앱에는 삭제 권한이 없다).

## 문서 관리 (전자서명·전자 직인)

서명·도장 이미지(`attachments/sign-marks/`)와 날인할 PDF·날인 결과(`attachments/sign-docs/`)도 제출 파일과 같은 버킷·같은 방식이다. 새 환경 변수·IAM 권한은 없다.

- **버킷 CORS에 GET이 추가됐다**(`infra/aws/kairos.yml`). 날인 화면이 PDF를 `fetch`로 읽어(서명 주소로 리다이렉트) 브라우저에서 그리기 때문이다. 웹을 배포하기 전에 위와 같은 `aws cloudformation deploy`로 스택을 업데이트한다. 안 하면 날인 화면에 "PDF를 열지 못했어요"가 뜬다
- 확인: 배포 주소에서 PDF를 올려 날인 화면에 페이지가 그려지는지, 날인한 뒤 "PDF 받기"로 받은 파일에 도장이 찍혀 있는지 본다

## 크롬 확장 (신청 사이트 자동 채우기)

- `pnpm build`가 확장 zip(`public/downloads/kairos-extension.zip`)을 같이 만들어 웹에 올린다. 사람은 회사 프로필 → "확장 프로그램" 탭에서 받아 `chrome://extensions` → 개발자 모드 → "압축해제된 확장 프로그램 로드"로 설치한다
- 확장이 부를 수 있는 Kairos 주소는 `extension/manifest.json`의 `host_permissions`·`externally_connectable`이다(배포 주소 + `localhost:3000`). 배포 주소가 바뀌면 둘 다 고치고 `version`을 올린다
- 확장 ID는 manifest `key`로 고정이라 환경 변수가 필요 없다. 크롬 웹스토어 등 다른 빌드를 쓰면 그 ID를 `EXTENSION_ID`(쉼표로 여러 개)에 넣는다. 웹스토어 개발자 등록은 유료라 따로 정한다

## 주의

- Amplify 환경 변수는 배포 묶음(`server-env.json`)에 평문으로 들어간다 (AWS 문서도 비밀값은 권하지 않음). 이 묶음은 이 AWS 계정의 Amplify 권한이 있는 사람만 볼 수 있다. 더 조이려면 SSR 컴퓨트 역할로 SSM을 읽게 바꾼다
- Amplify 공식 지원 밖(Next 16 + 배포 명세)이라 ISR·이미지 최적화·스트리밍은 쓰지 않는다. 지금 앱은 `next/image`를 안 쓰고, 화면은 요청마다 렌더링해서 문제없다. Suspense 스트리밍은 한 번에 내려온다
