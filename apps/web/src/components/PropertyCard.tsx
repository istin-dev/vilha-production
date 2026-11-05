import { AccessImage } from './AccessImage';
import { Bath, BedDouble, Building2, Check, Gift, Star, GitCompareArrows, Heart, MapPin, Ruler } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { area, moneyShort, purposeLabel, typeLabel } from '../lib/format';
import { errorMessage } from '../lib/api';
import { COMPARE_LIMIT, useShortlist } from '../lib/shortlist';
import type { Property } from '../types';
import { useAuth } from '../AuthContext';

type Props = {
  property: Property;
  /** Called after the user removes this property from their saved list (heart turned off). */
  onUnsave?: () => void;
};

export function PropertyCard({ property, onUnsave }: Props) {
  const { access, accessLoading } = useAuth();
  const { saved, toggleSaved, inCompare, toggleCompare, notify } = useShortlist();
  const navigate = useNavigate();
  const location = useLocation();
  const [saving, setSaving] = useState(false);
  const showFree = property.isFree;
  const isLand = property.propertyType === 'Plot';
  const cover = property.imageUrls[0];
  const isSaved = saved.has(property.id);
  const comparing = inCompare(property.id);

  const heart = async () => {
    setSaving(true);
    try {
      const signedIn = await toggleSaved(property.id);
      if (!signedIn) {
        navigate('/login', { state: { from: location.pathname + location.search } });
        return;
      }
      if (isSaved) onUnsave?.();
    } catch (error) {
      notify(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const compare = () => {
    if (!toggleCompare({ id: property.id, title: property.title })) notify(`You can compare up to ${COMPARE_LIMIT} properties. Remove one to add another.`);
  };

  return (
    <article className="property-card group">
      <Link to={`/properties/${property.slug}`} className="flex flex-1 flex-col" aria-label={`${property.title}, ${moneyShort(property.priceMinor)}, ${property.locality}`}>
        <div className="property-card-media">
          {cover ? (
            <AccessImage src={cover} alt="" loading="lazy" decoding="async" />
          ) : (
            <div className="grid h-full place-items-center text-subtle">
              <div className="flex flex-col items-center gap-2 text-sm font-semibold">
                <Building2 className="size-9" aria-hidden="true" />
                {property.lockedPhotoCount ? 'Unlock for photos' : 'No photos yet'}
              </div>
            </div>
          )}
          <div className="absolute left-3 top-3 flex gap-2">
            <span className="badge badge-glass">{purposeLabel(property.purpose)}</span>
            {property.isFeatured && <span className="badge bg-[#f5b301] text-ink shadow-sm"><Star />Featured</span>}
            {property.isPromoted && <span className="badge bg-ink text-white shadow-sm">Promoted</span>}
            {showFree && <span className="badge bg-success text-white shadow-sm"><Gift />FREE</span>}
          </div>
        </div>
        <div className="flex flex-1 flex-col p-5 pb-3">
          <p className="text-[22px] font-extrabold tracking-tight text-ink">
            {moneyShort(property.priceMinor)}
            {property.purpose === 'RENT' && <span className="text-sm font-semibold text-muted"> / month</span>}
          </p>
          {!property.isFree&&<p className="mt-2 text-sm font-semibold text-brand-strong">{property.previouslyUnlocked?'Unlocked':`${property.creditCost??1} ${(property.creditCost??1)===1?'credit':'credits'} to unlock`}</p>}
          <h3 className="mt-1 line-clamp-2 text-[16px] font-bold leading-snug text-ink group-hover:text-brand-strong">{property.title}</h3>
          {property.id.startsWith('sample-') && <p className="mt-2 text-xs font-semibold text-muted">Demonstration only. Not a real property offer.</p>}
          <p className="mt-2 flex items-center gap-1.5 text-sm text-muted">
            <MapPin className="size-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{property.locality}, {property.district}</span>
          </p>
          <div className="mt-auto flex flex-wrap gap-x-4 gap-y-2 border-t border-line pt-4 text-[13.5px] font-semibold text-muted">
            <span className="text-ink">{typeLabel(property.propertyType)}</span>
            <span className="flex items-center gap-1.5"><Ruler className="size-4" aria-hidden="true" />{isLand ? area(property.areaSqft, true).split(' · ')[1] : area(property.areaSqft)}</span>
            {!isLand && !!property.bedrooms && <span className="flex items-center gap-1.5"><BedDouble className="size-4" aria-hidden="true" />{property.bedrooms} bed</span>}
            {!isLand && !!property.bathrooms && <span className="flex items-center gap-1.5"><Bath className="size-4" aria-hidden="true" />{property.bathrooms} bath</span>}
          </div>
        </div>
      </Link>
      <div className="px-5 pb-4">
        <button
          type="button"
          aria-pressed={comparing}
          onClick={compare}
          className={`inline-flex min-h-9 w-full items-center justify-center gap-2 rounded-xl border text-sm font-semibold transition-colors ${comparing ? 'border-ink bg-ink text-white' : 'border-line text-muted hover:border-ink hover:text-ink'}`}
        >
          {comparing ? <Check className="size-4" aria-hidden="true" /> : <GitCompareArrows className="size-4" aria-hidden="true" />}
          {comparing ? 'Added to compare' : 'Add to compare'}
        </button>
      </div>
      <button
        type="button"
        className={`absolute right-3 top-3 grid size-10 place-items-center rounded-full shadow transition-transform hover:scale-105 disabled:opacity-60 ${isSaved ? 'bg-white text-danger' : 'bg-black/35 text-white backdrop-blur-sm'}`}
        aria-label={isSaved ? `Remove ${property.title} from wishlist` : `Save ${property.title} to wishlist`}
        aria-pressed={isSaved}
        disabled={saving}
        onClick={heart}
      >
        <Heart className="size-5" fill={isSaved ? 'currentColor' : 'none'} strokeWidth={2.25} />
      </button>
    </article>
  );
}
