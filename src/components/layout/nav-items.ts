import { BriefcaseBusiness, CalendarDays, Clock3, FileText, House, Inbox, List, Rss, Stamp, Star, type LucideIcon } from "lucide-react";
import { HOME_PATH } from "@/lib/routes";

export type NavItem = {
  href: string;
  label: string;
  shortLabel: string; // 모바일 하단 탭바용
  icon: LucideIcon;
  inTabBar: boolean;
  /** 사이드바 묶음: 정보(공고·행사 보기) / 작업(지원 준비·진행) / 관리(가끔 바꾸는 설정) */
  group: "info" | "work" | "manage";
};

/** 관심 공고 = 지원할지 정하는 화면 (docs/plans/interested.md). 전체 공고의 "관심" 상태 탭은 필터로 따로 남는다 */
export const INTERESTED_HREF = "/interested";

export const NAV_ITEMS: NavItem[] = [
  { href: HOME_PATH, label: "홈", shortLabel: "홈", icon: House, inTabBar: true, group: "info" },
  { href: "/announcements", label: "전체 공고", shortLabel: "공고", icon: List, inTabBar: true, group: "info" },
  { href: INTERESTED_HREF, label: "관심 공고", shortLabel: "관심", icon: Star, inTabBar: false, group: "info" },
  { href: "/events", label: "행사", shortLabel: "행사", icon: CalendarDays, inTabBar: true, group: "info" },
  { href: "/board", label: "초안·리뷰", shortLabel: "보드", icon: FileText, inTabBar: true, group: "work" },
  { href: "/requests", label: "요청", shortLabel: "요청", icon: Inbox, inTabBar: true, group: "work" },
  { href: "/history", label: "지원 현황", shortLabel: "현황", icon: Clock3, inTabBar: false, group: "work" },
  { href: "/documents", label: "문서 관리", shortLabel: "문서", icon: Stamp, inTabBar: false, group: "work" },
  { href: "/announcements/sources", label: "공고 소스", shortLabel: "소스", icon: Rss, inTabBar: false, group: "manage" },
  { href: "/company", label: "회사 프로필", shortLabel: "프로필", icon: BriefcaseBusiness, inTabBar: true, group: "manage" },
];

function matches(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * 경로로만 가른다. 여러 메뉴가 맞으면 가장 긴 주소 하나만 활성
 * (/announcements/sources는 "공고 소스"만, 전체 공고는 아님). _status는 예전 호출과 맞추려고 남겨 둔 인자
 */
export function isActive(pathname: string, href: string, _status?: string | null) {
  if (!matches(pathname, href)) return false;
  return !NAV_ITEMS.some((i) => i.href.length > href.length && matches(pathname, i.href));
}
