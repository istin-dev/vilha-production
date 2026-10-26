import { ImageOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAuth } from '../AuthContext';
import { API_URL } from '../lib/api';

/**
 * Loads an unpublished (staged) photo through the authenticated workspace endpoint.
 * Staged photos are never served from a public URL.
 */
export function PrivateImage({ id, alt = 'Property photo', className = '' }: { id: string; alt?: string; className?: string }) {
  const { token } = useAuth();
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    let objectUrl = '';
    void (async () => {
      try {
        const response = await fetch(`${API_URL}/v1/workspace/images/${id}`, { headers: { authorization: `Bearer ${await token()}` } });
        if (!response.ok) throw new Error('unavailable');
        objectUrl = URL.createObjectURL(await response.blob());
        if (alive) setUrl(objectUrl);
        else URL.revokeObjectURL(objectUrl);
      } catch {
        if (alive) setFailed(true);
      }
    })();
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id, token]);

  if (url) return <img src={url} alt={alt} className={`size-full object-cover ${className}`} />;
  return (
    <div className={`grid size-full place-items-center bg-canvas text-subtle ${failed ? '' : 'skeleton'} ${className}`}>
      {failed && <ImageOff className="size-6" aria-label="Photo unavailable" />}
    </div>
  );
}
