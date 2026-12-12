// 열린 신청서 화면에서 칸 찾기 (코드만, LLM 없음). 확장의 콘텐츠 스크립트와 테스트(linkedom)가 같이 쓴다
// innerText·getComputedStyle은 쓰지 않는다 (linkedom에 없음). 화면에 보이는지는 isVisible로 받는다
import type { InputKind, WebField } from "./types";

export type ScannedField = { field: WebField; elements: Element[] };
export type ReadOptions = { isVisible?: (el: Element) => boolean };

const SKIP_TYPES = new Set(["hidden", "submit", "button", "reset", "image", "search"]);
const REQUIRED_MARK = /[*•●✱]|\(필수\)|필수/;
const COUNTER = /\(?\s*(\d{1,6})\s*\/\s*(\d{1,6})\s*(?:자|byte|bytes|바이트)?\s*\)?/;
const UNIT = /^(억\s*원|백만\s*원|천만\s*원|만\s*원|천\s*원|원|명|%|개|년|개월|건|회|억)$/;
const PLACEHOLDER_OPTION = /^(-+|선택|선택하세요|선택해\s*주세요|--\s*선택\s*--|전체|::.*::)$/;

export const squash = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();

/** 칸 이름 정리: 필수 표시·끝 콜론·글자 수 표시를 뺀다 */
export function cleanLabel(raw: string): string {
  return squash(
    raw
      .replace(COUNTER, " ")
      .replace(/\(필수\)|\(선택\)/g, " ")
      .replace(/[*•●✱]/g, " ")
      .replace(/[:：]\s*$/, ""),
  );
}

const tag = (el: Element) => el.tagName.toLowerCase();
const text = (el: Element | null | undefined) => squash(el?.textContent);

function controlKind(el: Element): InputKind | null {
  const t = tag(el);
  if (t === "textarea") return "textarea";
  if (t === "select") return "select";
  if (t === "input") {
    const type = (el.getAttribute("type") || "text").toLowerCase();
    if (SKIP_TYPES.has(type)) return null;
    if (type === "password") return "password";
    if (type === "file") return "file";
    if (type === "radio") return "radio";
    if (type === "checkbox") return "checkbox";
    if (type === "number") return "number";
    if (type === "date") return "date";
    if (type === "tel") return "tel";
    if (type === "email") return "email";
    return "text";
  }
  if (el.getAttribute("contenteditable") === "true" || el.getAttribute("contenteditable") === "") return "unsupported";
  return null;
}

/** 숨긴 칸인지 (속성으로만 판단. 브라우저에서는 isVisible도 같이) */
function hiddenByMarkup(el: Element): boolean {
  for (let n: Element | null = el; n; n = n.parentElement) {
    if (n.hasAttribute("hidden") || n.getAttribute("aria-hidden") === "true") return true;
    const style = (n.getAttribute("style") || "").replace(/\s+/g, "");
    if (/display:none|visibility:hidden/.test(style)) return true;
  }
  return false;
}

/** 요소 하나의 글자에서 다른 칸(입력·선택) 글자를 뺀다 */
function ownText(el: Element): string {
  const clone = el.cloneNode(true) as Element;
  clone.querySelectorAll("select,textarea,option,script,style,button").forEach((n) => n.remove());
  return text(clone);
}

function labelFor(doc: Document, el: Element): Element | null {
  const id = el.getAttribute("id");
  if (!id) return null;
  for (const l of doc.querySelectorAll("label")) if (l.getAttribute("for") === id) return l;
  return null;
}

function byIds(doc: Document, ids: string | null): string {
  if (!ids) return "";
  return squash(
    ids
      .split(/\s+/)
      .map((id) => text(doc.getElementById(id)))
      .join(" "),
  );
}

/** 표: 같은 행의 앞 칸(th 먼저) */
function tableLabel(el: Element): string {
  const cell = el.closest("td,th");
  const row = cell?.closest("tr");
  if (!cell || !row) return "";
  const cells = [...row.children].filter((c) => /^(td|th)$/i.test(c.tagName));
  const idx = cells.indexOf(cell);
  for (let i = idx - 1; i >= 0; i--) {
    const c = cells[i];
    if (c.querySelector("input,select,textarea")) continue;
    const t = text(c);
    if (t) return t;
  }
  return "";
}

function dlLabel(el: Element): string {
  const dd = el.closest("dd");
  if (!dd) return "";
  for (let p = dd.previousElementSibling; p; p = p.previousElementSibling) if (tag(p) === "dt") return text(p);
  return "";
}

