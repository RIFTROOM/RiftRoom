import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { ChatWidget, type ChatWidgetLabels } from '@riftroom/ui';
import { expect } from 'storybook/test';

/**
 * Spike A-2 (ROADMAP 4.4 → ADR-0006): what really survives moving a Workspace module between the
 * Dock and the Stage in a real browser. Not a design story — a measurement with assertions.
 *
 *   A1  createPortal() into the Dock, then into the Stage (the container changes)
 *   A2  reverse portal: one stable host node, rendered once, moved with appendChild()
 *   A3  reverse portal moved with Element.moveBefore() (state-preserving DOM move, where supported)
 *   A4  a stable instance of the real ChatWidget whose `placement` changes (Dock ↔ Stage)
 *   B   plain re-render into the other slot (remount) + state kept outside React and restored
 */
const meta = { title: 'Spikes/Stable docking (ADR-0006)', parameters: { layout: 'fullscreen' } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

type Slot = 'dock' | 'stage';
/** Mount / unmount counter of a probe (methods, so components never mutate their props). */
class Lifecycle {
  mounts = 0;
  unmounts = 0;
  mounted() {
    this.mounts += 1;
  }
  unmounted() {
    this.unmounts += 1;
  }
}

/** A module stand-in: counts mounts, has an uncontrolled input and a scroll container. */
function Probe({ life }: { life: Lifecycle }) {
  useEffect(() => {
    life.mounted();
    return () => life.unmounted();
  }, [life]);
  return (
    <div>
      <input data-probe="input" aria-label="Чернетка" defaultValue="" />
      <div data-probe="scroller" style={{ height: 60, overflow: 'auto' }}>
        <div style={{ height: 600 }}>довгий вміст</div>
      </div>
    </div>
  );
}

function Slots({ children, onSlots }: { children?: ReactNode; onSlots?: (slots: Record<Slot, HTMLElement>) => void }) {
  const dock = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (dock.current && stage.current) onSlots?.({ dock: dock.current, stage: stage.current });
  }, [onSlots]);
  return (
    <div style={{ display: 'flex', gap: 8 }}>
      <aside data-slot-name="dock" ref={dock} />
      <main data-slot-name="stage" ref={stage} />
      {children}
    </div>
  );
}

/** A1 — portal whose container changes. */
function PortalSwitch({ slot, life }: { slot: Slot; life: Lifecycle }) {
  const [slots, setSlots] = useState<Record<Slot, HTMLElement> | null>(null);
  return <Slots onSlots={setSlots}>{slots && createPortal(<Probe life={life} />, slots[slot])}</Slots>;
}

/** A2 / A3 — reverse portal: rendered once into a detached host; the host node moves. */
function ReversePortal({ slot, life, move }: { slot: Slot; life: Lifecycle; move: 'append' | 'moveBefore' }) {
  const [host] = useState(() => document.createElement('div'));
  const [slots, setSlots] = useState<Record<Slot, HTMLElement> | null>(null);
  useLayoutEffect(() => {
    if (!slots) return;
    const target = slots[slot] as HTMLElement & { moveBefore?: (node: Node, child: Node | null) => void };
    if (move === 'moveBefore' && host.isConnected && typeof target.moveBefore === 'function') target.moveBefore(host, null);
    else target.append(host);
  }, [slot, slots, host, move]);
  return <Slots onSlots={setSlots}>{createPortal(<Probe life={life} />, host)}</Slots>;
}

const chatLabels: ChatWidgetLabels = {
  title: 'Чат',
  expand: 'Відкрити чат у головній області',
  collapse: 'Повернути чат на бічну панель',
  searchPlaceholder: 'Пошук розмов',
  conversations: 'Розмови',
  noConversations: 'Розмов немає',
  selectConversation: 'Оберіть розмову',
  noMessages: 'Повідомлень немає',
  messages: 'Повідомлення',
  composer: 'Повідомлення',
  composerPlaceholder: 'Напишіть повідомлення…',
  send: 'Надіслати',
  unread: (count) => `${count} непрочитаних`,
};
const conversations = [{ id: 'c1', title: 'Олексій Коваль', initials: 'ОК', preview: 'Привіт', timeLabel: '14:27' }];

