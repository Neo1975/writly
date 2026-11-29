"use client";

import { useSyncExternalStore } from "react";

/**
 * True se Writly è aperto come app installata (icona sulla schermata Home di iPad o computer),
 * false se è una scheda del browser. Nell'app installata si lavora sempre sulla copia scaricata
 * sul dispositivo; nel browser resta tutto online, come sempre.
 */
export function isInstalledApp(): boolean {
  if (typeof window === "undefined") return false;
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return standalone || window.matchMedia("(display-mode: standalone)").matches;
}

function subscribe(onChange: () => void) {
  const query = window.matchMedia("(display-mode: standalone)");
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** Come `isInstalledApp`, per i componenti (sul server si presume di no). */
export function useInstalledApp(): boolean {
  return useSyncExternalStore(subscribe, isInstalledApp, () => false);
}
