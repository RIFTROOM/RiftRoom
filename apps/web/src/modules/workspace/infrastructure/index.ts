// Adapter factories of the Workspace module. Imported only by the composition root and the
// module's own tests (rule F3b).
export { createRouterSurfaceNavigator, type DataRouterLike } from './router/router-surface-navigator';
export { createStorageLayoutPreferences, LAYOUT_PREFERENCES_KEY, type PreferenceStorage } from './storage/storage-layout-preferences';
export { createMemorySurfaceNavigator, type MemorySurfaceNavigator } from './memory/memory-surface-navigator';
export { createMemoryLayoutPreferences } from './memory/memory-layout-preferences';
