import type { Preview } from '@storybook/react-vite';
import { themes } from 'storybook/theming';
import { TooltipProvider } from '@riftroom/ui';
import '@riftroom/ui/styles.css';

// Same document setup as apps/web/index.html: Ukrainian UI, dark-only theme (DESIGN D-10).
document.documentElement.lang = 'uk';
document.documentElement.classList.add('dark');

const preview: Preview = {
  parameters: {
    layout: 'centered',
    options: {
      storySort: { order: ['Foundations', 'Prototypes', 'Components', 'Rift', '*'] },
    },
    docs: { theme: themes.dark },
    // axe violations fail the story test (Vitest addon) instead of only showing in the panel.
    a11y: { test: 'error' },
    controls: { matchers: { color: /(background|color)$/i, date: /Date$/i } },
  },
  decorators: [
    (Story) => (
      <TooltipProvider>
        <Story />
      </TooltipProvider>
    ),
  ],
};

export default preview;
