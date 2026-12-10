// Kairos 자동 채우기 — 신청 사이트 위 패널 (아이콘을 누른 탭에만 들어간다)
// 지키는 것: 저장·제출·다음 버튼을 누르지 않는다. 비밀번호·파일 칸은 읽지도 채우지도 않는다.
// 서버로 보내는 건 칸 이름·종류·글자 수·보기뿐 (가져가기에서 사람이 고른 칸의 글만 같이 보낸다)
import { currentText, forServer, readFields, type ScannedField } from "@/lib/autofill/readFields";
import { fillField, type Undo } from "@/lib/autofill/fill";
import { INPUT_LABEL } from "@/lib/autofill/webDraft";
import type { PlanItem, PlanTarget } from "@/lib/autofill/types";
import { BASES, send } from "./shared";

type AppRow = {
  id: string;
  title: string;
  status: string;
  applyEnd: string | null;
  sameSite: boolean;
  draft: { id: string; version: number; web: boolean; sections: number; status: string } | null;
};
type State = { connected: boolean; user: { name: string | null; companyName: string } | null; baseUrl: string };
type Plan = { items: PlanItem[]; targets: PlanTarget[]; draft: { id: string; version: number; web: boolean } | null };
type Filled = { key: string; label: string; value: string; undo: Undo; warn: string | null };
type View = "loading" | "connect" | "pick" | "preview" | "filled" | "import" | "imported" | "error";

declare global {
  interface Window {
    /** 콘텐츠 스크립트 세계(isolated world)에만 있다. 사이트 스크립트는 못 본다 */
    __kairosPanel?: { toggle: () => void; shadow: ShadowRoot };
  }
}

const STATUS: Record<string, string> = { applying: "지원 중", drafting: "초안 작성 중", review: "리뷰 중" };
const SOURCE_CHIP: Record<string, [string, string]> = {
  profile: ["#F1EDFF", "#5B3FD1"],
  fact: ["#F1EDFF", "#5B3FD1"],
  mapping: ["#F1EDFF", "#5B3FD1"],
  draft: ["#E6E1FA", "#5B3FD1"],
  llm: ["#E6E1FA", "#5B3FD1"],
  check: ["#FFF6D6", "#7A5A00"],
  skip: ["#F1F2F6", "#4A5060"],
};
const HOST = location.host.toLowerCase().replace(/^www\./, "");
const APP_KEY = `kairos:app:${HOST}`;

