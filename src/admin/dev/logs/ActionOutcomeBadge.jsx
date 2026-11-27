// src/admin/dev/logs/ActionOutcomeBadge.jsx
/** Outcome pill of an action: tone + icon + word (OK / Failed / Cancelled), never colour alone. */
import { Ban, CircleCheck, CircleX } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { TONE_CLASSES } from '@/components/app/statusBadgeView.js';
import { cn } from '@/lib/utils';

const ICONS = { check: CircleCheck, x: CircleX, ban: Ban };

/** @param {{badge: ReturnType<typeof import('./actionLogView.js').outcomeBadge>}} props */
export function ActionOutcomeBadge({ badge }) {
  const Icon = ICONS[badge.icon];
  return (
    <Badge variant="outline" className={cn('border-transparent', TONE_CLASSES[badge.tone])} data-outcome={badge.outcome}>
      <Icon aria-hidden="true" data-icon="inline-start" />
      {badge.label}
    </Badge>
  );
}
