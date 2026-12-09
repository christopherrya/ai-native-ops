import { cn } from '@/lib/utils';

// The violet wash behind the sample view. Fixed, so it stays put while the
// queue scrolls. The colors are in index.css (.sample-wash), since the
// server's CSP allows no inline styles.
export function SampleWash({ className }: { className?: string }) {
  return <div aria-hidden="true" data-testid="sample-wash" className={cn('sample-wash pointer-events-none fixed inset-0 -z-10', className)} />;
}
