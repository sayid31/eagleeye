// src/admin/config/KeySaveNotice.jsx
/**
 * The banner after a key save, shared by API Keys and AI Provider: "Server is restarting" (Vite dev) or "Keys applied"
 * (standalone server, no restart). Icon + title words, never colour alone.
 */
import { CircleCheck, RotateCw } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { keySaveNotice } from './providerKeysView.js';

/** @param {{outcome: 'restarting' | 'applied' | null, className?: string}} props */
export function KeySaveNotice({ outcome, className }) {
  const notice = keySaveNotice(outcome);
  if (!notice) return null;
  const Icon = notice.id === 'restarting' ? RotateCw : CircleCheck;
  return (
    <Alert className={className} role="status">
      <Icon aria-hidden="true" />
      <AlertTitle>{notice.title}</AlertTitle>
      <AlertDescription>{notice.description}</AlertDescription>
    </Alert>
  );
}
