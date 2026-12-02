import { useState } from 'react';
import { useStore } from 'zustand';
import { FeedWidget, type FeedAttachmentItem, type FeedPostItem } from '@riftroom/ui';
import { newestFirst, type Post, type PostAttachment } from '../domain/post';
import { durationLabel, feedLabels, publishedLabel } from './copy';
import { useSocialModule } from './context';

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toLocaleUpperCase('uk') ?? '')
    .join('');

function toAttachment(attachment: PostAttachment): FeedAttachmentItem {
  return attachment.kind === 'track'
    ? { kind: 'track', title: attachment.title, artist: attachment.artist, durationLabel: durationLabel(attachment.durationMs) }
    : attachment;
}

/**
 * Home — the social Feed: what the main area shows on `/` (D-15 app shell). State lives in the Social
 * module store, outside React, so it survives the main area being taken by Chat or Music (ADR-0006).
 * Demo data; likes are local, comments and sharing are marked "soon".
 */
export function FeedSurface() {
  const { feed } = useSocialModule();
  const posts = useStore(feed.store, (state) => state.posts);
  const status = useStore(feed.store, (state) => state.status);
  const liked = useStore(feed.store, (state) => state.liked);
  // "Now" for the relative labels, fixed for the surface's life (labels do not tick in the demo).
  const [now] = useState(Date.now);
  const items = newestFirst(posts).map(
    (post: Post): FeedPostItem => ({
      id: post.id,
      authorName: post.author.name,
      authorHandle: post.author.handle,
      initials: initialsOf(post.author.name),
      publishedAt: post.publishedAt,
      publishedLabel: publishedLabel(post.publishedAt, now),
      ...(post.text ? { text: post.text } : {}),
      ...(post.attachment ? { attachment: toAttachment(post.attachment) } : {}),
      likeCount: post.likeCount + (liked[post.id] ? 1 : 0),
      commentCount: post.commentCount,
      liked: liked[post.id] === true,
    }),
  );
  return (
    <FeedWidget
      labels={feedLabels}
      posts={items}
      status={status === 'idle' ? 'loading' : status}
      onRetry={() => void feed.useCases.loadFeed()}
      onToggleLike={feed.useCases.toggleLike}
    />
  );
}
