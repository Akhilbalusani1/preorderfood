import { useState } from 'react';
import { ApiError } from '../api/client.ts';
import { useUploadPhoto } from '../api/hooks.ts';
import { shrink } from '../lib/photo.ts';
import { Photo, Problem } from './ui.tsx';

/** Picks, shrinks and uploads one photo. The form only ever holds its address. */
export function PhotoInput({ rid, name, value, onChange }: { rid: string; name: string; value: string; onChange: (photo: string) => void }) {
  const upload = useUploadPhoto(rid);
  const [unreadable, setUnreadable] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const busy = preparing || upload.isPending;
  async function pick(file: File | undefined) {
    if (!file) return;
    setUnreadable(null);
    setPreparing(true);
    try {
      upload.mutate(await shrink(file), { onSuccess: ({ photo }) => onChange(photo) });
    } catch (error) {
      setUnreadable((error as Error).message);
    } finally {
      setPreparing(false);
    }
  }
  return (
    <div className="photo-input">
      <Photo key={value} src={value} name={name || 'P'} />
      <div>
        <label className={`button button-quiet ${busy ? 'busy' : ''}`}>
          {busy ? 'Uploading…' : value ? 'Change photo' : 'Add a photo'}
          <input
            type="file"
            className="sr"
            accept="image/jpeg,image/png,image/webp"
            disabled={busy}
            onChange={(e) => {
              void pick(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </label>
        {value && (
          <button type="button" className="link link-bad" onClick={() => onChange('')}>
            Remove photo
          </button>
        )}
        {(unreadable || upload.error) && <Problem error={unreadable ? new ApiError('BAD_REQUEST', unreadable) : upload.error} />}
      </div>
    </div>
  );
}
