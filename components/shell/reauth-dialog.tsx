"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/components/providers/i18n-provider";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { REAUTH_EVENT, type ReauthDetail } from "@/lib/api-fetch";

/** Explains why a destructive action was refused and goes to a new sign-in that returns to this same screen. */
export function ReauthDialog() {
  const { t } = useI18n();
  const [href, setHref] = useState("");
  useEffect(() => {
    const ask = (event: Event) => {
      const here = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      setHref(`${(event as CustomEvent<ReauthDetail>).detail.loginUrl}?return_to=${encodeURIComponent(here)}`);
    };
    window.addEventListener(REAUTH_EVENT, ask);
    return () => window.removeEventListener(REAUTH_EVENT, ask);
  }, []);
  return (
    <AlertDialog open={href !== ""} onOpenChange={(open) => { if (!open) setHref(""); }}>
      <AlertDialogContent data-reauth-dialog="">
        <AlertDialogHeader>
          <AlertDialogTitle>{t.shell.reauthTitle}</AlertDialogTitle>
          <AlertDialogDescription>{t.shell.reauthDescription}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t.shell.reauthCancel}</AlertDialogCancel>
          {/* Not AlertDialogAction: it closes the dialog on click, which removes the link before the browser follows it. */}
          <Button asChild><a href={href}>{t.shell.reauthConfirm}</a></Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
