import type { CSSProperties } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';

/**
 * D-3 — typography (DESIGN §2.3, §9). DECIDED 2026-11-25: B (now the global default).
 * A: Inter Variable only, text optical size everywhere (optical sizing forced off here).
 * B: the same Inter Variable with optical sizing on — large sizes switch to the "Display" cut.
 * Both use the already installed, self-hosted font: no extra family, no CDN.
 */
const meta = {
  title: 'Prototypes/D-3 Типографіка',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

function Specimen({ label, note, opticalSizing }: { label: string; note: string; opticalSizing: 'none' | 'auto' }) {
  return (
    <section
      aria-label={label}
      data-optical-sizing={opticalSizing}
      className="flex min-w-0 flex-col gap-10 rounded-xl border bg-surface-1 p-10"
      style={{ fontOpticalSizing: opticalSizing } as CSSProperties}
    >
      <header className="flex min-h-16 flex-col gap-1">
        <p className="text-caption font-medium tracking-eyebrow text-muted-foreground uppercase">{label}</p>
        <p className="text-body text-muted-foreground">{note}</p>
      </header>

      <p className="text-meta font-light tracking-wordmark">RIFTROOM</p>

      <div className="flex flex-col gap-4">
        <h2 className="text-hero font-semibold">Слухайте разом.</h2>
        <p className="text-display font-medium">Ґанок, Єва, Їжак, Ірина</p>
        <p className="text-headline font-medium">Кімнати прослуховування</p>
        <p className="text-title">Чат · Музика</p>
      </div>

      <div className="flex flex-col gap-3">
        <p className="text-caption font-medium tracking-eyebrow text-muted-foreground uppercase">Зараз грає</p>
        <p className="text-lead font-medium">Midnight Echo</p>
        <p className="text-chat">Слухаєш цей альбом? Ввечері збираємось у кімнаті о 21:00 — ґ, є, і, ї.</p>
        <p className="text-body text-muted-foreground">
          Вторинний текст 14px: друзі, черга відтворення, налаштування сповіщень.
        </p>
        <p className="text-meta text-muted-foreground tabular-nums">2:48 / 6:21 · 14:27 · 1 024 прослуховування</p>
      </div>
    </section>
  );
}

/** Side by side: the difference is only visible from ~28px up (headlines, display, hero). */
export const Comparison: Story = {
  name: 'A vs B',
  render: () => (
    <div className="grid min-h-dvh gap-6 bg-background p-8 lg:grid-cols-2">
      <Specimen
        label="A · Inter (текстовий зріз)"
        note="Optical sizing вимкнено: усі розміри — текстовий зріз. Відхилено на користь B."
        opticalSizing="none"
      />
      <Specimen
        label="B · Inter + Display-зріз (opsz) ✓ затверджено"
        note="Великі розміри автоматично беруть Display-зріз: щільніші літери, тонші проміжки. +36 kB шрифтів."
        opticalSizing="auto"
      />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const [a, b] = canvasElement.querySelectorAll<HTMLElement>('[data-optical-sizing]');
    await expect(getComputedStyle(a as HTMLElement).fontOpticalSizing).toBe('none');
    await expect(getComputedStyle(b as HTMLElement).fontOpticalSizing).toBe('auto');
    // Cyrillic display glyphs come from the self-hosted opsz face.
    const faces = await document.fonts.load('600 48px "Inter Variable"', 'ҐЄЇІ');
    await expect(faces.length).toBeGreaterThan(0);
  },
};
