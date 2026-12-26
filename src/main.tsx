import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary
    title="codiCature encountered an unexpected error"
    description="Please reload the page to restore the application. Your saved records are unaffected."
  >
    <App />
  </ErrorBoundary>
);
