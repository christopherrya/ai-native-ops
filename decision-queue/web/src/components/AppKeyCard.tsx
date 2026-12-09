import type { NativeStatus } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

// Setting up Touch ID signing in the optional Mac app. Shown only in the app, and only
// until the app key is pinned.
interface Props {
  native: NativeStatus;
  message: { ok: boolean; text: string } | null;
  busy: boolean;
  onSetup(): void;
  onTest(): void;
}

export function AppKeyCard({ native: n, message, busy, onSetup, onTest }: Props) {
  if (!n.available || (n.pinned && !n.mismatch)) return null;
  const msg = message && <p className={message.ok ? 'text-muted-foreground' : 'text-destructive'} role="status">{message.text}</p>;

  if (n.mismatch) {
    return (
      <Card role="alert" className="space-y-2 border-destructive/40 p-4 text-[13px]">
        <p><strong className="font-medium">Don't pin the app key.</strong> The key the queue server holds isn't the one in this Mac's Secure Enclave. Something changed the file after setup.</p>
        <p className="text-muted-foreground">Answers keep going through the browser until this is sorted out.</p>
      </Card>
    );
  }

  if (!n.set_up) {
    return (
      <Card className="flex flex-wrap items-center gap-3 p-4 text-[13px]">
        <div className="min-w-0 flex-1">
          <p><strong className="font-medium">Sign here with Touch ID.</strong> For now, signing opens your browser. Set up a key in this Mac's Secure Enclave and you sign without leaving the app.</p>
          {msg}
        </div>
        <Button size="sm" onClick={onSetup} disabled={busy}>Set up Touch ID in the app</Button>
      </Card>
    );
  }

  return (
    <Card className="space-y-2 border-warning/40 p-4 text-[13px]">
      <p>
        <strong className="font-medium">App key {n.fingerprint} isn't pinned yet.</strong> Until it is, signing still opens your browser. Press Test key. If it passes, run this in your own terminal:
      </p>
      {n.pin_command
        ? <pre className="overflow-x-auto whitespace-pre-wrap break-all rounded-sm bg-muted p-2 font-mono text-xs">{n.pin_command}</pre>
        : <p className="text-muted-foreground">The pin command shows up here once the server has the key.</p>}
      <div className="flex items-center gap-3">
        <Button size="sm" variant="outline" onClick={onTest} disabled={busy}>Test key</Button>
        {msg}
      </div>
    </Card>
  );
}
