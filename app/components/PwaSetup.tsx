"use client";

import { useEffect } from "react";

/** Registers the service worker (offline page). The website never pushes users to install anything. */
export default function PwaSetup() {
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);
  return null;
}