/** A4 — one stable ChatWidget instance; only `placement` changes (what a portal host would keep). */
function StableChat({ placement, draft, onDraftChange }: { placement: 'stage' | 'dock-full'; draft?: string; onDraftChange?: (v: string) => void }) {
  return (
    <ChatWidget placement={placement} labels={chatLabels} conversations={conversations} activeConversationId="c1" draft={draft} onDraftChange={onDraftChange} />
  );
}

/** B — the module is rendered into whichever slot is active (remount) and restores from outside state. */
const outside = { draft: '', scrollTop: 0 };
function RemountingProbe({ life }: { life: Lifecycle }) {
  const scroller = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState(outside.draft);
  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element) return;
    element.scrollTop = outside.scrollTop;
    const save = () => {
      outside.scrollTop = element.scrollTop;
    };
    element.addEventListener('scroll', save);
    return () => element.removeEventListener('scroll', save);
  }, []);
  useEffect(() => {
    life.mounted();
    return () => life.unmounted();
  }, [life]);
  return (
    <div>
      <input
        data-probe="input"
        aria-label="Чернетка"
        value={draft}
        onChange={(event) => {
          outside.draft = event.target.value;
          setDraft(event.target.value);
        }}
      />
      <div data-probe="scroller" ref={scroller} style={{ height: 60, overflow: 'auto' }}>
        <div style={{ height: 600 }}>довгий вміст</div>
      </div>
    </div>
  );
}
function PlainSlots({ slot, life }: { slot: Slot; life: Lifecycle }) {
  return (
    <div style={{ display: 'flex', gap: 8 }}>
      <aside data-slot-name="dock">{slot === 'dock' && <RemountingProbe life={life} />}</aside>
      <main data-slot-name="stage">{slot === 'stage' && <RemountingProbe life={life} />}</main>
    </div>
  );
}

interface Measurement {
  instanceKept: boolean;
  inputKept: boolean;
  focusKept: boolean;
  scrollKept: boolean;
  inNewSlot: boolean;
  probesInDom: number;
}

/** Types into the probe, scrolls it, focuses the input, moves it once, reports what survived. */
async function measure(container: HTMLElement, render: (slot: Slot) => void, life: Lifecycle): Promise<Measurement> {
  flushSync(() => render('dock'));
  await new Promise((resolve) => requestAnimationFrame(resolve));
  const input = container.querySelector<HTMLInputElement>('[data-probe="input"]');
  const scroller = container.querySelector<HTMLElement>('[data-probe="scroller"]');
  if (!input || !scroller) throw new Error('probe not rendered');
  input.focus();
  // Typing as a user would: native value setter + input event, so controlled inputs see it too.
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, 'чернетка');
  input.dispatchEvent(new Event('input', { bubbles: true }));
  scroller.scrollTop = 200;
  scroller.dispatchEvent(new Event('scroll'));
  input.focus();
  const before = { mounts: life.mounts };
  flushSync(() => render('stage'));
  await new Promise((resolve) => requestAnimationFrame(resolve));
  const after = container.querySelector<HTMLInputElement>('[data-probe="input"]');
  const afterScroller = container.querySelector<HTMLElement>('[data-probe="scroller"]');
  return {
    instanceKept: life.mounts === before.mounts && life.unmounts === 0,
    inputKept: after?.value === 'чернетка',
    focusKept: document.activeElement === after,
    scrollKept: afterScroller?.scrollTop === 200,
    inNewSlot: !!after?.closest('[data-slot-name="stage"]'),
    probesInDom: container.querySelectorAll('[data-probe="input"]').length,
  };
}

function mountScenario(canvasElement: HTMLElement): { container: HTMLElement; root: Root; dispose: () => void } {
  const container = document.createElement('div');
  canvasElement.append(container);
  const root = createRoot(container);
  return {
    container,
    root,
    dispose: () => {
      root.unmount();
      container.remove();
    },
  };
}

