import * as React from 'react';
import { cn } from '@/lib/utils';

// shadcn/ui Kbd.
function Kbd({ className, ...props }: React.HTMLAttributes<HTMLElement>) {
  return (
    <kbd
      className={cn('inline-flex h-5 min-w-5 items-center justify-center rounded-sm border bg-muted px-1 font-sans text-[11px] font-medium text-muted-foreground', className)}
      {...props}
    />
  );
}

export { Kbd };
