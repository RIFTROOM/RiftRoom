// Public API of @riftroom/ui. Presentational only: no contracts, no network, no app state (ADR-0003 §4).
// Heavy optional parts live in separate entries: "@riftroom/ui/motion" and "@riftroom/ui/rift-3d".
export { cn } from './lib/utils';
export * from './icons';

export { Avatar, AvatarBadge, AvatarFallback, AvatarGroup, AvatarGroupCount, AvatarImage } from './primitives/avatar';
export { Badge, badgeVariants } from './primitives/badge';
export { Button, buttonVariants } from './primitives/button';
export { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from './primitives/card';
export { Checkbox } from './primitives/checkbox';
export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
} from './primitives/dialog';
export {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from './primitives/dropdown-menu';
export {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSeparator,
  FieldSet,
  FieldTitle,
} from './primitives/field';
export { Input } from './primitives/input';
export { Label } from './primitives/label';
export {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from './primitives/popover';
export { ScrollArea, ScrollBar } from './primitives/scroll-area';
export { Separator } from './primitives/separator';
export { Slider } from './primitives/slider';
export { Switch } from './primitives/switch';
export { Textarea } from './primitives/textarea';
export {
  Toast,
  ToastAction,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
  toastVariants,
} from './primitives/toast';
export { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from './primitives/tooltip';

// Brand / layout components (Stage 3 PR B). Presentational: slots, data and callbacks only.
export {
  NavigationSidebar,
  type NavigationItem,
  type NavigationLinkRenderProps,
  type NavigationProfile,
  type NavigationSidebarProps,
} from './components/navigation/NavigationSidebar';
export { WorkspaceFrame, type WorkspaceFrameProps } from './components/workspace/WorkspaceFrame';
export { WorkspaceHeader, type WorkspaceHeaderProps } from './components/workspace/WorkspaceHeader';
export {
  WorkspaceDock,
  WorkspaceDockItem,
  type WorkspaceDockItemProps,
  type WorkspaceDockProps,
  type WorkspacePlacement,
} from './components/workspace/WorkspaceDock';
export { WorkspaceStage, type WorkspaceStageProps } from './components/workspace/WorkspaceStage';
export {
  FeedWidget,
  type FeedAttachmentItem,
  type FeedPostItem,
  type FeedPostMenuLabels,
  type FeedWidgetLabels,
  type FeedWidgetProps,
} from './components/feed/FeedWidget';
export {
  PostComposer,
  type ComposerAttachmentItem,
  type PostComposerLabels,
  type PostComposerProps,
} from './components/feed/PostComposer';
export {
  FriendsActivity,
  type FriendActivityItem,
  type FriendPresence,
  type FriendsActivityLabels,
  type FriendsActivityProps,
} from './components/feed/FriendsActivity';
export {
  ChatWidget,
  type ChatConversationItem,
  type ChatMessageItem,
  type ChatWidgetLabels,
  type ChatWidgetProps,
} from './components/chat/ChatWidget';
export { ChatPage, type ChatLoadStatus, type ChatPageLabels, type ChatPageProps } from './components/chat/ChatPage';
export {
  MusicMiniPlayer,
  MusicWidget,
  TrackCover,
  type MusicMiniPlayerProps,
  type MusicTrackItem,
  type MusicWidgetLabels,
  type MusicWidgetProps,
} from './components/music/MusicWidget';
export { MusicPage, type MusicPageLabels, type MusicPageProps } from './components/music/MusicPage';
export { NowPlaying, type NowPlayingProps } from './components/music/NowPlaying';
export { AuthLayout, type AuthLayoutProps } from './components/auth/AuthLayout';
export { PasswordInput, type PasswordInputLabels, type PasswordInputProps } from './components/auth/PasswordInput';
export { AuthMessages, DemoCode, type AuthMessagesProps, type DemoCodeProps } from './components/auth/AuthMessages';

// Infinite Rift (Stage 3 PR C). The hero lazy-loads Three.js; compact and mark are SVG only.
export { Rift, type RiftProps, type RiftQuality, type RiftVariant } from './brand/rift/Rift';
export type { RiftRenderInfo } from './brand/rift/types';
