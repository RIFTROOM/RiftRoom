import { useState, useSyncExternalStore } from 'react';
import { useStore } from 'zustand';
import { FeedWidget, PostComposer, type ComposerAttachmentItem, type FeedAttachmentItem, type FeedPostItem } from '@riftroom/ui';
import { POST_MAX_LENGTH, type ComposerAttachment } from '../domain/composer';
import { newestFirst, type Post, type PostAttachment } from '../domain/post';
import { composerLabels, durationLabel, feedLabels, participantsLabel, publishedLabel } from './copy';
import { useSocialModule } from './context';
import { FriendsActivitySurface } from './FriendsActivitySurface';
import { initialsOf } from './initials';

function toAttachment(attachment: PostAttachment): FeedAttachmentItem {
  switch (attachment.kind) {
    case 'track':
      return { kind: 'track', title: attachment.title, artist: attachment.artist, durationLabel: durationLabel(attachment.durationMs) };
    case 'listening-session':
      return {
        kind: 'listening-session',
        roomName: attachment.roomName,
        hostName: attachment.hostName,
        participantsLabel: participantsLabel(attachment.participants),
        ...(attachment.track ? { track: { title: attachment.track.title, artist: attachment.track.artist } } : {}),
      };
    default:
      return attachment;
  }
}

function toComposerAttachment(attachment: ComposerAttachment | null): ComposerAttachmentItem | null {
  if (!attachment) return null;
  return attachment.kind === 'track' ? { kind: 'track', title: attachment.title, artist: attachment.artist, durationLabel: durationLabel(attachment.durationMs) } : attachment;
}

/** The composer of Home: every change goes through the Social use cases (the store keeps the draft). */
function Composer() {
  const { feed } = useSocialModule();
  const composer = useStore(feed.store, (state) => state.composer);
  const canAttachTrack = useSyncExternalStore(feed.useCases.subscribeNowPlaying, feed.useCases.canAttachNowPlaying);
  // The author: the signed-in demo profile or the guest — follows sign-in and sign-out live.
  const viewer = useSyncExternalStore(feed.useCases.subscribeViewer, feed.useCases.currentViewer);
  // The announcement is presentation state (what to say), not domain state.
  const [announcement, setAnnouncement] = useState('');
  return (
    <PostComposer
      labels={composerLabels}
      viewerInitials={initialsOf(viewer.name)}
      value={composer.text}
      onChange={(text) => {
        setAnnouncement('');
        feed.useCases.setComposerText(text);
      }}
      attachment={toComposerAttachment(composer.attachment)}
      canAttachTrack={canAttachTrack}
      onAttachTrack={() => void feed.useCases.attachNowPlaying()}
      onAttachImage={feed.useCases.attachDemoImage}
      onRemoveAttachment={feed.useCases.removeAttachment}
      onPublish={() => {
        const result = feed.useCases.publishLocally();
        setAnnouncement(result.ok ? composerLabels.published : '');
        return result.ok;
      }}
      onCancel={() => {
        setAnnouncement('');
        feed.useCases.resetComposer();
      }}
      error={composer.error}
      maxLength={POST_MAX_LENGTH}
      announcement={announcement}
    />
  );
}

/**
 * Home — the social Feed: what the main area shows on `/` (D-15 app shell). State lives in the Social
 * module store, outside React, so it survives the main area being taken by Chat or Music (ADR-0006).
 * Demo data; posts published here are local to this device (and marked so); likes and hiding are local;
 * comments, sharing, links and reports are marked "soon".
 */
export function FeedSurface() {
  const { feed } = useSocialModule();
  const posts = useStore(feed.store, (state) => state.posts);
  const localPosts = useStore(feed.store, (state) => state.localPosts);
  const status = useStore(feed.store, (state) => state.status);
  const liked = useStore(feed.store, (state) => state.liked);
  const hidden = useStore(feed.store, (state) => state.hidden);
  // "Now" for the relative labels, fixed for the surface's life (labels do not tick in the demo).
  const [now] = useState(Date.now);
  const local = new Set(localPosts.map((post) => post.id));
  const items = newestFirst([...localPosts, ...posts]).map(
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
      ...(local.has(post.id) ? { local: true } : {}),
      ...(hidden[post.id] ? { hidden: true } : {}),
    }),
  );
  return (
    <FeedWidget
      labels={feedLabels}
      posts={items}
      status={status === 'idle' ? 'loading' : status}
      composer={<Composer />}
      // Below 64rem the context panel is not shown: Friends Activity moves above the feed as a strip.
      aside={
        <div className="@5xl/workspace:hidden">
          <FriendsActivitySurface variant="strip" headingLevel={3} />
        </div>
      }
      onRetry={() => void feed.useCases.loadFeed()}
      onToggleLike={feed.useCases.toggleLike}
      onHide={feed.useCases.hidePost}
      onUndoHide={feed.useCases.undoHide}
      onDelete={feed.useCases.deleteLocalPost}
    />
  );
}
