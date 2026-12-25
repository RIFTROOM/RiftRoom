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
export { NavigationStrip, type NavigationStripProps } from './components/navigation/NavigationStrip';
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
export { NowPlaying, type NowPlayingProps } from './components/music/NowPlaying';
// The Music page (DESIGN D-17): a frame of its own, floating widgets over the blurred cover.
export { MusicShell, type MusicShellProps } from './components/music/MusicShell';
export {
  MusicSectionLink,
  MusicSidebar,
  MusicTabs,
  type MusicPlaylistItem,
  type MusicSection,
  type MusicSidebarProps,
  type MusicTabsProps,
} from './components/music/MusicSidebar';
export { MusicSearch } from './components/music/MusicSearch';
export { MusicHero, type MusicHeroProps } from './components/music/MusicHero';
export {
  QueueList,
  TrackGrid,
  TrackList,
  TrackListStatus,
  type CurrentTrack,
  type TrackActions,
  type TrackGridProps,
  type TrackListLabels,
  type TrackListProps,
  type TrackRowItem,
} from './components/music/TrackList';
export { PlayerBar, PlayerScrubber, type PlayerBarProps, type PlayerLabels, type PlayerPanel, type PlayerScrubberProps } from './components/music/PlayerBar';
export { LyricsText, NowPlayingView, type LyricsTextProps } from './components/music/NowPlayingView';
export {
  Equalizer,
  SoundEffects,
  type EqualizerBand,
  type EqualizerLabels,
  type EqualizerProps,
  type SoundEffectsProps,
} from './components/music/Equalizer';
export { MusicDialog, MusicDialogAction, MusicNameForm, MusicToast, type MusicDialogProps, type MusicNameFormProps } from './components/music/MusicDialog';
export { MusicIconButton, MusicPill, musicPill, MusicViewHeader, MusicViewLink, type MusicIconButtonProps, type MusicLinks } from './components/music/controls';
export { AuthLayout, type AuthLayoutProps } from './components/auth/AuthLayout';
export { PasswordInput, type PasswordInputLabels, type PasswordInputProps } from './components/auth/PasswordInput';
export { AuthMessages, DemoCode, type AuthMessagesProps, type DemoCodeProps } from './components/auth/AuthMessages';
