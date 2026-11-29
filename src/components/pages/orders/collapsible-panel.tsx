"use client";

import * as React from "react";
import { ChevronDown } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/**
 * A secondary order panel (timeline, offers, slips): collapsed behind a full-width toggle on
 * phones so the next step stays above the fold, always open from `lg` up (D15). Pure CSS — no
 * layout shift on load.
 */
export function CollapsiblePanel({
  title,
  summary,
  defaultOpen = false,
  children,
}: {
  title: string;
  /** Short text beside the title when collapsed, e.g. "3 offers". */
  summary?: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(defaultOpen);
  const id = React.useId();

  return (
    <Card>
      <CardHeader className="p-0">
        <button
          type="button"
          className="flex min-h-11 w-full items-center justify-between gap-3 rounded-t-xl px-6 py-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:pointer-events-none"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((value) => !value)}
        >
          <CardTitle className="text-base">
            {title}
            {summary && <span className="ml-2 text-sm font-normal text-muted-foreground">{summary}</span>}
          </CardTitle>
          <ChevronDown
            className={cn("h-4 w-4 shrink-0 transition-transform lg:hidden", open && "rotate-180")}
            aria-hidden="true"
          />
        </button>
      </CardHeader>
      <CardContent id={id} className={cn(open ? "block" : "hidden lg:block")}>
        {children}
      </CardContent>
    </Card>
  );
}
