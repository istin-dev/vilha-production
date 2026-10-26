import { Home, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { usePageMeta } from '../lib/hooks';

export function NotFound() {
  usePageMeta('Page not found', undefined, { noindex: true });
  return (
    <div className="container-x grid min-h-[60vh] place-items-center py-16 text-center">
      <div>
        <p className="gradient-text text-7xl font-extrabold">404</p>
        <h1 className="mt-4 text-3xl font-extrabold">This page doesn’t exist</h1>
        <p className="mx-auto mt-3 max-w-md text-muted">The link may be broken or the page may have moved. Let’s get you back on track.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link to="/" className="btn btn-primary"><Home />Go home</Link>
          <Link to="/properties" className="btn btn-outline"><Search />Browse properties</Link>
        </div>
      </div>
    </div>
  );
}
