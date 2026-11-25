import { addons } from 'storybook/manager-api';
import { create } from 'storybook/theming';

// Dark Storybook chrome so the design system is reviewed in the context it is designed for.
addons.setConfig({
  theme: create({
    base: 'dark',
    brandTitle: 'RIFTROOM · Design System',
    appBg: '#08090b',
    appContentBg: '#060606',
    appBorderColor: '#25292e',
    barBg: '#0e1012',
    colorSecondary: '#39ddf0',
    fontBase: '"Inter Variable", ui-sans-serif, system-ui, sans-serif',
  }),
});
