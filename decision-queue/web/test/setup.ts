import '@testing-library/jest-dom/vitest';
import { afterEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';

// jsdom lacks these.
Element.prototype.scrollIntoView = vi.fn();
globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => setTimeout(() => cb(0), 0)) as unknown as typeof requestAnimationFrame;

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  localStorage.clear();
  delete window.dqApp;
  vi.restoreAllMocks();
});
