import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, afterEach, beforeEach, expect, mock, test } from "bun:test";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

const ownedDom = typeof window === "undefined";
if (ownedDom) GlobalRegistrator.register({ url: "http://localhost/" });
const previousAct = Reflect.get(globalThis, "IS_REACT_ACT_ENVIRONMENT");
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const { PreferencesView } = await import("../src/react-app/domains/settings/pages/preferences-view");
const modelConfig = await import("../src/react-app/kernel/model-config");
const { newChatDefaultModel } = await import("../src/react-app/domains/models/org-default-model");

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  window.localStorage.clear();
});

afterAll(async () => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", previousAct);
  if (ownedDom) await GlobalRegistrator.unregister();
});

const noop = () => {};

test("Preferences shows the default model with its effort, and its button opens the model picker", async () => {
  const onChangeDefaultModel = mock(noop);
  await act(async () => root.render(
    <PreferencesView busy={false} showThinking={false} onToggleShowThinking={noop} autoCompactContext={false}
      autoCompactContextBusy={false} onToggleAutoCompactContext={noop} analyticsEnabled={false} onToggleAnalytics={noop}
      followUpDefault="queue" onFollowUpDefaultChange={noop} keepAwake={false} onToggleKeepAwake={noop}
      desktopNotifications="important" onDesktopNotificationsChange={noop} linkOpenDestination="openwork"
      onLinkOpenDestinationChange={noop}
      defaultModel={{ label: "Anthropic - Claude Fable 5", effort: "Max" }} onChangeDefaultModel={onChangeDefaultModel} />,
  ));

  expect(container.textContent).toContain("Default model");
  const button = Array.from(container.querySelectorAll("button")).find((node) => node.textContent?.includes("Claude Fable 5"));
  expect(button?.textContent).toContain("Max");
  await act(async () => button?.click());
  expect(onChangeDefaultModel).toHaveBeenCalledTimes(1);
});

test("a default model chosen in Settings is what new chats start with, even over a saved workspace default", () => {
  const scope = { profileId: "profile", runtime: "desktop:", workspaceId: "ws" };
  const saved = { providerID: "acme", modelID: "saved" };
  const chosen = { providerID: "acme", modelID: "chosen" };
  modelConfig.setWorkspaceDefaultModel(scope, saved, "low");
  const saveAppDefault = mock((_model: unknown, _variant: string | null) => {});
  const newChat = () => newChatDefaultModel({
    workspaceDefault: modelConfig.readWorkspaceDefaultModel(scope), orgDefault: null, appDefault: { model: null, variant: null },
  });

  expect(modelConfig.saveNewChatDefaultModel({ scope, current: newChat(), model: chosen, behavior: "max", saveAppDefault })).toBe(true);
  expect(newChat()).toEqual({ model: chosen, variant: "max" });
  // Choosing the same model again keeps its effort; another model starts at the default effort.
  modelConfig.saveNewChatDefaultModel({ scope, current: newChat(), model: chosen, saveAppDefault });
  expect(newChat()).toEqual({ model: chosen, variant: "max" });
  modelConfig.saveNewChatDefaultModel({ scope, current: newChat(), model: saved, saveAppDefault });
  expect(newChat()).toEqual({ model: saved, variant: null });
  expect(saveAppDefault).not.toHaveBeenCalled();

  // With no workspace, the app default is what new chats use.
  modelConfig.saveNewChatDefaultModel({ scope: null, current: { model: null, variant: null }, model: chosen, behavior: "high", saveAppDefault });
  expect(saveAppDefault).toHaveBeenCalledWith(chosen, "high");
});
