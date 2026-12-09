import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, afterEach, beforeEach, expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

const ownedDom = typeof window === "undefined";
if (ownedDom) GlobalRegistrator.register({ url: "http://localhost/" });
const previousAct = Reflect.get(globalThis, "IS_REACT_ACT_ENVIRONMENT");
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const { SidePanel } = await import("../src/react-app/domains/session/panel/side-panel");
const { SIDE_CHAT_TAB_ID, usePanelTabStore } = await import("../src/react-app/domains/session/panel/panel-tab-store");

const sessionId = "titlebar-buttons";
let container: HTMLDivElement;
let root: Root;
let queries: QueryClient;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});

afterEach(async () => {
  await act(async () => root.unmount());
  await act(async () => usePanelTabStore.getState().clearSession(sessionId));
  queries.clear();
  container.remove();
});

afterAll(async () => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", previousAct);
  if (ownedDom) await GlobalRegistrator.unregister();
});

// In the title bar the row is a window drag region, so Electron treats a press
// on any part of it as the start of a window drag unless the pressed element,
// or a parent inside the row, opts out with `titlebar-no-drag`.
function opensOutsideDragRegion(button: HTMLElement, row: HTMLElement) {
  for (let node: HTMLElement | null = button; node && node !== row; node = node.parentElement) {
    if (node.classList.contains("titlebar-no-drag")) return true;
  }
  return false;
}

test("every button in the side panel's title bar row can be clicked", async () => {
  await act(async () => usePanelTabStore.getState().openTab(sessionId, { id: SIDE_CHAT_TAB_ID, type: "side-chat", label: "Side chat" }));
  await act(async () => root.render(
    <QueryClientProvider client={queries}>
      <SidePanel sessionId={sessionId} client={null} workspaceId={null} workspaceRoot="/fixture"
        onClose={() => {}} onOpenFiles={() => {}} onShowEmptyChooser={() => {}} emptyView="chooser"
        titlebar compactChrome sideChat={{ content: <p>Side chat</p>, onOpen: () => {} }} />
    </QueryClientProvider>,
  ));

  const row = container.querySelector<HTMLElement>("[data-panel-titlebar]");
  expect(row?.className).toContain("electron:titlebar-drag");
  const buttons = Array.from(row?.querySelectorAll<HTMLElement>("button") ?? []);
  const label = (button: HTMLElement) => button.getAttribute("aria-label") ?? button.textContent?.trim() ?? "";
  // The new-tab "+" sits between the tabs and the close button.
  expect(buttons.map(label)).toContain("Choose panel destination");
  expect(buttons.map(label)).toContain("Close side panel");
  expect(buttons.filter(button => !opensOutsideDragRegion(button, row!)).map(label)).toEqual([]);
});
