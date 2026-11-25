import type { Meta, StoryObj } from '@storybook/react-vite';
import { Badge, Button, Input, Label } from '@riftroom/ui';

/**
 * D-13 — how loud is the main action? DECIDED 2026-11-25: B (now the default `primary`).
 * A — filled Cyan Ion (overridden locally with the signal colour, for the record).
 * B — near-white fill; cyan only for focus, active indicators, counters and the Rift.
 */
const meta = {
  title: 'Prototypes/Primary action',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

function Panel({ label, primaryClassName }: { label: string; primaryClassName?: string }) {
  return (
    <section aria-label={label} className="flex flex-col gap-6 rounded-xl border bg-surface-1 p-8">
      <p className="text-caption font-medium tracking-eyebrow text-muted-foreground uppercase">{label}</p>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${label}-email`}>Email</Label>
        <Input id={`${label}-email`} type="email" autoComplete="email" defaultValue="taras@riftroom.app" />
      </div>
      <Button className={primaryClassName}>Увійти</Button>
      <div className="flex items-center gap-3">
        <Button variant="outline">Скасувати</Button>
        <Button variant="ghost">Забули пароль?</Button>
        <Badge variant="count" aria-label="2 непрочитані">
          2
        </Badge>
      </div>
    </section>
  );
}

export const Comparison: Story = {
  name: 'A vs B',
  render: () => (
    <div className="grid min-h-dvh items-center gap-6 bg-background p-10 md:grid-cols-2">
      <Panel
        label="A · Cyan-заливка (відхилено)"
        primaryClassName="bg-signal text-signal-foreground hover:bg-signal/90"
      />
      <Panel label="B · Світла заливка, cyan лише для станів ✓" />
    </div>
  ),
};
