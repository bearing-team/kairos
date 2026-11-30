import type { Metadata } from "next";
import { FlowDiagram } from "@/components/landing/FlowDiagram";
import { LandingCta } from "@/components/landing/LandingCta";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { LandingHero } from "@/components/landing/LandingHero";
import { LandingNav } from "@/components/landing/LandingNav";
import { ProblemCards } from "@/components/landing/ProblemCards";
import { SourceStrip } from "@/components/landing/SourceStrip";
import { Steps } from "@/components/landing/Steps";
import "./landing.css";

const title = "Kairos — 맞는 지원사업을 자동으로 찾아드려요";
const description =
  "매일 들어오는 정부지원사업 공고를 우리 회사 정보와 비교해 점수를 매기고, 진행할 공고는 사업계획서 초안까지 만들어 둬요.";

// TODO(landing): 공유용 이미지(og:image)가 정해지면 추가한다
export const metadata: Metadata = {
  title,
  description,
  openGraph: { title, description, type: "website", locale: "ko_KR", siteName: "Kairos" },
};

/** 소개 페이지. 로그인한 사용자는 src/proxy.ts가 이 화면을 그리기 전에 홈으로 보낸다 */
export default function LandingPage() {
  return (
    <div className="landing relative min-h-dvh">
      <LandingNav />
      <main>
        {/* 이 화면의 유일한 그라데이션. 위쪽 여백은 LandingNav 높이 */}
        <section className="bg-linear-to-b/srgb from-landing-hero-from to-landing-bg pt-[84px]">
          <LandingHero>
            <FlowDiagram />
          </LandingHero>
          <SourceStrip />
        </section>
        <ProblemCards />
        <Steps />
        <LandingCta />
      </main>
      <LandingFooter />
    </div>
  );
}
