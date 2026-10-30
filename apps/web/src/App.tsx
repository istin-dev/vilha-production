import { lazy, Suspense, type ReactNode } from 'react';
import { createBrowserRouter, Link, Navigate, RouterProvider, useRouteError } from 'react-router-dom';
import { Layout } from './components/Layout';
import { PageLoader } from './components/ui';
import { RequireAuth } from './components/Workspace';
import { Home } from './pages/Home';

const named = <T extends Record<string, unknown>>(loader: () => Promise<T>, key: keyof T) =>
  lazy(() => loader().then((module) => ({ default: module[key] as React.ComponentType<any> })));

const SearchPage = named(() => import('./pages/SearchPage'), 'SearchPage');
const PropertyDetail = named(() => import('./pages/PropertyDetail'), 'PropertyDetail');
const AuthPage = named(() => import('./pages/AuthPage'), 'AuthPage');
const Dashboard = named(() => import('./pages/Dashboard'), 'Dashboard');
const ListingEditor = named(() => import('./pages/ListingEditor'), 'ListingEditor');
const AccountSecurity = named(() => import('./pages/AccountSecurity'), 'AccountSecurity');
const Admin = named(() => import('./pages/Admin'), 'Admin');
const Plans = named(() => import('./pages/Plans'), 'Plans');
const Demo = named(() => import('./pages/Demo'), 'Demo');
const Compare = named(() => import('./pages/Compare'), 'Compare');
const Contact = named(() => import('./pages/Contact'), 'Contact');
const Legal = named(() => import('./pages/Legal'), 'Legal');
const NotFound = named(() => import('./pages/NotFound'), 'NotFound');

const page = (node: ReactNode) => <Suspense fallback={<PageLoader />}>{node}</Suspense>;

function RouteError() {
  const error = useRouteError() as Error | undefined;
  // After a new deployment, old lazily-loaded chunks no longer exist: reload once to fetch the new build.
  if (error && /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(String(error.message))) {
    if (!sessionStorage.getItem('vilha-reloaded')) {
      sessionStorage.setItem('vilha-reloaded', '1');
      window.location.reload();
      return <PageLoader label="Updating Vilha…" />;
    }
  }
  return (
    <div className="container-x grid min-h-[60vh] place-items-center py-16 text-center">
      <div>
        <h1 className="text-3xl font-extrabold">Something went wrong</h1>
        <p className="mx-auto mt-3 max-w-md text-muted">An unexpected error occurred. Please reload the page. If it keeps happening, contact Vilha support.</p>
        <div className="mt-6 flex justify-center gap-3">
          <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>Reload page</button>
          <Link to="/" className="btn btn-outline">Go home</Link>
        </div>
      </div>
    </div>
  );
}

const router = createBrowserRouter([
  {
    path: '/',
    element: <Layout />,
    errorElement: <RouteError />,
    children: [
      { errorElement: <RouteError />, children: [
        { index: true, element: <Home /> },
        { path: 'properties', element: page(<SearchPage />) },
        { path: 'properties/:slug', element: page(<PropertyDetail />) },
        { path: 'compare', element: page(<Compare />) },
        { path: 'login', element: page(<AuthPage mode="login" />) },
        { path: 'register', element: page(<AuthPage mode="register" />) },
        { path: 'reset-password', element: page(<AuthPage mode="reset" />) },
        { path: 'dashboard', element: page(<RequireAuth><Dashboard /></RequireAuth>) },
        { path: 'list-property', element: page(<RequireAuth><ListingEditor /></RequireAuth>) },
        { path: 'account-security', element: page(<RequireAuth><AccountSecurity /></RequireAuth>) },
        { path: 'admin', element: page(<RequireAuth roles={['ADMIN']}><Admin /></RequireAuth>) },
        { path: 'plans', element: page(<Plans />) },
        { path: 'demo', element: page(<Demo />) },
        { path: 'premium', element: <Navigate to="/plans" replace /> },
        { path: 'contact', element: page(<Contact />) },
        { path: 'about', element: page(<Legal kind="about" />) },
        { path: 'privacy', element: page(<Legal kind="privacy" />) },
        { path: 'terms', element: page(<Legal kind="terms" />) },
        { path: 'refund', element: page(<Legal kind="refund" />) },
        { path: 'delivery', element: page(<Legal kind="delivery" />) },
        { path: '*', element: page(<NotFound />) },
      ] },
    ],
  },
]);

export function App() {
  return <RouterProvider router={router} />;
}