function start() {
  // ── 화면 상태 ──────────────────────────────────────────────
  let view: View = "loading";
  let state: State | null = null;
  let apps: AppRow[] = [];
  let appId: string | null = null; // null = 지원 없이 회사 정보만
  let autoPicked = false;
  let plan: Plan | null = null;
  let scanned: ScannedField[] = [];
  let selected = new Set<string>();
  let filled: Filled[] = [];
  let failed: { key: string; label: string; note: string }[] = [];
  let busy = false;
  let error = "";
  let notice = "";
  let importName = "";
  let importWith = new Set<string>();
  let imported: { version: number; created: boolean; added: number; pending: number } | null = null;
  let query = "";
  const marks = new Map<HTMLElement, string>();

  // ── 패널 틀 (Shadow DOM이라 사이트 CSS와 섞이지 않는다) ─────────
  const hostEl = document.createElement("div");
  hostEl.setAttribute("data-kairos-panel", "");
  hostEl.style.cssText = "all:initial;position:fixed;bottom:16px;right:16px;z-index:2147483647;";
  const shadow = hostEl.attachShadow({ mode: "closed" });
  const style = document.createElement("style");
  style.textContent = CSS;
  const root = document.createElement("div");
  root.className = "panel";
  shadow.append(style, root);
  document.documentElement.appendChild(hostEl);

  window.__kairosPanel = {
    shadow,
    toggle() {
      hostEl.style.display = hostEl.style.display === "none" ? "" : "none";
    },
  };

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && "kairos:conn" in changes) void boot();
  });

  void boot();

  // ── 흐름 ───────────────────────────────────────────────────
  async function boot(): Promise<void> {
    view = "loading";
    render();
    const s = await send<State>({ type: "state" });
    if (!s.ok) return fail(s.error);
    state = s.data;
    if (!state.connected) {
      view = "connect";
      return render();
    }
    const [list, saved] = await Promise.all([send<{ applications: AppRow[] }>({ type: "api", method: "GET", path: `/api/ext/applications?host=${encodeURIComponent(HOST)}` }), chrome.storage.local.get(APP_KEY)]);
    if (!list.ok) return list.status === 401 ? boot() : fail(list.error);
    apps = list.data.applications;
    const remembered = saved[APP_KEY] as string | null | undefined;
    if (remembered === null) appId = null;
    else if (remembered && apps.some((a) => a.id === remembered)) appId = remembered;
    else if (apps[0]?.sameSite) {
      appId = apps[0].id;
      autoPicked = true;
    } else {
      view = "pick";
      return render();
    }
    await review();
  }

  function fail(message: string) {
    error = message;
    view = "error";
    busy = false;
    render();
  }

  function scan(): ScannedField[] {
    const out = readFields(document, { isVisible });
    // 같은 출처 iframe 안의 칸도 (다른 출처는 브라우저가 막는다)
    document.querySelectorAll("iframe").forEach((frame, n) => {
      let doc: Document | null = null;
      try {
        doc = frame.contentDocument;
      } catch {
        doc = null;
      }
      if (!doc || !isVisible(frame)) return;
      for (const s of readFields(doc, { isVisible })) {
        s.field.key = `frame${n}/${s.field.key}`;
        if (s.field.group) s.field.group = `frame${n}/${s.field.group}`;
        out.push(s);
      }
    });
    return out;
  }

  async function review(): Promise<void> {
    clearMarks();
    view = "loading";
    render();
    scanned = scan();
    if (!scanned.length) {
      plan = { items: [], targets: [], draft: null };
      view = "preview";
      return render();
    }
    const res = await send<Plan>({ type: "api", method: "POST", path: "/api/ext/plan", body: { host: HOST, applicationId: appId, fields: scanned.map((s) => forServer(s.field)) } });
    if (!res.ok) return res.status === 401 ? boot() : fail(res.error);
    plan = res.data;
    selected = new Set(plan.items.filter((i) => i.selected && i.action === "fill" && i.value != null).map((i) => i.key));
    view = "preview";
    render();
  }

  async function pickApp(id: string | null) {
    appId = id;
    autoPicked = false;
    await chrome.storage.local.set({ [APP_KEY]: id });
    await review();
  }

  async function changeMapping(item: PlanItem, target: string) {
    const s = scanned.find((x) => x.field.key === item.key);
    if (!s) return;
    busy = true;
    render();
    const res = await send({ type: "api", method: "POST", path: "/api/ext/mappings", body: { host: HOST, label: s.field.label, target } });
    busy = false;
    if (!res.ok) return fail(res.error);
    notice = `‘${s.field.label}’ 칸 연결을 저장했어요. 이 사이트에서는 다음에도 이렇게 채워요`;
    await review();
  }

  async function fillSelected() {
    if (!plan) return;
    busy = true;
    render();
    filled = [];
    failed = [];
    for (const s of scanned) {
      const item = plan.items.find((i) => i.key === s.field.key);
      if (!item || !selected.has(item.key) || item.value == null) continue;
      let undo: Undo | null = null;
      try {
        undo = await fillField(s, item.value);
      } catch {
        undo = null;
      }
      const target = markTarget(s);
      if (!undo) {
        failed.push({ key: s.field.key, label: s.field.label, note: s.field.kind === "select" ? `‘${item.value}’와 같은 보기가 없어 비워 뒀어요` : "넣지 못했어요" });
        mark(target, "warn");
        continue;
      }
      const warn = item.checks ? `【확인 필요】 ${item.checks}곳을 고쳐 주세요` : item.note;
      filled.push({ key: s.field.key, label: s.field.label, value: item.value, undo, warn: item.checks ? warn : null });
      mark(target, item.checks ? "warn" : "ok");
    }
    busy = false;
    view = "filled";
    render();
  }

  function undoOne(f: Filled) {
    f.undo();
    const s = scanned.find((x) => x.field.key === f.key);
    if (s) unmark(markTarget(s));
    filled = filled.filter((x) => x !== f);
    render();
  }

  function undoAll() {
    for (const f of [...filled].reverse()) f.undo();
    filled = [];
    clearMarks();
    void review();
  }

  function openImport() {
    importName = guessStepName();
    importWith = new Set(scanned.filter((s) => s.field.hasValue && (s.field.kind === "textarea" || s.field.kind === "text") && s.field.currentLength >= 20).map((s) => s.field.key));
    view = "import";
    render();
  }

  async function sendImport() {
    if (!appId) return;
    busy = true;
    render();
    const fields = scanned
      .filter((s) => s.field.kind !== "password")
      .map((s) => {
        const withValue = importWith.has(s.field.key);
        return forServer(withValue ? { ...s.field, currentValue: currentText(s).slice(0, 20000) } : s.field, withValue);
      });
    const res = await send<{ draftId: string; version: number; created: boolean; added: number; pending: number }>({ type: "api", method: "POST", path: "/api/ext/import", body: { host: HOST, applicationId: appId, stepName: importName.trim(), fields } });
    busy = false;
    if (!res.ok) {
      if (res.status === 401) return boot();
      error = res.error;
      return render();
    }
    imported = res.data;
    error = "";
    view = "imported";
    render();
  }

  async function copyFields() {
    const lines = scanned.map((s) => {
      const f = s.field;
      return [f.label, INPUT_LABEL[f.kind], f.maxLength ? `${f.maxLength}자` : null, f.unit ? `단위 ${f.unit}` : null, f.required ? "필수" : null, f.options.length ? `보기: ${f.options.join(" / ")}` : null].filter(Boolean).join(" · ");
    });
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      notice = `칸 ${lines.length}개를 복사했어요`;
    } catch {
      notice = "복사하지 못했어요. 이 사이트가 클립보드를 막아 둔 것 같아요";
    }
    render();
  }

  function close() {
    clearMarks();
    hostEl.remove();
    delete window.__kairosPanel;
  }

  // ── 사이트 칸 표시 ─────────────────────────────────────────
  function markTarget(s: ScannedField): HTMLElement {
    const el = s.elements[0] as HTMLElement;
    if (s.elements.length > 1) {
      let a: HTMLElement | null = el.parentElement;
      while (a && !s.elements.every((m) => a!.contains(m))) a = a.parentElement;
      return a ?? el;
    }
    if (s.field.kind === "radio" || s.field.kind === "checkbox") return (el.closest("label") as HTMLElement | null) ?? el;
    return el;
  }
  function mark(el: HTMLElement, tone: "ok" | "warn" | "focus") {
    if (!marks.has(el)) marks.set(el, el.style.cssText);
    const color = tone === "warn" ? "#E8590C" : "#6B45F0";
    const ring = tone === "warn" ? "#FFF1E6" : "#EAE5FD";
    el.style.setProperty("outline", `1.5px solid ${color}`, "important");
    el.style.setProperty("box-shadow", `0 0 0 4px ${ring}`, "important");
    el.style.setProperty("outline-offset", "1px", "important");
  }
  function unmark(el: HTMLElement) {
    const prev = marks.get(el);
    if (prev === undefined) return;
    el.style.cssText = prev;
    marks.delete(el);
  }
  function clearMarks() {
    for (const el of [...marks.keys()]) unmark(el);
  }
  function show(key: string) {
    const s = scanned.find((x) => x.field.key === key);
    if (!s) return;
    const t = markTarget(s);
    t.scrollIntoView({ behavior: "smooth", block: "center" });
    const had = marks.has(t);
    mark(t, "focus");
    if (!had) setTimeout(() => unmark(t), 1600);
  }

  // ── 그리기 ─────────────────────────────────────────────────
  function render() {
    root.replaceChildren(header(), body());
  }

  function header() {
    const app = apps.find((a) => a.id === appId);
    const sub =
      view === "filled" || view === "import" || view === "imported"
        ? [app?.title ?? "회사 정보만", plan?.draft ? `초안 v${plan.draft.version}` : null].filter(Boolean).join(" · ")
        : state?.user
          ? [state.user.companyName, state.user.name ?? "내 계정"].filter(Boolean).join(" · ")
          : "";
    return h(
      "div",
      { class: "head" },
      h("span", { class: "mark", html: MARK_SVG }),
      h("div", { class: "head-text" }, h("div", { class: "title" }, "Kairos 자동 채우기"), sub ? h("div", { class: "sub" }, sub) : null),
      state?.connected
        ? h("button", { class: "icon", title: "연결 끊기", "aria-label": "연결 끊기", onclick: async () => {
            if (!confirm("이 브라우저의 Kairos 연결을 끊을까요? 다시 쓰려면 연결해야 해요.")) return;
            await send({ type: "disconnect" });
          }, html: UNLINK_SVG })
        : null,
      h("button", { class: "icon", title: "닫기", "aria-label": "닫기", onclick: close, html: X_SVG }),
    );
  }

  function body(): HTMLElement {
    switch (view) {
      case "loading":
        return h("div", { class: "body center" }, h("div", { class: "spinner" }), h("p", { class: "muted" }, busy ? "채우는 중이에요" : "칸을 살펴보는 중이에요"));
      case "error":
        return h(
          "div",
          { class: "body center" },
          h("p", { class: "strong" }, "문제가 생겼어요"),
          h("p", { class: "muted" }, error),
          h("button", { class: "btn primary", onclick: () => void boot() }, "다시 해 보기"),
        );
      case "connect":
        return connectView();
      case "pick":
        return pickView();
      case "preview":
        return previewView();
      case "filled":
        return filledView();
      case "import":
        return importView();
      case "imported":
        return importedView();
    }
  }

  function connectView() {
    const base = state?.baseUrl ?? BASES[0];
    return h(
      "div",
      { class: "body center" },
      h("span", { class: "big-mark", html: MARK_SVG }),
      h("p", { class: "strong" }, "Kairos 계정과 연결해 주세요"),
      h("p", { class: "muted" }, "연결하면 회사 프로필과 초안으로 신청 사이트의 칸을 채울 수 있어요. 사이트 비밀번호는 받지 않아요."),
      h("button", { class: "btn primary", onclick: () => void send({ type: "connect" }) }, "Kairos에 연결하기"),
      h("p", { class: "tiny" }, "새 탭에서 Kairos가 열려요. 연결하면 이 패널이 바로 바뀌어요"),
      BASES.length > 1
        ? h(
            "label",
            { class: "tiny row-inline" },
            "연결 주소 ",
            h(
              "select",
              { class: "mini-select", onchange: async (e: Event) => {
                await send({ type: "set-base", baseUrl: (e.target as HTMLSelectElement).value });
                void boot();
              } },
              ...BASES.map((b) => h("option", { value: b, selected: b === base }, b.replace(/^https?:\/\//, ""))),
            ),
          )
        : null,
    );
  }

  function pickView() {
    const q = query.trim().toLowerCase();
    const list = apps.filter((a) => !q || a.title.toLowerCase().includes(q));
    const same = list.filter((a) => a.sameSite);
    const others = list.filter((a) => !a.sameSite);
    const row = (a: AppRow) =>
      h(
        "button",
        { class: `app ${a.id === appId ? "on" : ""}`, onclick: () => void pickApp(a.id) },
        h("div", { class: "app-top" }, h("span", { class: "app-title" }, a.title), h("span", { class: "chip", style: "background:#F1EDFF;color:#5B3FD1" }, STATUS[a.status] ?? a.status)),
        h("div", { class: "tiny" }, [a.draft ? `초안 v${a.draft.version} · 칸 ${a.draft.sections}개` : "초안 없음 · 회사 정보만", a.applyEnd ? `마감 ${dday(a.applyEnd)}` : null].filter(Boolean).join(" · ")),
      );
    return h(
      "div",
      { class: "body" },
      h("p", { class: "strong" }, "어느 지원의 정보로 채울까요?"),
      apps.length > 5 ? h("input", { class: "search", placeholder: "공고 이름으로 찾기", value: query, oninput: (e: Event) => {
        query = (e.target as HTMLInputElement).value;
        render();
        (shadow.querySelector(".search") as HTMLInputElement | null)?.focus();
      } }) : null,
      same.length ? h("div", { class: "cap" }, "이 사이트의 공고") : null,
      ...same.map(row),
      others.length ? h("div", { class: "cap" }, same.length ? "진행 중인 다른 지원" : "진행 중인 지원") : null,
      ...others.map(row),
      !apps.length ? h("p", { class: "muted" }, "진행 중인 지원이 없어요. Kairos에서 공고를 ‘지원 중’이나 ‘초안 작성 중’으로 옮기면 여기 나와요.") : null,
      h(
        "button",
        { class: `app ${appId === null && view !== "pick" ? "on" : ""}`, onclick: () => void pickApp(null) },
        h("div", { class: "app-title" }, "지원 없이 회사 정보만 채우기"),
        h("div", { class: "tiny" }, "회사 프로필·회사 자료로 채울 수 있는 칸만 넣어요"),
      ),
    );
  }

  function previewView() {
    const items = plan?.items ?? [];
    const app = apps.find((a) => a.id === appId);
    const fill = items.filter((i) => i.action === "fill").length;
    const check = items.filter((i) => i.action === "check").length;
    const skip = items.filter((i) => i.action === "skip").length;
    const n = items.filter((i) => selected.has(i.key)).length;
    return h(
      "div",
      { class: "body" },
      h(
        "button",
        { class: "app picked", onclick: () => {
          view = "pick";
          render();
        } },
        h("div", { class: "app-top" }, h("span", { class: "app-title" }, app?.title ?? "회사 정보만 채우기"), h("span", { class: "link" }, "바꾸기")),
        h("div", { class: "tiny" }, app ? [STATUS[app.status] ?? app.status, plan?.draft ? `초안 v${plan.draft.version}` : "초안 없음"].join(" · ") : "회사 프로필·회사 자료만"),
      ),
      autoPicked ? h("p", { class: "tiny" }, "이 사이트 주소가 공고의 신청 페이지와 같아서 먼저 골랐어요") : null,
      notice ? h("p", { class: "notice" }, notice) : null,
      !items.length
        ? h("p", { class: "muted" }, "이 화면에서 채울 칸을 찾지 못했어요. 신청서 입력 화면에서 아이콘을 다시 눌러 주세요.")
        : h(
            "div",
            { class: "summary" },
            h("span", { class: "strong" }, `칸 ${items.length}개를 찾았어요`),
            h("span", { class: "chip", style: chip("profile") }, `넣기 ${fill}`),
            check ? h("span", { class: "chip", style: chip("check") }, `확인 필요 ${check}`) : null,
            skip ? h("span", { class: "chip", style: chip("skip") }, `건너뜀 ${skip}`) : null,
          ),
      h("div", { class: "rows" }, ...items.map(itemRow)),
      h(
        "div",
        { class: "foot" },
        h("button", { class: "btn primary", disabled: busy || n === 0, onclick: () => void fillSelected() }, busy ? "채우는 중이에요" : `고른 ${n}칸 채우기`),
        h(
          "div",
          { class: "foot-links" },
          appId ? h("button", { class: "link", disabled: !scanned.length, onclick: openImport }, "이 화면의 칸으로 초안 만들기") : null,
          scanned.length ? h("button", { class: "link", onclick: () => void copyFields() }, "칸 목록 복사") : null,
        ),
        h("p", { class: "tiny" }, "제출·저장·다음 버튼은 누르지 않아요"),
      ),
    );
  }

  function itemRow(item: PlanItem) {
    const s = scanned.find((x) => x.field.key === item.key)!;
    const f = s.field;
    const can = item.action !== "skip" && item.value != null;
    const on = selected.has(item.key);
    const tone = item.action === "skip" ? "skip" : item.action === "check" ? "check" : item.source.kind;
    const over = !!(f.maxLength && item.length && item.length > f.maxLength);
    const count = item.length && (f.kind === "textarea" || f.maxLength) ? `${item.length}${f.maxLength ? `/${f.maxLength}` : "자"}` : "";
    const value = item.action === "skip" ? (item.note ?? "건너뛰어요") : item.value != null ? item.value : (item.note ?? "넣을 값이 없어요");
    const targets = plan?.targets ?? [];
    const canMap = item.action !== "skip";
    return h(
      "div",
      { class: `item ${item.action}` },
      h("input", { type: "checkbox", class: "box", checked: on, disabled: !can, "aria-label": `${f.label} 채우기`, onchange: (e: Event) => {
        if ((e.target as HTMLInputElement).checked) selected.add(item.key);
        else selected.delete(item.key);
        render();
      } }),
      h(
        "div",
        { class: "item-main" },
        h(
          "div",
          { class: "item-top" },
          h("button", { class: "item-label", title: "사이트에서 이 칸 보기", onclick: () => show(item.key) }, f.label, f.required ? h("span", { class: "req" }, " *") : null),
          count ? h("span", { class: `count ${over ? "over" : ""}` }, count) : null,
          canMap && targets.length && f.kind !== "password" && f.kind !== "file"
            ? sourcePicker(item, targets, tone)
            : h("span", { class: "chip", style: chip(tone) }, item.action === "skip" ? "건너뜀" : item.source.label),
        ),
        h("div", { class: `item-value ${item.action}`, title: item.value ?? "" }, value),
        item.action !== "skip" && item.note && item.value != null ? h("div", { class: `item-note ${item.checks ? "warn" : ""}` }, item.note) : null,
        over && appId ? h("button", { class: "link small-link", onclick: () => void send({ type: "open", path: `/applications/${appId}/draft` }) }, "Kairos 초안에서 줄이기") : null,
        item.checks && !item.note ? h("div", { class: "item-note warn" }, `【확인 필요】 ${item.checks}곳이 같이 들어가요`) : null,
      ),
    );
  }

  function sourcePicker(item: PlanItem, targets: PlanTarget[], tone: string) {
    const groups = [...new Set(targets.map((t) => t.group))];
    const sel = h(
      "select",
      { class: "chip-select", style: chip(tone), disabled: busy, title: `${item.source.label} — 바꾸면 이 사이트에서는 다음에도 이렇게 채워요`, onchange: (e: Event) => {
        const v = (e.target as HTMLSelectElement).value;
        if (v !== "__current") void changeMapping(item, v);
      } },
      h("option", { value: "__current", selected: true }, item.action === "check" && item.source.kind === "none" ? "확인 필요" : shortSource(item.source.label)),
      ...groups.map((g) => h("optgroup", { label: g }, ...targets.filter((t) => t.group === g).map((t) => h("option", { value: t.value }, t.label)))),
      h("option", { value: "none" }, "이 칸은 채우지 않기"),
    );
    return sel;
  }

  function filledView() {
    const checks = [
      ...failed.map((x) => ({ key: x.key, label: x.label, note: x.note })),
      ...filled.filter((x) => x.warn).map((x) => ({ key: x.key, label: x.label, note: x.warn! })),
    ];
    const missing = (plan?.items ?? []).filter((i) => i.action === "check" && !filled.some((f) => f.key === i.key));
    return h(
      "div",
      { class: "body" },
      h("div", { class: "done" }, h("span", { class: "done-dot", html: CHECK_SVG }), h("span", { class: "strong" }, `${filled.length}칸을 채웠어요`)),
      h("p", { class: "muted" }, checks.length ? `제출 전에 주황 테두리 ${checks.length}곳을 확인해 주세요. 저장·다음 단계는 직접 눌러 주세요.` : "저장·다음 단계는 직접 눌러 주세요."),
      checks.length || missing.length ? h("div", { class: "cap" }, "확인할 곳") : null,
      ...checks.map((c) => h("div", { class: "check-row" }, h("div", { class: "item-main" }, h("div", { class: "strong small" }, c.label), h("div", { class: "item-note warn" }, c.note)), h("button", { class: "link", onclick: () => show(c.key) }, "보기"))),
      ...missing.map((i) => {
        const f = scanned.find((s) => s.field.key === i.key)!.field;
        return h("div", { class: "check-row" }, h("div", { class: "item-main" }, h("div", { class: "strong small" }, f.label), h("div", { class: "item-note warn" }, i.note ?? "Kairos에 값이 없어 비워 뒀어요")), h("button", { class: "link", onclick: () => show(i.key) }, "보기"));
      }),
      filled.length ? h("div", { class: "cap" }, "채운 칸") : null,
      h(
        "div",
        { class: "rows" },
        ...filled.map((f) =>
          h(
            "div",
            { class: "item fill" },
            h("div", { class: "item-main" }, h("button", { class: "item-label", onclick: () => show(f.key) }, f.label), h("div", { class: "item-value", title: f.value }, f.value)),
            h("button", { class: "undo", onclick: () => undoOne(f), html: `${UNDO_SVG}<span>되돌리기</span>` }),
          ),
        ),
      ),
      h(
        "div",
        { class: "foot" },
        h("div", { class: "foot-row" }, h("button", { class: "btn ghost", disabled: !filled.length, onclick: undoAll }, "모두 되돌리기"), h("button", { class: "btn ghost", onclick: () => void review() }, "다시 살펴보기")),
        appId ? h("button", { class: "link", onclick: openImport }, "이 화면의 칸으로 초안 만들기") : null,
      ),
    );
  }

  function importView() {
    const app = apps.find((a) => a.id === appId);
    const fields = scanned.filter((s) => s.field.kind !== "password");
    // 연쇄 선택은 한 칸으로 보여 준다 (서버도 한 칸으로 묶는다)
    const rows = fields.filter((s) => !s.field.group || s.field.level === 0);
    const levels = (s: ScannedField) => (s.field.group ? fields.filter((x) => x.field.group === s.field.group).length : 1);
    const d = app?.draft;
    const where = !d ? "새 초안 v1" : d.web && app?.status !== "review" ? `초안 v${d.version}` : `새 초안 v${d.version + 1}`;
    return h(
      "div",
      { class: "body" },
      h("p", { class: "strong" }, "이 화면의 칸으로 초안 만들기"),
      h("label", { class: "cap", for: "step" }, "단계 이름"),
      h("input", { id: "step", class: "search", value: importName, maxlength: 60, oninput: (e: Event) => (importName = (e.target as HTMLInputElement).value) }),
      h(
        "p",
        { class: "tiny" },
        `${app?.title ?? ""}의 ${where}에 이 단계로 들어가요.`,
        d && !(d.web && app?.status !== "review") ? ` v${d.version}은 그대로 남아요.` : " 같은 단계 이름이면 그 칸 아래로 이어져요.",
      ),
      h("div", { class: "cap" }, `가져갈 칸 ${rows.length}개`),
      h(
        "div",
        { class: "rows" },
        ...rows.map((s) => {
          const f = s.field;
          const canSend = f.hasValue && f.kind !== "file" && !f.group;
          return h(
            "div",
            { class: "item" },
            h("div", { class: "item-main" }, h("div", { class: "strong small" }, f.label), h("div", { class: "tiny" }, [levels(s) > 1 ? `고르기 ${levels(s)}단` : INPUT_LABEL[f.kind], f.maxLength ? `${f.maxLength}자` : null, f.required ? "필수" : null].filter(Boolean).join(" · "))),
            canSend
              ? h(
                  "label",
                  { class: "tiny row-inline" },
                  h("input", { type: "checkbox", checked: importWith.has(f.key), onchange: (e: Event) => {
                    if ((e.target as HTMLInputElement).checked) importWith.add(f.key);
                    else importWith.delete(f.key);
                  } }),
                  "쓴 글도",
                )
              : null,
          );
        }),
      ),
      h("p", { class: "tiny" }, "칸 이름·종류·글자 수·보기만 보내요. 사이트에 이미 넣은 글은 ‘쓴 글도’를 체크한 칸만 보내요."),
      error ? h("p", { class: "item-note warn" }, error) : null,
      h(
        "div",
        { class: "foot" },
        h("div", { class: "foot-row" }, h("button", { class: "btn ghost", onclick: () => {
          error = "";
          view = filled.length ? "filled" : "preview";
          render();
        } }, "취소"), h("button", { class: "btn primary", disabled: busy || !importName.trim(), onclick: () => void sendImport() }, busy ? "보내는 중이에요" : "초안 만들기")),
      ),
    );
  }

  function importedView() {
    const r = imported!;
    return h(
      "div",
      { class: "body center" },
      h("span", { class: "done-dot big", html: CHECK_SVG }),
      h("p", { class: "strong" }, r.created ? `초안 v${r.version}을 만들었어요` : `초안 v${r.version}에 칸 ${r.added}개를 넣었어요`),
      h("p", { class: "muted" }, r.pending ? `회사 정보로 채울 수 없는 ${r.pending}칸은 Kairos가 초안을 쓰는 중이에요. 사람이 고친 뒤 이 패널로 다시 채우면 돼요.` : "Kairos에서 칸을 고친 뒤 이 패널로 다시 채우면 돼요."),
      h("button", { class: "btn primary", onclick: () => void send({ type: "open", path: `/applications/${appId}/draft` }) }, "Kairos에서 초안 열기"),
      h("button", { class: "link", onclick: () => void review() }, "이 화면으로 돌아가기"),
    );
  }

  function guessStepName(): string {
    const pick = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
    const cands = document.querySelectorAll('[aria-current="step"],[aria-current="page"],[aria-selected="true"],.active,.on,.current,.is-active,.selected');
    for (const el of cands) {
      const t = pick(el);
      if (t && t.length <= 40 && /(step|단계|\d)/i.test(t)) return t.slice(0, 60);
    }
    const head = pick(document.querySelector("main h2, main h1, h2, h1"));
    const step = head.match(/(STEP\s*\d+[^·|>›]*)/i)?.[1].trim();
    if (step) return step.slice(0, 60);
    if (head && head.length <= 40) return head;
    return (document.title || "신청서").slice(0, 60);
  }
}

// ── 도우미 ───────────────────────────────────────────────────
function isVisible(el: Element): boolean {
  const view = el.ownerDocument.defaultView;
  if (!view) return true;
  const shown = (e: Element) => {
    if (!(e as HTMLElement).getClientRects().length) return false;
    const cs = view.getComputedStyle(e);
    return cs.visibility !== "hidden" && cs.display !== "none";
  };
  if (shown(el)) return true;
  // 꾸민 라디오·체크박스는 input을 숨기고 label만 보인다
  const t = (el as HTMLInputElement).type;
  if (el.tagName === "INPUT" && (t === "radio" || t === "checkbox")) {
    const label = (el as HTMLInputElement).labels?.[0] ?? el.closest("label");
    return !!label && shown(label);
  }
  return false;
}

function dday(iso: string): string {
  const today = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Seoul" }));
  today.setHours(0, 0, 0, 0);
  const end = new Date(`${iso}T00:00:00`);
  const d = Math.round((end.getTime() - today.getTime()) / 86400000);
  return d === 0 ? "오늘" : d > 0 ? `D-${d}` : "지남";
}

/** "회사 프로필 · 대표자" → "대표자" (어디서인지는 칩 색과 펼친 목록의 묶음으로 보인다) */
function shortSource(label: string): string {
  const i = label.indexOf(" · ");
  return i >= 0 ? label.slice(i + 3) : label;
}

function chip(tone: string): string {
  const [bg, fg] = SOURCE_CHIP[tone] ?? SOURCE_CHIP.skip;
  return `background:${bg};color:${fg}`;
}

type Kid = Node | string | null | false | undefined;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, unknown> | null, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v as EventListener);
    else if (k === "html") el.innerHTML = String(v);
    else if (k === "class") el.className = String(v);
    else if (k === "value" || k === "checked" || k === "selected" || k === "disabled") (el as unknown as Record<string, unknown>)[k] = v;
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of kids) if (c != null && c !== false) el.append(c);
  return el;
}

