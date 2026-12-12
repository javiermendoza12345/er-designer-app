import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@xyflow/react/dist/style.css';
import './styles.css';
import App from './App';
import ErrorBoundary from './ErrorBoundary';
import logo from './logo.svg?inline';

// Set here, not in index.html: there the build would leave it in a file of its own, and the app is a single file.
const icon = document.createElement('link');
icon.rel = 'icon';
icon.href = logo;
document.head.append(icon);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
