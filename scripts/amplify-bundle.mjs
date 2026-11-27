// Amplify Hosting 배포 묶음 만들기: `NEXT_OUTPUT=standalone next build` 결과 → .amplify-hosting/
// Amplify의 Next.js 자동 지원은 15까지라, Next 16은 "배포 명세(deploy-manifest)"로 일반 Node 서버로 올린다
// https://docs.aws.amazon.com/amplify/latest/userguide/ssr-deployment-specification.html
//  - compute/default: standalone 서버 (node entry.js, 포트 3000)
//  - static/_next/static: 빌드된 정적 파일 (CDN)
// Amplify 콘솔의 환경 변수는 SSR 런타임에 전달되지 않는다 → 아래 RUNTIME_ENV만 골라 server-env.json으로 같이 묶는다
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const RUNTIME_ENV = [
  "DATABASE_URL",
  "AUTH_SECRET",
  "BACKGROUND_JOBS",
  "STORAGE_DRIVER",
  "S3_BUCKET",
  "S3_REGION",
  "S3_ENDPOINT",
  "APP_BASE_URL",
  // 화면의 "연결 키"로 넣어도 된다 (DB에 암호화). 환경 변수로 넣으면 이쪽이 먼저
  "ANTHROPIC_API_KEY",
  "SLACK_WEBHOOK_URL",
  "BIZINFO_API_KEY",
  "DATA_GO_KR_SERVICE_KEY",
  "LLM_MODEL_EXTRACT",
  "LLM_MODEL_SCORE",
  "LLM_MODEL_DRAFT",
  "SCORE_MAX_PER_RUN",
  "BOARD_MAX_PER_RUN",
];
const REQUIRED = ["DATABASE_URL", "AUTH_SECRET"];
// 없어도 빌드는 되지만 배포에서는 꼭 필요한 값 (서버리스: 디스크·응답 뒤 작업이 남지 않음)
const EXPECTED = { BACKGROUND_JOBS: "queue", STORAGE_DRIVER: "s3" };

const missing = REQUIRED.filter((k) => !process.env[k]?.trim());
const off = Object.entries(EXPECTED).filter(([k, v]) => process.env[k]?.trim() !== v).map(([k, v]) => `${k}=${v}`);
if (process.env.STORAGE_DRIVER?.trim() === "s3" && !process.env.S3_BUCKET?.trim()) off.push("S3_BUCKET");
if (off.length) console.warn(`[경고] Amplify 환경 변수를 확인해 주세요: ${off.join(", ")} (docs/DEPLOY.md 4번)`);
if (missing.length && !process.argv.includes("--allow-missing-env")) {
  console.error(`Amplify 콘솔 → 호스팅 → 환경 변수에 넣어 주세요: ${missing.join(", ")} (docs/DEPLOY.md 4번)`);
  process.exit(1);
}
// amplify.yml preBuild 첫 줄: 설치·마이그레이션 전에 환경 변수만 확인
if (process.argv.includes("--check-env")) {
  console.log("환경 변수 확인 완료");
  process.exit(0);
}

const OUT = ".amplify-hosting";
const standalone = ".next/standalone";
if (!existsSync(join(standalone, "server.js"))) {
  console.error("`.next/standalone/server.js`가 없어요. NEXT_OUTPUT=standalone으로 빌드했는지 확인해 주세요");
  process.exit(1);
}

rmSync(OUT, { recursive: true, force: true });
const compute = join(OUT, "compute/default");
const staticDir = join(OUT, "static");
mkdirSync(compute, { recursive: true });
mkdirSync(staticDir, { recursive: true });

// 심볼릭 링크는 따라가서 실제 파일로 (Amplify가 링크를 그대로 올리지 못할 수 있음)
// 트레이싱 제외로 대상이 빠진 링크(깨진 링크)는 건너뛴다
cpSync(standalone, compute, { recursive: true, dereference: true, filter: (src) => existsSync(src) });
// next build가 standalone에 .env*를 복사한다. 런타임 값은 server-env.json만 쓴다 (로컬에서 묶어도 로컬 비밀값이 섞이지 않게)
for (const f of readdirSync(compute)) if (f.startsWith(".env")) rmSync(join(compute, f));
cpSync(".next/static", join(staticDir, "_next/static"), { recursive: true });
if (existsSync("public")) cpSync("public", staticDir, { recursive: true });

const env = Object.fromEntries(RUNTIME_ENV.filter((k) => process.env[k]?.trim()).map((k) => [k, process.env[k]]));
writeFileSync(join(compute, "server-env.json"), JSON.stringify(env));
writeFileSync(
  join(compute, "entry.js"),
  `// Amplify 컴퓨트 진입점 (scripts/amplify-bundle.mjs가 만든다)
const env = require("./server-env.json");
for (const [k, v] of Object.entries(env)) if (process.env[k] === undefined) process.env[k] = v;
process.env.NODE_ENV = "production";
process.env.PORT = "3000";
process.env.HOSTNAME = "0.0.0.0";
require("./server.js");
`,
);

const nextVersion = JSON.parse(readFileSync("node_modules/next/package.json", "utf8")).version;
const routes = [
  { path: "/_next/static/*", target: { kind: "Static", cacheControl: "public, max-age=31536000, immutable" } },
  ...(existsSync("public") ? [{ path: "/*.*", target: { kind: "Static" }, fallback: { kind: "Compute", src: "default" } }] : []),
  { path: "/*", target: { kind: "Compute", src: "default" } },
];
const manifest = {
  version: 1,
  // "nextjs"로 적으면 Amplify가 자기 Next 어댑터(15까지)로 배포하려 든다 → 일반 Node 서버로 적는다
  framework: { name: "node-standalone", version: nextVersion },
  routes,
  computeResources: [{ name: "default", runtime: "nodejs22.x", entrypoint: "entry.js" }],
};
writeFileSync(join(OUT, "deploy-manifest.json"), JSON.stringify(manifest, null, 2));

console.log(`Amplify 묶음 완료: ${OUT} (Next ${nextVersion}, 런타임 환경 변수 ${Object.keys(env).join(", ") || "없음"})`);

// Amplify는 빌드가 끝난 뒤 빌드 폴더를 보고 Next.js 앱이면 배포 명세 대신 자기 어댑터를 요구한다
// ("framework looks wrong" / "required-server-files.json"). 묶음은 이미 만들었으니 빌드 폴더의 Next 흔적을 지운다
// amplify.yml에서만 쓴다 (로컬에서 돌리면 package.json·next.config.ts가 바뀐다)
if (process.argv.includes("--hide-next")) {
  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  for (const k of ["dependencies", "devDependencies"]) if (pkg[k]) delete pkg[k].next;
  for (const [k, v] of Object.entries(pkg.scripts ?? {})) if (/\bnext\b/.test(v)) delete pkg.scripts[k];
  writeFileSync("package.json", JSON.stringify(pkg, null, 2));
  for (const f of ["next.config.ts", "next.config.js", "next.config.mjs", ".next"]) rmSync(f, { recursive: true, force: true });
  console.log("빌드 폴더에서 Next 흔적을 지웠어요 (package.json의 next, next.config, .next)");
}
