import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

// shadcn/ui Badge, with the few variants the queue needs.
const badgeVariants = cva('inline-flex items-center rounded-sm border px-1.5 py-0 text-xs font-medium leading-5 whitespace-nowrap', {
  variants: {
    variant: {
      default: 'border-transparent bg-muted text-muted-foreground',
      outline: 'border-border text-muted-foreground',
      accent: 'border-transparent bg-primary-soft text-primary',
      solid: 'border-transparent bg-primary text-primary-foreground',
      danger: 'border-transparent bg-destructive/10 text-destructive',
      warning: 'border-transparent bg-warning/10 text-warning',
    },
  },
  defaultVariants: { variant: 'default' },
});

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