const MARK_SVG = `<svg width="22" height="22" viewBox="0 0 48 48" aria-hidden="true"><path d="M34.98 24.58A11 11 0 1 1 23.42 13.02" fill="none" stroke="#6B45F0" stroke-width="5" stroke-linecap="round"/><circle cx="31.78" cy="16.22" r="3.2" fill="#6B45F0"/></svg>`;
const X_SVG = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>`;
const UNLINK_SVG = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18.84 12.25 1.72-1.71a5 5 0 0 0-7.07-7.07l-1.72 1.71M5.17 11.75l-1.71 1.71a5 5 0 0 0 7.07 7.07l1.71-1.71M8 2v3M2 8h3M16 22v-3M22 16h-3"/></svg>`;
const UNDO_SVG = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>`;
const CHECK_SVG = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>`;

const CSS = `
:host{all:initial}
*{box-sizing:border-box}
.panel{width:384px;max-height:calc(100vh - 32px);background:#fff;border:1px solid #E5E3F0;border-radius:16px;box-shadow:0 12px 40px rgba(28,26,58,.16);display:flex;flex-direction:column;overflow:hidden;color:#1C1A3A;font:14px/1.55 Pretendard,-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;letter-spacing:-.01em}
button{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer}
button:disabled{cursor:default;opacity:.5}
button:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid #6B45F0;outline-offset:2px}
.head{display:flex;align-items:center;gap:10px;padding:14px 14px 12px 16px;border-bottom:1px solid #EFEDF6}
.mark{display:flex}
.head-text{flex:1;min-width:0}
.title{font-size:14px;font-weight:600}
.sub{font-size:12px;color:#5C5A80;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.icon{width:30px;height:30px;border-radius:999px;display:flex;align-items:center;justify-content:center;color:#5C5A80}
.icon:hover{background:#F0EEF8;color:#1C1A3A}
.body{padding:14px 16px 16px;overflow:auto;display:flex;flex-direction:column;gap:10px}
.body.center{align-items:center;text-align:center;padding:36px 24px}
.big-mark svg{width:44px;height:44px}
.strong{font-weight:600;margin:0}
.small{font-size:13px}
.muted{color:#5C5A80;margin:0;font-size:13px;line-height:1.6}
.tiny{color:#5C5A80;margin:0;font-size:12px;line-height:1.5}
.cap{font-size:12px;font-weight:600;color:#4B4878;margin-top:4px}
.notice{margin:0;font-size:12px;background:#F1EDFF;color:#5B3FD1;border-radius:8px;padding:8px 10px}
.link{color:#5B3FD1;font-size:13px;font-weight:600}
.link:hover{color:#5A35DB}
.btn{height:40px;border-radius:999px;padding:0 18px;font-weight:600;font-size:14px;display:inline-flex;align-items:center;justify-content:center}
.btn.primary{background:#1C1A3A;color:#fff;width:100%}
.btn.primary:hover:not(:disabled){background:#2E2B57}
.btn.ghost{border:1px solid #E5E3F0;flex:1}
.btn.ghost:hover:not(:disabled){background:#F6F6FB}
.body.center .btn.primary{width:auto;margin-top:6px}
.chip{font-size:11px;font-weight:600;padding:2px 7px;border-radius:999px;white-space:nowrap}
.chip-select{font:600 11px/1.4 inherit;font-family:inherit;border:0;border-radius:999px;padding:2px 4px 2px 7px;max-width:150px;cursor:pointer}
.mini-select{font:inherit;font-size:12px;border:1px solid #E5E3F0;border-radius:6px;padding:1px 4px;color:#1C1A3A;background:#fff}
.row-inline{display:inline-flex;align-items:center;gap:4px;white-space:nowrap}
.search{height:36px;border:1px solid #E5E3F0;border-radius:10px;padding:0 12px;font:inherit;font-size:13px;color:#1C1A3A;width:100%}
.app{display:flex;flex-direction:column;gap:2px;text-align:left;border:1px solid #E5E3F0;border-radius:12px;padding:10px 12px;width:100%}
.app:hover{background:#F6F6FB}
.app.on,.app.picked{border-color:#6B45F0;background:#FBFAFF}
.app-top{display:flex;align-items:center;gap:8px}
.app-title{flex:1;min-width:0;font-weight:600;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.summary{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.summary .strong{flex:1;font-size:13px}
.rows{display:flex;flex-direction:column;border:1px solid #EFEDF6;border-radius:12px;overflow:hidden}
.rows:empty{display:none}
.item{display:flex;align-items:flex-start;gap:10px;padding:9px 12px;border-top:1px solid #EFEDF6}
.item:first-child{border-top:0}
.item.check{background:#FFFBEB}
.box{margin:3px 0 0;width:16px;height:16px;accent-color:#6B45F0;flex:none}
.item-main{flex:1;min-width:0}
.item-top{display:flex;align-items:center;gap:6px}
.item-label{flex:1;min-width:0;text-align:left;font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.item-label:hover{color:#5B3FD1}
.req{color:#B4480A}
.count{font-size:11px;color:#5C5A80}
.count.over{color:#B4480A;font-weight:600}
.item-value{font-size:12px;color:#1C1A3A;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;word-break:break-all}
.small-link{font-size:12px;margin-top:2px}
.item-value.skip{color:#5C5A80}
.item-value.check{color:#7A5A00}
.item-note{font-size:11px;color:#5C5A80;margin-top:2px}
.item-note.warn{color:#7A5A00}
.check-row{display:flex;align-items:center;gap:10px;border:1px solid #F5D9B8;background:#FFF8F1;border-radius:10px;padding:8px 12px}
.undo{display:inline-flex;align-items:center;gap:4px;font-size:12px;color:#5C5A80;white-space:nowrap;padding:2px 0}
.undo:hover{color:#1C1A3A}
.done{display:flex;align-items:center;gap:8px}
.done-dot{width:22px;height:22px;border-radius:999px;background:#6B45F0;display:flex;align-items:center;justify-content:center}
.done-dot.big{width:40px;height:40px}
.done-dot.big svg{width:22px;height:22px}
.foot{display:flex;flex-direction:column;gap:8px;align-items:center;margin-top:4px;position:sticky;bottom:-16px;background:#fff;padding:10px 0 2px}
.foot-row{display:flex;gap:8px;width:100%}
.foot-row .btn{flex:1;width:auto}
.foot-links{display:flex;gap:16px}
.spinner{width:26px;height:26px;border-radius:999px;border:3px solid #E6E1FA;border-top-color:#6B45F0;animation:spin .8s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.spinner{animation:none}}
`;

// 맨 끝에서 시작한다 (위의 CSS·아이콘 상수가 먼저 만들어져야 함)
if (window.__kairosPanel) window.__kairosPanel.toggle();
else start();
