import { createRoot } from 'react-dom/client';

import { RouterProvider } from '@tanstack/react-router';
import { getRouter } from './router';
import { ErrorBoundary } from '@/components/error-boundary';

import './styles.css';

const router = getRouter();

createRoot(document.getElementById('root')!, {
  // Keeps caught errors off reportError(), which would raise the dev overlay.
  onCaughtError: (error, errorInfo) => {
    console.error(error, errorInfo.componentStack);
  },
}).render(
  <ErrorBoundary>
    <RouterProvider router={router} />
  </ErrorBoundary>,
);
