import { BriefcaseBusiness, CalendarDays, Clock3, FileText, House, Inbox, List, Star, type LucideIcon } from "lucide-react";
import { HOME_PATH } from "@/lib/routes";

export type NavItem = {
  href: string;
  label: string;
  shortLabel: string; // 모바일 하단 탭바용
  icon: LucideIcon;
  inTabBar: boolean;
};

/** 관심 공고 = 공고 목록의 관심 탭 (따로 화면을 두지 않는다) */
export const INTERESTED_HREF = "/announcements?status=interested";

export const NAV_ITEMS: NavItem[] = [
  { href: HOME_PATH, label: "홈", shortLabel: "홈", icon: House, inTabBar: true },
  { href: "/announcements", label: "전체 공고", shortLabel: "공고", icon: List, inTabBar: true },
  { href: INTERESTED_HREF, label: "관심 공고", shortLabel: "관심", icon: Star, inTabBar: false },
  { href: "/events", label: "행사", shortLabel: "행사", icon: CalendarDays, inTabBar: true },
  { href: "/board", label: "초안·리뷰", shortLabel: "보드", icon: FileText, inTabBar: true },
  { href: "/requests", label: "요청", shortLabel: "요청", icon: Inbox, inTabBar: true },
  { href: "/history", label: "지원 현황", shortLabel: "현황", icon: Clock3, inTabBar: false },
  { href: "/company", label: "회사 프로필", shortLabel: "프로필", icon: BriefcaseBusiness, inTabBar: true },
];

/** status는 현재 주소의 ?status= (관심 공고와 전체 공고를 가르는 데만 쓴다) */
export function isActive(pathname: string, href: string, status?: string | null) {
  if (href === INTERESTED_HREF) return pathname === "/announcements" && status === "interested";
  if (href === "/announcements" && pathname === href && status === "interested") return false;
  return pathname === href || pathname.startsWith(`${href}/`);
}