/** 바로 앞의 짧은 제목 글자 (div로 만든 양식) */
function nearbyLabel(el: Element): string {
  let node: Element | null = el;
  for (let depth = 0; node && depth < 4; depth++, node = node.parentElement) {
    for (let p = node.previousElementSibling; p; p = p.previousElementSibling) {
      if (p.querySelector("input,select,textarea") || /^(input|select|textarea|script|style)$/i.test(p.tagName)) break;
      const t = text(p);
      if (t && t.length <= 60 && !COUNTER.test(t)) return t;
      if (t) break;
    }
  }
  return "";
}

/** 칸 이름 원문 (필수 표시가 남아 있을 수 있음) */
function rawLabel(doc: Document, el: Element): string {
  const forLabel = labelFor(doc, el);
  if (forLabel) return text(forLabel);
  const wrap = el.closest("label");
  if (wrap) {
    const t = ownText(wrap);
    if (t) return t;
  }
  const aria = byIds(doc, el.getAttribute("aria-labelledby")) || squash(el.getAttribute("aria-label"));
  if (aria) return aria;
  return tableLabel(el) || dlLabel(el) || nearbyLabel(el) || squash(el.getAttribute("placeholder")) || squash(el.getAttribute("title")) || squash(el.getAttribute("name"));
}

/** 라디오·체크박스 보기 하나의 이름 */
function choiceLabel(doc: Document, el: Element): string {
  const forLabel = labelFor(doc, el);
  if (forLabel) return text(forLabel);
  const wrap = el.closest("label");
  if (wrap) return ownText(wrap);
  const next = el.nextSibling;
  if (next && next.nodeType === 3) return squash(next.textContent);
  if (el.nextElementSibling && !el.nextElementSibling.matches("input,select,textarea")) return text(el.nextElementSibling);
  return squash(el.getAttribute("value"));
}

/** 묶음(라디오·체크박스) 이름: fieldset legend → 표·정의 목록 → 앞 제목 */
function groupLabel(el: Element): string {
  const fs = el.closest("fieldset");
  const legend = fs?.querySelector("legend");
  if (legend) return text(legend);
  const aria = el.closest("[role=radiogroup],[role=group]");
  if (aria?.getAttribute("aria-label")) return squash(aria.getAttribute("aria-label"));
  return tableLabel(el) || dlLabel(el) || nearbyLabel(el.closest("label") ?? el);
}

/** 칸 뒤 단위 (같은 부모 안의 바로 다음 글자) */
function unitAfter(el: Element): string | null {
  const next = el.nextSibling;
  const candidates = [next && next.nodeType === 3 ? next.textContent : null, el.nextElementSibling && !el.nextElementSibling.matches("input,select,textarea") ? el.nextElementSibling.textContent : null];
  for (const c of candidates) {
    const t = squash(c);
    if (t && UNIT.test(t)) return t.replace(/\s+/g, "");
  }
  return null;
}

/** 근처의 "(93/100)" 표시 → 제한. 칸 주변 컨테이너 두 단계 안에서 하나만 있을 때 */
function counterLimit(el: Element): number | null {
  let node: Element | null = el.parentElement;
  for (let depth = 0; node && depth < 3; depth++, node = node.parentElement) {
    if (node.querySelectorAll("input,select,textarea").length > 1) break;
    const t = ownText(node);
    const all = t.match(new RegExp(COUNTER.source, "g"));
    if (all?.length === 1) {
      const m = t.match(COUNTER)!;
      const limit = Number(m[2]);
      if (limit >= 5) return limit;
    }
  }
  return null;
}

const valueOf = (el: Element): string => {
  const v = (el as HTMLInputElement).value;
  if (typeof v === "string") return v;
  return tag(el) === "textarea" ? (el.textContent ?? "") : (el.getAttribute("value") ?? "");
};

function selectOptions(el: Element): string[] {
  return [...el.querySelectorAll("option")]
    .map((o) => ({ t: text(o), v: o.getAttribute("value") }))
    .filter((o) => o.t && o.v !== "" && !PLACEHOLDER_OPTION.test(o.t))
    .map((o) => o.t);
}

function selectedText(el: Element): string {
  const s = el as HTMLSelectElement;
  if (typeof s.selectedIndex === "number" && s.options && s.selectedIndex >= 0) {
    const o = s.options[s.selectedIndex];
    return o && o.value !== "" ? squash(o.textContent) : "";
  }
  const o = el.querySelector("option[selected]");
  return o && o.getAttribute("value") !== "" ? text(o) : "";
}

const isChecked = (el: Element) => {
  const c = (el as HTMLInputElement).checked;
  return typeof c === "boolean" ? c : el.hasAttribute("checked");
};

function keyOf(el: Element, i: number): string {
  return el.getAttribute("id") || el.getAttribute("name") || `f${i}`;
}

/**
 * 화면의 칸 목록. 순서는 화면 순서. 비밀번호·파일 칸도 목록에는 넣고(건너뜀 표시용) 값은 읽지 않는다
 */
