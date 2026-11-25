import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  Avatar,
  AvatarFallback,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  CircleCheck,
  Input,
  Separator,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@riftroom/ui';
import { expect, userEvent, within } from 'storybook/test';

const meta = {
  title: 'Primitives/Overview',
  parameters: { layout: 'padded' },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** Every base shadcn/ui primitive of this stage on RIFTROOM tokens, including Cyrillic (ґ є і ї). */
export const AllPrimitives: Story = {
  render: () => (
    <Card className="w-96">
      <CardHeader>
        <CardTitle>Ґанок · Єнот · Їжак · Ірина</CardTitle>
        <CardDescription>Inter Variable з українською кирилицею</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <Avatar>
            <AvatarFallback>ТК</AvatarFallback>
          </Avatar>
          <span className="text-sm">Тарас Ковальчук</span>
          <Badge>
            <CircleCheck aria-hidden="true" />
            Online
          </Badge>
          <Badge variant="secondary">Host</Badge>
        </div>
        <Separator />
        <div className="flex flex-col gap-2 text-sm">
          <label htmlFor="story-email">Email</label>
          <Input id="story-email" type="email" autoComplete="email" placeholder="you@riftroom.app" />
        </div>
      </CardContent>
      <CardFooter className="justify-end gap-2">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost">Підказка</Button>
          </TooltipTrigger>
          <TooltipContent>Відкрити чат у головній області</TooltipContent>
        </Tooltip>
        <Button>Зберегти</Button>
      </CardFooter>
    </Card>
  ),
  play: async ({ canvas, canvasElement }) => {
    const title = canvas.getByText('Ґанок · Єнот · Їжак · Ірина');
    await expect(getComputedStyle(title).fontFamily).toContain('Inter Variable');
    // The self-hosted Cyrillic face of Inter Variable is served by our own build and loads (no CDN).
    const faces = await document.fonts.load('16px "Inter Variable"', 'ҐґЄєІіЇї');
    await expect(faces.length).toBeGreaterThan(0);
    await expect(faces.every((face) => face.status === 'loaded')).toBe(true);
    await expect(document.fonts.check('16px "Inter Variable"', 'ҐґЄєІіЇї')).toBe(true);

    await userEvent.type(canvas.getByRole('textbox', { name: 'Email' }), 'тест@riftroom.app');
    await expect(canvas.getByRole('textbox', { name: 'Email' })).toHaveValue('тест@riftroom.app');

    // Tooltip opens on hover and is rendered in a portal outside the story root.
    // (userEvent dispatches the events itself, so this also works when the preview iframe is not focused.)
    await userEvent.hover(canvas.getByRole('button', { name: 'Підказка' }));
    const body = within(canvasElement.ownerDocument.body);
    await expect(await body.findByRole('tooltip')).toHaveTextContent('Відкрити чат у головній області');
  },
};
