export type AuthMode = "login" | "signup";

/** 로그인·회원가입 화면의 제목과 설명. before·strong·after는 왼쪽 큰 글자(strong에 밑줄) */
export const AUTH_COPY: Record<AuthMode, { title: string; before: string; strong: string; after: string; lead: string }> = {
  login: {
    title: "로그인",
    before: "이번 주에 챙길",
    strong: "공고부터",
    after: " 확인해요",
    lead: "로그인하면 이번 주에 챙길 공고와 나에게 온 요청을 바로 볼 수 있어요.",
  },
  signup: {
    title: "회원가입",
    before: "지원사업 준비,",
    strong: "팀과 함께",
    after: " 시작해요",
    lead: "소속 회사를 넣으면 같은 회사 구성원과 초안을 나눠 쓰고 서로 요청을 보낼 수 있어요.",
  },
};