export const Measurements: Story = {
  name: 'A vs B — measured',
  render: () => <output data-testid="spike-results" className="block p-4 font-mono text-caption whitespace-pre text-muted-foreground" />,
  play: async ({ canvasElement }) => {
    const results: Record<string, Measurement | Record<string, boolean | string>> = {};
    const run = async (name: string, element: (slot: Slot, life: Lifecycle) => ReactNode) => {
      const life = new Lifecycle();
      const scenario = mountScenario(canvasElement);
      results[name] = await measure(scenario.container, (slot) => scenario.root.render(element(slot, life)), life);
      scenario.dispose();
    };

    await run('A1 portal, container changes', (slot, life) => <PortalSwitch slot={slot} life={life} />);
    await run('A2 reverse portal + append', (slot, life) => <ReversePortal slot={slot} life={life} move="append" />);
    await run('A3 reverse portal + moveBefore', (slot, life) => <ReversePortal slot={slot} life={life} move="moveBefore" />);
    outside.draft = '';
    outside.scrollTop = 0;
    await run('B remount + state outside React', (slot, life) => <PlainSlots slot={slot} life={life} />);

    // A4: a stable ChatWidget instance, placement stage → dock-full → stage, draft typed in the composer.
    {
      const scenario = mountScenario(canvasElement);
      flushSync(() => scenario.root.render(<StableChat placement="stage" />));
      const textarea = scenario.container.querySelector('textarea');
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
      setter?.call(textarea, 'чернетка');
      textarea?.dispatchEvent(new Event('input', { bubbles: true }));
      flushSync(() => scenario.root.render(<StableChat placement="dock-full" />));
      const composerInDock = !!scenario.container.querySelector('textarea');
      flushSync(() => scenario.root.render(<StableChat placement="stage" />));
      const uncontrolledKept = scenario.container.querySelector('textarea')?.value === 'чернетка';
      // Same, with the draft held outside the widget (controlled `draft` prop).
      let draft = '';
      const renderControlled = (placement: 'stage' | 'dock-full') =>
        flushSync(() => scenario.root.render(<StableChat placement={placement} draft={draft} onDraftChange={(v) => (draft = v)} />));
      renderControlled('stage');
      const controlled = scenario.container.querySelector('textarea');
      setter?.call(controlled, 'зовнішня');
      controlled?.dispatchEvent(new Event('input', { bubbles: true }));
      renderControlled('dock-full');
      renderControlled('stage');
      const controlledKept = scenario.container.querySelector('textarea')?.value === 'зовнішня';
      results['A4 stable ChatWidget, placement changes'] = {
        composerExistsInDock: composerInDock,
        uncontrolledDraftKept: uncontrolledKept,
        externalDraftKept: controlledKept,
      };
      scenario.dispose();
    }
    results.environment = {
      moveBefore: typeof (Element.prototype as { moveBefore?: unknown }).moveBefore === 'function' ? 'supported' : 'absent',
      startViewTransition: typeof (document as { startViewTransition?: unknown }).startViewTransition === 'function' ? 'supported' : 'absent',
      userAgent: navigator.userAgent,
    };

    const output = canvasElement.querySelector('[data-testid="spike-results"]');
    if (output) output.textContent = JSON.stringify(results, null, 2);

    const a1 = results['A1 portal, container changes'] as Measurement;
    const a2 = results['A2 reverse portal + append'] as Measurement;
    const b = results['B remount + state outside React'] as Measurement;
    const a4 = results['A4 stable ChatWidget, placement changes'] as Record<string, boolean>;
    // Facts the decision relies on (stable across browsers and headless runs):
    await expect(a1.instanceKept).toBe(false); // changing the portal container remounts the subtree
    await expect(a2.instanceKept).toBe(true); // a stable host keeps the instance…
    await expect(a2.inputKept).toBe(true); // …and uncontrolled DOM state
    await expect(b.instanceKept).toBe(false); // B remounts by design…
    await expect(b.inputKept).toBe(true); // …but restores the draft…
    await expect(b.scrollKept).toBe(true); // …and the scroll position from outside state
    for (const m of [a1, a2, b]) await expect(m.probesInDom).toBe(1); // never two copies
    await expect(a4.composerExistsInDock).toBe(false); // ChatWidget renders a different tree per placement:
    await expect(a4.uncontrolledDraftKept).toBe(false); // a stable instance does NOT keep the composer draft
    await expect(a4.externalDraftKept).toBe(true); // state outside the widget does
  },
};
