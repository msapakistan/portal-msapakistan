import * as React from "react";

import { cn } from "@/lib/utils";

/** Keeps the column names in view: below the top bar of the page, or at the top of the box when the table scrolls in one. */
export const STICKY_HEAD =
  "sticky top-0 z-10 bg-white shadow-[0_1px_0_#D9E4E1] group-data-[fits=true]/table:top-14 print:static";

/**
 * The box around a table. A table that fits scrolls with the page. A wider one scrolls sideways
 * in the box, and the box then stays lower than the screen, because names can only stick inside it.
 * Anything around it needs overflow-clip instead of overflow-hidden, or nothing sticks.
 */
export function TableBox({ className, ...props }: React.ComponentProps<"div">) {
  const box = React.useRef<HTMLDivElement>(null);
  const [fits, setFits] = React.useState(false);
  React.useLayoutEffect(() => {
    const el = box.current, table = el?.querySelector("table");
    if (!el || !table) return;
    const look = () => setFits(table.offsetWidth <= el.offsetWidth);
    look();
    const watch = new ResizeObserver(look);
    watch.observe(el);
    watch.observe(table);
    return () => watch.disconnect();
  }, []);
  return (
    <div
      ref={box}
      data-slot="table-container"
      data-fits={fits}
      className={cn(
        "group/table relative w-full print:max-h-none",
        fits ? "overflow-visible" : "max-h-[calc(100dvh-6rem)] overflow-auto",
        className
      )}
      {...props}
    />
  );
}

function Table({ className, ...props }: React.ComponentProps<"table">) {
  return (
    <TableBox>
      <table
        data-slot="table"
        className={cn("w-full caption-bottom text-sm", className)}
        {...props}
      />
    </TableBox>
  );
}

function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
  return (
    <thead
      data-slot="table-header"
      className={cn(STICKY_HEAD, "[&_tr]:border-b", className)}
      {...props}
    />
  );
}

function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return (
    <tbody
      data-slot="table-body"
      className={cn("[&_tr:last-child]:border-0", className)}
      {...props}
    />
  );
}

function TableFooter({ className, ...props }: React.ComponentProps<"tfoot">) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn(
        "bg-muted/50 border-t font-medium [&>tr]:last:border-b-0",
        className
      )}
      {...props}
    />
  );
}

function TableRow({ className, ...props }: React.ComponentProps<"tr">) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        "hover:bg-muted/50 data-[state=selected]:bg-muted border-b transition-colors",
        className
      )}
      {...props}
    />
  );
}

function TableHead({ className, ...props }: React.ComponentProps<"th">) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        "text-foreground h-10 px-2 text-left align-middle font-medium whitespace-nowrap [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]",
        className
      )}
      {...props}
    />
  );
}

function TableCell({ className, ...props }: React.ComponentProps<"td">) {
  return (
    <td
      data-slot="table-cell"
      className={cn(
        "p-2 align-middle whitespace-nowrap [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]",
        className
      )}
      {...props}
    />
  );
}

function TableCaption({
  className,
  ...props
}: React.ComponentProps<"caption">) {
  return (
    <caption
      data-slot="table-caption"
      className={cn("text-muted-foreground mt-4 text-sm", className)}
      {...props}
    />
  );
}

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
};
