import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Prevent pinch-zoom & browser zoom gestures on mobile and trackpad devices
const preventGesture = (e: Event) => {
  e.preventDefault();
};
document.addEventListener('gesturestart', preventGesture, { passive: false });
document.addEventListener('gesturechange', preventGesture, { passive: false });
document.addEventListener('gestureend', preventGesture, { passive: false });

document.addEventListener(
  'touchmove',
  (e: TouchEvent) => {
    if (e.touches.length > 1) {
      e.preventDefault();
    }
  },
  { passive: false },
);

document.addEventListener(
  'wheel',
  (e: WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
    }
  },
  { passive: false },
);

createRoot(document.getElementById('root')!).render(<App />);
