import { interestedCount, reviewWaitingCount } from "@/server/matches";
import { myTurnCount } from "@/server/requests";
import { requireUser } from "@/server/session";
import { SidebarNav } from "./SidebarNav";
import { MobileTabBar } from "./MobileTabBar";
import { INTERESTED_HREF } from "./nav-items";

/** 사이드바 카운트 배지: 관심 공고 수, 초안·리뷰 = 리뷰 대기 수, 요청 = 요청 화면의 "내 차례" 수 (DESIGN.md Sidebar) */
export async function SidebarNavWithCounts() {
  const me = await requireUser();
  const [review, interested, requests] = await Promise.all([reviewWaitingCount(), interestedCount(), myTurnCount(me)]);
  return <SidebarNav counts={{ "/board": review, [INTERESTED_HREF]: interested, "/requests": requests }} />;
}

/** 하단 탭바(<768)의 요청 숫자. 사이드바 배지와 같은 myTurnCount() */
export async function MobileTabBarWithCounts() {
  const me = await requireUser();
  return <MobileTabBar counts={{ "/requests": await myTurnCount(me) }} />;
}
