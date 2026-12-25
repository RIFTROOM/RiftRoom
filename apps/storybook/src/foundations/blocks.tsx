// Visual building blocks for the MDX foundations. Values are read from the live CSS custom properties,
// so the documentation always shows what the components actually render.
import { contrastOn, contrastRequirements, parseColor, semanticColorTokens, type Ground } from '@riftroom/ui/tokens';
import { durations, easings } from '@riftroom/ui/motion';

/** Reads resolved custom properties synchronously; the stylesheet is loaded by preview before rendering. */
function useCssVars(names: readonly string[]): Record<string, string> {
  const style = getComputedStyle(document.documentElement);
  return Object.fromEntries(names.map((name) => [name, style.getPropertyValue(name).trim()]));
}

/** The brightest the backdrop can be under text: what tokens.test.ts checks (AppBackdrop darkens anything lighter). */
const PAGE = 'rgb(72 72 72 / 1)';

const ratioOf = (values: Record<string, string>, fg: string, on: readonly Ground[]) => {
  try {
    return contrastOn(parseColor(values[fg] ?? ''), on.map((name) => parseColor(name === 'page' ? PAGE : (values[name] ?? ''))));
  } catch {
    return undefined;
  }
};
/** The same layers as a CSS background: the last one on top. */
const layers = (on: readonly Ground[]) =>
  on
    .map((name) => (name === 'page' ? PAGE : `var(${name})`))
    .toReversed()
    .map((color) => `linear-gradient(${color}, ${color})`)
    .join(', ');

export function ColorSwatches() {
  const values = useCssVars(semanticColorTokens.map((t) => t.name));
  return (
    <div className="sb-unstyled grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-4">
      {semanticColorTokens.map((token) => (
        <figure key={token.name} className="m-0 overflow-hidden rounded-lg border bg-surface-1">
          <div className="h-20 border-b" style={{ background: `var(${token.name})` }} />
          <figcaption className="flex flex-col gap-1 p-3">
            <code className="text-meta text-foreground">{token.name}</code>
            <span className="text-caption text-muted-foreground">{token.role}</span>
            <span className="text-caption text-muted-foreground tabular-nums">{values[token.name] ?? '…'}</span>
          </figcaption>
        </figure>
      ))}
    </div>
  );
}

export function ContrastTable() {
  const names = [...new Set(contrastRequirements.flatMap(({ fg, on }) => [fg, ...on.filter((name) => name !== 'page')]))];
  const values = useCssVars(names);
  return (
    <table className="sb-unstyled w-full border-collapse text-body">
      <thead>
        <tr className="text-left text-muted-foreground">
          <th className="py-2 font-medium">Пара</th>
          <th className="py-2 font-medium">Зразок</th>
          <th className="py-2 font-medium">Контраст</th>
          <th className="py-2 font-medium">Мінімум</th>
        </tr>
      </thead>
      <tbody>
        {contrastRequirements.map(({ fg, on, min }) => {
          const ratio = ratioOf(values, fg, on);
          return (
            <tr key={`${fg}-${on.join('-')}`} className="border-t">
              <td className="py-2">
                <code>{fg}</code> на <code>{on.map((name) => (name === 'page' ? 'фон' : name)).join(' › ')}</code>
              </td>
              <td className="py-2">
                <span className="rounded-md px-3 py-1" style={{ color: `var(${fg})`, background: layers(on) }}>
                  Ґє Аа 123
                </span>
              </td>
              <td className="py-2 tabular-nums">{ratio ? `${ratio.toFixed(2)} : 1` : '…'}</td>
              <td className="py-2 tabular-nums">
                {min} : 1 {ratio !== undefined && (ratio >= min ? '✓' : '✗')}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

const typeScale = [
  ['text-hero', '48 / 52', 'Головні екрани, порожні стани'],
  ['text-display', '36 / 42', 'Заголовки розділів у Stage'],
  ['text-headline', '28 / 34', 'Заголовки модулів у Stage'],
  ['text-title', '22 / 28', 'Заголовки віджетів'],
  ['text-lead', '18 / 26', 'Назва треку, акценти'],
  ['text-base', '16 / 24', 'Поля вводу на мобільних'],
  ['text-chat', '15 / 22', 'Повідомлення чату'],
  ['text-body', '14 / 20', 'Базовий текст віджетів'],
  ['text-meta', '13 / 18', 'Метадані, wordmark'],
  ['text-caption', '12 / 16', 'Час, лічильники, eyebrow'],
] as const;

export function TypeScale() {
  return (
    <div className="sb-unstyled flex flex-col">
      {typeScale.map(([utility, size, use]) => (
        <div key={utility} className="grid grid-cols-[160px_90px_1fr] items-baseline gap-4 border-t py-3">
          <code className="text-meta">{utility}</code>
          <span className="text-caption text-muted-foreground tabular-nums">{size}</span>
          <div className="min-w-0">
            <p className={`${utility} truncate`}>Ґанок · Єнот · Їжак · Ірина</p>
            <p className="text-caption text-muted-foreground">{use}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

export function SpacingScale() {
  const steps = [1, 2, 3, 4, 5, 6, 8, 10, 12, 16];
  return (
    <div className="sb-unstyled flex flex-col gap-2">
      {steps.map((step) => (
        <div key={step} className="flex items-center gap-4">
          <code className="w-16 text-meta">{step}</code>
          <span className="w-14 text-caption text-muted-foreground tabular-nums">{step * 4}px</span>
          <span className="h-3 rounded-sm bg-signal-muted" style={{ width: `${step * 4}px` }} />
        </div>
      ))}
    </div>
  );
}

export function RadiiScale() {
  const radii = [
    ['rounded-md', '6px', 'Кнопки, поля'],
    ['rounded-lg', '10px', 'Оверлеї, рядки, обкладинки'],
    ['rounded-xl', '16px', 'Віджети Dock, діалоги'],
    ['rounded-full', '—', 'Аватари, pill-пошук, лічильники'],
  ] as const;
  return (
    <div className="sb-unstyled grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-4">
      {radii.map(([utility, value, use]) => (
        <figure key={utility} className="m-0 flex flex-col gap-3">
          <div className={`h-24 border bg-surface-2 ${utility}`} />
          <figcaption className="text-caption text-muted-foreground">
            <code className="text-meta text-foreground">{utility}</code> · {value}
            <br />
            {use}
          </figcaption>
        </figure>
      ))}
    </div>
  );
}

export function MotionTokens() {
  const rows = [
    ['duration-fast', `${durations.fast * 1000} мс`, 'hover, натискання, фокус'],
    ['duration-base', `${durations.base * 1000} мс`, 'меню, toast'],
    ['duration-layout', `${durations.layout * 1000} мс`, 'переїзд модулів у Workspace'],
    ['ease-out', `cubic-bezier(${easings.out.join(', ')})`, 'появи й переїзди'],
    ['ease-in-out', `cubic-bezier(${easings.inOut.join(', ')})`, 'симетричні переходи'],
  ] as const;
  return (
    <table className="sb-unstyled w-full border-collapse text-body">
      <tbody>
        {rows.map(([name, value, use]) => (
          <tr key={name} className="border-t">
            <td className="py-2">
              <code>{name}</code>
            </td>
            <td className="py-2 tabular-nums">{value}</td>
            <td className="py-2 text-muted-foreground">{use}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
