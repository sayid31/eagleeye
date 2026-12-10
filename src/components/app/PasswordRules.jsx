/** Live password checklist shared by the admin user dialogs and /account/password: icon + word per rule, never colour alone. */
import { Check, Circle, X } from 'lucide-react';

const STATE_VIEW = {
  neutral: { Icon: Circle, tone: 'text-muted-foreground' },
  unmet: { Icon: X, tone: 'text-destructive' },
  met: { Icon: Check, tone: 'text-success' },
};

/**
 * @param {{id: string, label: string, items: Array<{id: string, label: string, state: 'neutral' | 'unmet' | 'met'}>,
 *   words: {met: string, unmet: string, pending: string}}} props
 *   `id` is the element id the password input points to with aria-describedby; `label` names the list; `words` is the
 *   screen-reader text of each state. The list is a polite live region so a state change is announced.
 */
export function PasswordRules({ id, label, items, words }) {
  return (
    <ul id={id} aria-label={label} aria-live="polite" className="grid gap-1.5 text-sm">
      {items.map(({ id: key, label: text, state }) => {
        const { Icon, tone } = STATE_VIEW[state];
        const word = state === 'met' ? words.met : state === 'unmet' ? words.unmet : words.pending;
        return (
          <li key={key} className={`flex items-center gap-2 ${tone}`}>
            <Icon aria-hidden="true" className="size-4 shrink-0" />
            <span>{text}<span className="sr-only">: {word}</span></span>
          </li>
        );
      })}
    </ul>
  );
}
