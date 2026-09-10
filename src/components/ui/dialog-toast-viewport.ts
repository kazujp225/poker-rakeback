"use client";

let viewport: HTMLElement | null = null;
const listeners = new Set<() => void>();

export function getDialogToastViewport() {
  return viewport;
}

export function subscribeDialogToastViewport(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function setDialogToastViewport(next: HTMLElement | null) {
  if (viewport === next) return;
  viewport = next;
  listeners.forEach(listener => listener());
}
