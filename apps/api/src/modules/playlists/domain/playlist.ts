import { PLAYLIST_TITLE_MAX_LENGTH } from '@riftroom/contracts';

/** One line, no doubled spaces, NFC. Throws InvalidPlaylistTitleError when nothing is left or it is too long. */
export function normalizeTitle(raw: string): string {
  const title = raw.normalize('NFC').replace(/[\s\p{Cc}]+/gu, ' ').trim();
  if (title === '' || title.length > PLAYLIST_TITLE_MAX_LENGTH) throw new InvalidPlaylistTitleError();
  return title;
}

export class InvalidPlaylistTitleError extends Error {
  override readonly name = 'InvalidPlaylistTitleError';
}

/** No such playlist, or somebody else's — one answer for both; also a track that is not there. */
export class PlaylistNotFoundError extends Error {
  override readonly name = 'PlaylistNotFoundError';
}

/** PLAYLISTS_PER_USER or PLAYLIST_TRACK_LIMIT is reached. */
export class PlaylistLimitError extends Error {
  override readonly name = 'PlaylistLimitError';
}
