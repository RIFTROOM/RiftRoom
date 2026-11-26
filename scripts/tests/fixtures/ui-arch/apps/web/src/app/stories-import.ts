// VIOLATION no-storybook-in-production (G9): the web app imports a story from apps/storybook.
import { story } from '../../../storybook/src/stories/Button.stories';
export const leaked = story;
