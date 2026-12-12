// 칸에 값 넣기 (확장의 콘텐츠 스크립트). React·Vue 입력도 먹도록 네이티브 setter + input·change 이벤트
// 버튼을 누르거나 form.submit()·Enter를 보내지 않는다. 비밀번호·파일 칸은 부르는 쪽에서 이미 뺀다
import { norm } from "./format";
import type { ScannedField } from "./readFields";

export type Undo = () => void;

function fire(el: Element, type: string) {
  const View = el.ownerDocument?.defaultView as (Window & typeof globalThis) | null;
  const E = View?.Event ?? Event;
  el.dispatchEvent(new E(type, { bubbles: true }));
}

/** 프레임워크가 덮어쓴 value setter를 건너뛰고 원래 setter로 넣는다 */
function setNativeValue(el: Element, value: string) {
  let proto: object | null = Object.getPrototypeOf(el);
  let desc: PropertyDescriptor | undefined;
  while (proto && !(desc = Object.getOwnPropertyDescriptor(proto, "value"))) proto = Object.getPrototypeOf(proto);
  if (desc?.set) desc.set.call(el, value);
  else (el as HTMLInputElement).value = value;
}

export function fillText(el: Element, value: string): Undo {
  const input = el as HTMLInputElement;
  const prev = input.value ?? "";
  setNativeValue(el, value);
  fire(el, "input");
  fire(el, "change");
  fire(el, "blur");
  return () => {
    setNativeValue(el, prev);
    fire(el, "input");
    fire(el, "change");
  };
}

function findOption(sel: HTMLSelectElement, text: string): HTMLOptionElement | null {
  const want = norm(text);
  return [...sel.options].find((o) => o.value !== "" && norm(o.textContent ?? "") === want) ?? null;
}

/** 보기 고르기: option.selected로 (setter가 없는 환경도 같이) */
function choose(sel: HTMLSelectElement, opt: HTMLOptionElement | undefined) {
  for (const o of sel.options) if (o !== opt && o.selected) o.selected = false;
  if (opt) opt.selected = true;
  fire(sel, "input");
  fire(sel, "change");
}

export function selectOption(el: Element, text: string): Undo | null {
  const sel = el as HTMLSelectElement;
  const opt = findOption(sel, text);
  if (!opt) return null;
  const prev = [...sel.options].find((o) => o.selected);
  choose(sel, opt);
  return () => choose(sel, prev);
}

/** 연쇄 선택: 앞 칸을 고른 뒤 보기가 생길 때까지 기다린다 (최대 timeoutMs) */
export async function waitForOption(el: Element, text: string, timeoutMs = 3000): Promise<boolean> {
  const sel = el as HTMLSelectElement;
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    if (!sel.disabled && findOption(sel, text)) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return !!findOption(sel, text);
}

/** 라디오·체크박스: 고를 보기만 click()으로 (사이트의 클릭 처리도 같이 돈다) */
export function checkChoices(s: ScannedField, wanted: string[]): Undo | null {
  const want = new Set(wanted.map(norm));
  const els = s.elements as HTMLInputElement[];
  const targets = els.filter((_, i) => want.has(norm(s.field.options[i] ?? "")));
  if (targets.length !== wanted.length) return null;
  const before = els.map((e) => e.checked);
  for (const e of els) {
    const should = targets.includes(e);
    if (e.checked !== should && (should || s.field.kind === "checkbox")) e.click();
  }
  return () => {
    els.forEach((e, i) => {
      if (e.checked !== before[i]) {
        if (s.field.kind === "checkbox" || before[i]) e.click();
        else {
          e.checked = false;
          fire(e, "change");
        }
      }
    });
  };
}

/** 칸 하나 채우기. 못 넣으면 null (보기가 없을 때 등) */
export async function fillField(s: ScannedField, value: string): Promise<Undo | null> {
  const el = s.elements[0];
  switch (s.field.kind) {
    case "password":
    case "file":
    case "agree":
    case "unsupported":
      return null;
    case "select":
      if (s.field.group && s.field.level > 0 && !(await waitForOption(el, value))) return null;
      return selectOption(el, value);
    case "radio":
      return checkChoices(s, [value]);
    case "checkbox":
      return checkChoices(s, value.split(/\s*,\s*/).filter(Boolean));
    default:
      return fillText(el, value);
  }
}
