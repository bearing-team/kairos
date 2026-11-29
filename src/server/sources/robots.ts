// robots.txt 확인: 목록에서 여러 페이지를 자동으로 열 때만 쓴다 (사람이 한 건씩 넣은 주소는 검사하지 않는다)
import { assertPublicHost } from "./fetchPage";

const AGENT = "kairos";
const TTL_MS = 10 * 60_000;
const cache = new Map<string, { at: number; text: string }>();

type Rule = { allow: boolean; path: string };

function rulesFor(text: string): Rule[] {
  const groups: { agents: string[]; rules: Rule[] }[] = [];
  let open = false; // User-agent 줄이 이어지는 중
  for (const raw of text.split(/\r?\n/)) {
    const m = /^\s*(user-agent|allow|disallow)\s*:\s*([^#]*)/i.exec(raw);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (key === "user-agent") {
      if (!open) groups.push({ agents: [], rules: [] });
      groups[groups.length - 1].agents.push(value.toLowerCase());
      open = true;
    } else {
      open = false;
      if (value) groups.at(-1)?.rules.push({ allow: key === "allow", path: value });
    }
  }
  const mine = groups.filter((g) => g.agents.includes(AGENT));
  return (mine.length ? mine : groups.filter((g) => g.agents.includes("*"))).flatMap((g) => g.rules);
}

function matches(pattern: string, path: string) {
  const anchored = pattern.endsWith("$");
  const body = (anchored ? pattern.slice(0, -1) : pattern)
    .split(/\*+/)
    .map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${body}${anchored ? "$" : ""}`).test(path);
}

/** 가장 긴 규칙이 이긴다. 길이가 같으면 허용 (RFC 9309) */
export function robotsAllows(text: string, url: string): boolean {
  const u = new URL(url);
  const path = u.pathname + u.search;
  let best: Rule | null = null;
  for (const r of rulesFor(text)) {
    if (!matches(r.path, path)) continue;
    if (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow)) best = r;
  }
  return best?.allow ?? true;
}

/** 자동으로 읽어도 되는 주소인지. 막혀 있거나 확인하지 못하면 Error */
export async function assertRobotsAllowed(url: string): Promise<void> {
  const { origin } = new URL(url);
  let hit = cache.get(origin);
  if (!hit || Date.now() - hit.at > TTL_MS) {
    const target = new URL("/robots.txt", origin);
    await assertPublicHost(target);
    let text: string;
    try {
      const res = await fetch(target, { signal: AbortSignal.timeout(10_000), headers: { "user-agent": "Mozilla/5.0 (compatible; kairos/0.1)" } });
      await assertPublicHost(new URL(res.url || target));
      if (res.status >= 500) throw new Error(`HTTP ${res.status}`);
      text = res.ok ? (await res.text()).slice(0, 500_000) : ""; // 4xx = robots.txt 없음
    } catch {
      throw new Error("이 사이트가 자동 수집을 허용하는지 확인하지 못했어요. 잠시 뒤 다시 해 주세요");
    }
    if (cache.size > 200) cache.clear();
    hit = { at: Date.now(), text };
    cache.set(origin, hit);
  }
  if (!robotsAllows(hit.text, url)) throw new Error("이 사이트는 자동 수집을 막아 뒀어요 (robots.txt)");
}