export function readFields(doc: Document, opts: ReadOptions = {}): ScannedField[] {
  const visible = (el: Element) => !hiddenByMarkup(el) && (opts.isVisible ? opts.isVisible(el) : true);
  const controls = [...doc.querySelectorAll("input,select,textarea,[contenteditable]")].filter((el) => controlKind(el) && visible(el));
  const out: ScannedField[] = [];
  const doneGroups = new Set<string>();
  const usedKeys = new Set<string>();
  const uniqueKey = (k: string) => {
    let key = k;
    for (let n = 2; usedKeys.has(key); n++) key = `${k}#${n}`;
    usedKeys.add(key);
    return key;
  };

  controls.forEach((el, i) => {
    const kind = controlKind(el)!;
    const required = el.hasAttribute("required") || el.getAttribute("aria-required") === "true";

    if (kind === "radio" || kind === "checkbox") {
      const name = el.getAttribute("name");
      const members = name ? controls.filter((c) => controlKind(c) === kind && c.getAttribute("name") === name) : [el];
      const gid = name ? `${kind}:${name}` : `${kind}:${i}`;
      if (doneGroups.has(gid)) return;
      doneGroups.add(gid);
      // 보기 순서 = 요소 순서 (채울 때 같은 번호로 찾는다)
      const options = members.map((m) => choiceLabel(doc, m) || squash(m.getAttribute("value")) || "보기");
      const single = members.length === 1;
      const ownLabel = single ? choiceLabel(doc, el) : "";
      const raw = single ? groupLabel(el) || ownLabel : groupLabel(el);
      const agree = kind === "checkbox" && single && /동의/.test(ownLabel + raw);
      const checked = members.filter(isChecked);
      out.push({
        field: {
          key: uniqueKey(name || keyOf(el, i)),
          label: cleanLabel(raw || ownLabel || name || "이름 없는 칸"),
          kind: agree ? "agree" : kind,
          required: required || members.some((m) => m.hasAttribute("required")) || REQUIRED_MARK.test(raw),
          maxLength: null,
          unit: null,
          options,
          multi: kind === "checkbox",
          placeholder: null,
          currentLength: 0,
          hasValue: checked.length > 0,
          group: null,
          level: 0,
        },
        elements: members,
      });
      return;
    }

    const raw = rawLabel(doc, el);
    const secret = kind === "password" || kind === "file";
    const current = secret || kind === "unsupported" ? "" : kind === "select" ? selectedText(el) : valueOf(el);
    const maxAttr = Number(el.getAttribute("maxlength"));
    const maxLength = maxAttr > 0 && maxAttr < 100000 ? maxAttr : counterLimit(el);
    out.push({
      field: {
        key: uniqueKey(keyOf(el, i)),
        label: cleanLabel(raw) || "이름 없는 칸",
        kind,
        required: required || REQUIRED_MARK.test(raw),
        maxLength: kind === "select" || secret ? null : maxLength,
        unit: unitAfter(el),
        options: kind === "select" ? selectOptions(el) : [],
        multi: false,
        placeholder: squash(el.getAttribute("placeholder")) || null,
        currentLength: [...current].length,
        hasValue: current.trim().length > 0,
        group: null,
        level: 0,
      },
      elements: [el],
    });
  });

  markCascades(out);
  return out;
}

/** 이름이 같은 select가 이어지면(대분류 → 중분류 → 소분류) 하나의 연쇄 묶음으로 */
function markCascades(list: ScannedField[]) {
  for (let i = 0; i < list.length; i++) {
    const a = list[i].field;
    if (a.kind !== "select" || a.group) continue;
    let j = i + 1;
    while (j < list.length && list[j].field.kind === "select" && list[j].field.label === a.label) j++;
    if (j - i < 2) continue;
    for (let k = i; k < j; k++) {
      list[k].field.group = a.key;
      list[k].field.level = k - i;
    }
  }
}

/** 서버로 보내는 모양: 값은 뺀다(사람이 고른 칸의 currentValue만 남김) */
export function forServer(f: WebField, withValue = false): WebField {
  const { currentValue, ...rest } = f;
  return withValue && currentValue ? { ...rest, currentValue } : rest;
}

/** 초안 가져가기 때 값을 같이 보낼 칸의 지금 글 */
export function currentText(s: ScannedField): string {
  const el = s.elements[0];
  if (!el || s.field.kind === "password" || s.field.kind === "file") return "";
  if (s.field.kind === "select") return selectedText(el);
  if (s.field.kind === "radio" || s.field.kind === "checkbox") {
    return s.elements
      .filter(isChecked)
      .map((m, i) => s.field.options[s.elements.indexOf(m)] ?? String(i))
      .join(", ");
  }
  return valueOf(el);
}
