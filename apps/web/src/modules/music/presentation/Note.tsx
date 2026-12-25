import { useEffect, useState } from 'react';
import { MusicToast } from '@riftroom/ui';
import { noteCopy } from './copy';
import { useMusic } from './hooks';

/** Long enough to read, as in the design; a failure stays longer. */
const NOTE_MS = 2_500;

/** What has just been done with the music, said over the player — on whatever page it was done. */
export function Note() {
  const note = useMusic((state) => state.note);
  const [seen, setSeen] = useState(note?.id ?? 0);
  useEffect(() => {
    if (!note || note.id <= seen) return;
    const timer = setTimeout(() => setSeen(note.id), note.kind.endsWith('failed') || note.kind.endsWith('limit') ? 2 * NOTE_MS : NOTE_MS);
    return () => clearTimeout(timer);
  }, [note, seen]);
  return <MusicToast>{note && note.id > seen ? noteCopy[note.kind] : null}</MusicToast>;
}
