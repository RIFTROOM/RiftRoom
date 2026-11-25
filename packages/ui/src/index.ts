// Public API of @riftroom/ui. Presentational only: no contracts, no network, no app state (ADR-0003 §4).
// Heavy optional parts live in separate entries: "@riftroom/ui/motion" and "@riftroom/ui/rift-3d".
export { cn } from './lib/utils';
export * from './icons';

export { Avatar, AvatarBadge, AvatarFallback, AvatarGroup, AvatarGroupCount, AvatarImage } from './primitives/avatar';
export { Badge, badgeVariants } from './primitives/badge';
export { Button, buttonVariants } from './primitives/button';
export { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from './primitives/card';
export { Input } from './primitives/input';
export { Separator } from './primitives/separator';
export { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from './primitives/tooltip';
