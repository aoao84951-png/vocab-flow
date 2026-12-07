"use client";

import { useEffect, useState } from "react";

import MobileApp from "@/components/MobileApp";
import DesktopApp from "@/components/DesktopApp";
import FirebaseAccess from "@/components/FirebaseAccess";
import { usesFirestore } from "@/lib/firebaseClient";

export default function Home() {
  const [isDesktop, setIsDesktop] = useState<boolean | null>(null);

  useEffect(() => {
    const checkScreen = () => {
      setIsDesktop(window.innerWidth >= 600);
    };

    checkScreen();
    window.addEventListener("resize", checkScreen);

    return () => {
      window.removeEventListener("resize", checkScreen);
    };
  }, []);

  if (isDesktop === null) return null;

  const app = isDesktop ? <DesktopApp /> : <MobileApp />;
  return usesFirestore ? <FirebaseAccess>{app}</FirebaseAccess> : app;
}
