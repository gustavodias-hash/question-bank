import assert from "node:assert/strict";
import test, { after } from "node:test";
import { act, createElement as h, isValidElement, type ComponentProps, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { focusReturnsTo, settle } from "./helpers/settle.ts";
import { installShellDom } from "./helpers/shell-dom.ts";
import { loadUi } from "./helpers/ui-module.ts";
import { assertBusy } from "./helpers/busy.ts";

// Before the components: Radix looks for a document when it loads, and the dialogs render here.
const env = installShellDom();
after(() => env.cleanup());

const { Button, buttonVariants } = loadUi<typeof import("../components/ui/button.tsx")>("components/ui/button.tsx");
const { Input } = loadUi<typeof import("../components/ui/input.tsx")>("components/ui/input.tsx");
const { Textarea } = loadUi<typeof import("../components/ui/textarea.tsx")>("components/ui/textarea.tsx");
const { NativeSelect, NativeSelectOption } = loadUi<typeof import("../components/ui/native-select.tsx")>("components/ui/native-select.tsx");
const { Checkbox } = loadUi<typeof import("../components/ui/checkbox.tsx")>("components/ui/checkbox.tsx");
const { RadioGroup, RadioGroupItem } = loadUi<typeof import("../components/ui/radio-group.tsx")>("components/ui/radio-group.tsx");
const { Select, SelectTrigger, SelectValue } = loadUi<typeof import("../components/ui/select.tsx")>("components/ui/select.tsx");
const { Dialog, DialogContent, DialogHeader } = loadUi<typeof import("../components/ui/dialog.tsx")>("components/ui/dialog.tsx");
const { Sheet, SheetContent, SheetHeader } = loadUi<typeof import("../components/ui/sheet.tsx")>("components/ui/sheet.tsx");
const { PopoverContent } = loadUi<typeof import("../components/ui/popover.tsx")>("components/ui/popover.tsx");
const { AlertDialog, AlertDialogContent } = loadUi<typeof import("../components/ui/alert-dialog.tsx")>("components/ui/alert-dialog.tsx");
const { Card, CardContent } = loadUi<typeof import("../components/ui/card.tsx")>("components/ui/card.tsx");
const { Badge } = loadUi<typeof import("../components/ui/badge.tsx")>("components/ui/badge.tsx");
const { Alert, AlertTitle, AlertDescription } = loadUi<typeof import("../components/ui/alert.tsx")>("components/ui/alert.tsx");
const { Table, TableBody, TableRow, TableCell } = loadUi<typeof import("../components/ui/table.tsx")>("components/ui/table.tsx");

type Props = Record<string, unknown> & { children?: ReactNode };
function findSlot(node: ReactNode, slot: string): ReactElement<Props> | undefined {
  if (Array.isArray(node)) {
    for (const item of node) { const found = findSlot(item, slot); if (found) return found; }
  }
  if (!isValidElement<Props>(node)) return;
  return node.props["data-slot"] === slot ? node : findSlot(node.props.children, slot);
}

test("Button preserves a safe type, explicit submit/reset and asChild as a native link", () => {
  assert.match(renderToStaticMarkup(h(Button, null, "Salvar")), /type="button"/);
  for (const type of ["submit", "reset"] as const)
    assert.match(renderToStaticMarkup(h(Button, { type }, "Ação")), new RegExp(`type="${type}"`));
  const link = renderToStaticMarkup(h(Button, { asChild: true }, h("a", { href: "/practice" }, "Resolver")));
  assert.match(link, /^<a /);
  assert.match(link, /href="\/practice"/);
  assert.doesNotMatch(link, /type="button"|<button/);
});

test("Button forwards the event, ref, disabled and aria-busy without new action logic", () => {
  let clicks = 0;
  const onClick = () => { clicks++; };
  const ref = { current: null };
  const element = Button({ onClick, ref, disabled: true, "aria-busy": true, children: "Salvando" });
  assert.equal(element.props.onClick, onClick);
  assert.equal(element.props.ref, ref);
  assert.equal(element.props.disabled, true);
  assert.equal(element.props["aria-busy"], true);
  assert.equal(clicks, 0, "render não executa a ação");
});

test("public Button variants and sizes stay available and className wins in the layout", () => {
  const label = "Confirmar/importar as 120 questões selecionadas em revisão";
  for (const variant of ["default", "destructive", "outline", "secondary", "ghost", "link"] as const) {
    for (const size of ["default", "xs", "sm", "lg", "icon", "icon-xs", "icon-sm", "icon-lg"] as const) {
      const html = renderToStaticMarkup(h(Button, { variant, size, className: "w-full" }, label));
      assert.match(html, new RegExp(`data-variant="${variant}"`));
      assert.match(html, new RegExp(`data-size="${size}"`));
      assert.match(html, /w-full/);
      assert.ok(html.includes(label));
    }
  }
  assert.match(buttonVariants({ variant: "default" }), /active:bg-primary-active/);
  assert.doesNotMatch(buttonVariants({ size: "default" }), /(?:^| )h-\d/);
  assert.match(Button({ className: "min-h-12 px-8", children: "Salvar" }).props.className, /min-h-12/);
  assert.doesNotMatch(Button({ className: "min-h-12" }).props.className, /min-h-\[var\(--control-height\)\]/);
});

test("fields preserve value, Unicode, validation and controlled callbacks", () => {
  const onChange = () => {};
  const input = Input({ value: "João — 2026", onChange, type: "text", required: true, "aria-invalid": true, id: "title" });
  assert.equal(input.props.value, "João — 2026");
  assert.equal(input.props.onChange, onChange);
  const html = renderToStaticMarkup(input);
  assert.match(html, /required=""/);
  assert.match(html, /aria-invalid="true"/);
  assert.match(html, /value="João — 2026"/);
  assert.match(renderToStaticMarkup(h(Input, { type: "file", accept: ".txt", disabled: true })), /type="file".*accept=".txt"/);
});

test("Textarea keeps literal multi-line text and HTML/Markdown without transforming the content", () => {
  const value = "Título\n\nParágrafo — ação 中文\n**literal** <b>texto</b>\n  código();";
  const element = Textarea({ defaultValue: value, rows: 12, name: "content" });
  assert.equal(element.props.defaultValue, value);
  assert.equal(element.props.rows, 12);
  const html = renderToStaticMarkup(element);
  assert.match(html, /Título\n\nParágrafo — ação 中文\n\*\*literal\*\* &lt;b&gt;texto&lt;\/b&gt;/);
  assert.doesNotMatch(html, /<b>texto<\/b>/);
});

test("NativeSelect stays a native select, with the existing name, options and selection", () => {
  const html = renderToStaticMarkup(h(NativeSelect, { name: "year", defaultValue: "2026", required: true },
    h(NativeSelectOption, { value: "2025" }, "2025"), h(NativeSelectOption, { value: "2026" }, "2026")));
  assert.match(html, /<select[^>]*name="year"/);
  assert.match(html, /value="2026" selected=""/);
  assert.match(html, /data-slot="native-select-icon"/);
});

test("Radix Checkbox preserves the mixed, checked and disabled states and external control", () => {
  for (const [checked, aria] of [[true, "true"], [false, "false"], ["indeterminate", "mixed"]] as const) {
    const html = renderToStaticMarkup(h(Checkbox, { checked, onCheckedChange: () => {}, "aria-label": "Selecionar questão" }));
    assert.match(html, /role="checkbox"/);
    assert.match(html, new RegExp(`aria-checked="${aria}"`));
    assert.match(html, /aria-label="Selecionar questão"/);
  }
  assert.match(renderToStaticMarkup(h(Checkbox, { disabled: true, "aria-label": "Bloqueada" })), /disabled=""/);
});

test("Radix RadioGroup keeps selection by value, semantics and the primitive keyboard support", () => {
  const html = renderToStaticMarkup(h(RadioGroup, { value: "B", orientation: "vertical", onValueChange: () => {}, "aria-label": "Alternativas" },
    h(RadioGroupItem, { value: "A", "aria-label": "Alternativa A" }),
    h(RadioGroupItem, { value: "B", "aria-label": "Alternativa B" })));
  assert.match(html, /role="radiogroup"/);
  assert.match(html, /role="radio" aria-checked="false"/);
  assert.match(html, /role="radio" aria-checked="true"/);
  assert.match(html, /data-orientation="vertical"/);
  // SSR verifies the contract only; arrow keys require a real browser.
});

test("Radix Select stays controlled and the trigger keeps aria and the disabled state", () => {
  const html = renderToStaticMarkup(h(Select, { value: "2026", onValueChange: () => {}, disabled: true },
    h(SelectTrigger, { "aria-label": "Ano" }, h(SelectValue, { placeholder: "Todos os anos" }))));
  assert.match(html, /role="combobox"/);
  assert.match(html, /aria-expanded="false"/);
  assert.match(html, /aria-label="Ano"/);
  assert.match(html, /disabled=""/);
});

/** Renders on the page, runs the check and unmounts. */
async function onPage(element: ReactElement, check: () => Promise<void> | void) {
  const { createRoot } = await import("react-dom/client");
  const root = createRoot(env.document.querySelector("#test-root")!);
  await act(async () => { root.render(element); });
  try { await check(); } finally {
    // Radix gives the focus back in a setTimeout(0) after the unmount.
    await act(async () => { root.unmount(); await new Promise((resolve) => setTimeout(resolve, 0)); });
  }
}
const pressEscape = (target: HTMLElement) => act(async () => {
  target.dispatchEvent(new env.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
});
const slotOnPage = (slot: string) => env.document.querySelector<HTMLElement>(`[data-slot=${slot}]`);

test("Dialog, Sheet and AlertDialog forward focus/Escape callbacks to the same primitive", async () => {
  const calls: string[] = [];
  const callbacks = {
    onOpenAutoFocus: () => { calls.push("open"); },
    onCloseAutoFocus: () => { calls.push("close"); },
    onEscapeKeyDown: () => { calls.push("escape"); },
  };
  const cases = [
    [h(Dialog, { defaultOpen: true }, h(DialogContent, { ...callbacks }, "Texto")), "dialog-content"],
    [h(Sheet, { defaultOpen: true }, h(SheetContent, { ...callbacks, side: "left" }, "Menu")), "sheet-content"],
    [h(AlertDialog, { defaultOpen: true }, h(AlertDialogContent, { ...callbacks, size: "sm" }, "Confirmação")), "alert-dialog-content"],
  ] as const;
  for (const [tree, slot] of cases) {
    calls.length = 0;
    await onPage(tree, async () => {
      const element = slotOnPage(slot);
      assert.ok(element, slot);
      assert.doesNotMatch(element.className, /animate-|duration-500/);
      assert.deepEqual(calls, ["open"], slot);
      await pressEscape(element);
      await settle(() => calls.includes("close"));
      assert.equal(slotOnPage(slot), null, slot);
      assert.deepEqual(calls, ["open", "escape", "close"], slot);
    });
  }
});

test("a dialog opened from state returns the focus to what had it, or to the content when it is gone", async () => {
  const opener = env.document.createElement("button");
  const content = Object.assign(env.document.createElement("div"), { id: "conteudo", tabIndex: -1 });
  for (const [removeOpener, expected] of [[false, opener], [true, content]] as const) {
    for (const element of [opener, content]) env.document.body.appendChild(element);
    opener.focus();
    await onPage(h(AlertDialog, { defaultOpen: true }, h(AlertDialogContent, null, "Confirmação")), async () => {
      if (removeOpener) opener.remove();
      await pressEscape(slotOnPage("alert-dialog-content")!);
      await focusReturnsTo(expected);
      assert.equal(env.document.activeElement, expected);
    });
  }
  opener.remove();
  content.remove();
});

test("a busy Button ignores the click and stays focusable, and does not submit", async () => {
  let clicks = 0, submits = 0;
  const onClick = () => { clicks++; };
  await onPage(h("form", { onSubmit: (event) => { event.preventDefault(); submits++; } }, h(Button, { busy: true, type: "submit", onClick }, "Salvando")), () => {
    const button = slotOnPage("button") as HTMLButtonElement;
    assertBusy(button);
    button.focus();
    assert.equal(env.document.activeElement, button);
    assert.deepEqual([clicks, submits], [0, 0]);
  });
});

test("Popover preserves Radix collision/focus and origin, with width limited to the viewport", () => {
  const onCloseAutoFocus = () => {};
  const tree = PopoverContent({ side: "bottom", align: "start", sideOffset: 8, avoidCollisions: true, onCloseAutoFocus });
  const content = findSlot(tree, "popover-content");
  assert.ok(content);
  assert.equal(content.props.onCloseAutoFocus, onCloseAutoFocus);
  assert.equal(content.props.avoidCollisions, true);
  assert.equal(content.props.align, "start");
  assert.equal(content.props.sideOffset, 8);
  assert.match(String(content.props.className), /radix-popover-content-transform-origin/);
  assert.match(String(content.props.className), /max-w-\[calc\(100vw-2rem\)\]/);
});

test("close has a 44px target and a conditional gap in the title, without changing showCloseButton", async () => {
  const page = (content: ReactElement) => h(Dialog, { defaultOpen: true }, content);
  await onPage(page(h(DialogContent, null, "Título longo")), () => {
    const close = slotOnPage("dialog-close");
    assert.ok(close);
    assert.match(close.className, /size-11/);
  });
  await onPage(page(h(DialogContent, { showCloseButton: false })), () => {
    assert.ok(slotOnPage("dialog-content"));
    assert.equal(slotOnPage("dialog-close"), null);
  });
  assert.match(DialogHeader({}).props.className, /group-has-data-\[slot=dialog-close\]\/dialog-content:pr-10/);
  await onPage(h(Sheet, { defaultOpen: true }, h(SheetContent, null, "Navegação")), () => assert.ok(slotOnPage("sheet-close")));
  await onPage(h(Sheet, { defaultOpen: true }, h(SheetContent, { showCloseButton: false })), () => {
    assert.ok(slotOnPage("sheet-content"));
    assert.equal(slotOnPage("sheet-close"), null);
  });
  assert.match(SheetHeader({}).props.className, /group-has-data-\[slot=sheet-close\]\/sheet-content:pr-14/);
});

test("Card, Badge and Alert preserve long content, actions and states without a fixed-height box", () => {
  const label = "Campos de destinatários (Para, Cc e Cco) — revisão de classificação e vínculos";
  const card = renderToStaticMarkup(h(Card, { className: "study-sheet" }, h(CardContent, null, label)));
  assert.ok(card.includes(label));
  assert.doesNotMatch(card, /max-h-|line-clamp|truncate/);
  const badge = renderToStaticMarkup(h(Badge, { asChild: true, variant: "outline" }, h("a", { href: "/questoes" }, "Em revisão")));
  assert.match(badge, /^<a /);
  assert.match(badge, /whitespace-nowrap/);
  const alert = renderToStaticMarkup(h(Alert, { variant: "destructive" }, h(AlertTitle, null, label), h(AlertDescription, null, "Erro: confira o título informado.")));
  assert.match(alert, /role="alert"/);
  assert.match(alert, /tone-error/);
  assert.ok(alert.includes(label));
});

test("Table preserves the semantic table, data-label, checkbox and complete difficult data", () => {
  const label = "Interpretação de textos — relações de sentido e referenciação";
  const rowProps: ComponentProps<typeof TableRow> & { "data-state": string } = { "data-state": "selected" };
  const cell = (label: string, children: ReactNode) => {
    const props: ComponentProps<typeof TableCell> & { "data-label": string } = { "data-label": label };
    return h(TableCell, props, children);
  };
  const html = renderToStaticMarkup(h(Table, { className: "responsive-table" }, h(TableBody, null,
    h(TableRow, rowProps,
      cell("Seleção", h(Checkbox, { checked: true, "aria-label": "Selecionar Q10000" })),
      cell("ID", "Q10000"), cell("Classificação", label)))));
  assert.match(html, /<table /);
  assert.match(html, /<tbody /);
  assert.match(html, /data-state="selected"/);
  assert.match(html, /data-label="Classificação"/);
  assert.ok(html.includes(label));
  assert.match(html, /Q10000/);
});
