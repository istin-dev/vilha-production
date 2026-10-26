import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { AuthProvider } from './AuthContext';
import { ShortlistProvider } from './lib/shortlist';
import './index.css';

createRoot(document.getElementById('root')!).render(<StrictMode><AuthProvider><ShortlistProvider><App/></ShortlistProvider></AuthProvider></StrictMode>);
