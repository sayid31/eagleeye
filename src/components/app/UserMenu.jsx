// src/components/app/UserMenu.jsx
/**
 * Account menu in the sidebar footer: Google photo (initials fallback), email + role, map link, other area, sign out.
 * Sign out asks first (ConfirmDialog), opened once the menu has closed so focus returns to the menu button on dismiss.
 */
import { useRef, useState } from 'react';
import { ChevronsUpDown, LogOut, Map as MapIcon, Shield } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from '@/components/ui/sidebar';
import { ConfirmDialog } from './ConfirmDialog.jsx';
import { SHELL_COPY } from '@/copy/en/shell';
import { avatarSrc, initialsFor } from '../../lib/avatarModel.js';

/**
 * @param {{user?: {name?: string, email?: string, role?: string, avatarUrl?: string | null}, mapHref?: string, areaLink?: {href: string, label: string} | null,
 *   onSignOut: () => unknown}} props `onSignOut` runs only after the confirmation; it may return a promise.
 */
export function UserMenu({ user, mapHref = '/app', areaLink = null, onSignOut }) {
  const { isMobile } = useSidebar();
  const role = SHELL_COPY.roles[user?.role] ?? '';
  const photo = avatarSrc(user);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const triggerRef = useRef(null);
  const signOutChosen = useRef(false);
  // Radix hands focus back to the trigger as the menu closes; open the dialog right then, with the trigger focused.
  const afterMenuClose = (event) => {
    if (!signOutChosen.current) return;
    signOutChosen.current = false;
    event.preventDefault();
    triggerRef.current?.focus();
    setConfirmOpen(true);
  };
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton ref={triggerRef} size="lg" data-account-menu className="data-[state=open]:bg-sidebar-accent">
              <Avatar>
                {photo ? <AvatarImage src={photo} alt="" referrerPolicy="no-referrer" /> : null}
                <AvatarFallback>{initialsFor(user)}</AvatarFallback>
              </Avatar>
              <span className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-medium" title={user?.email}><span className="sr-only">{SHELL_COPY.accountMenu}: </span>{user?.email}</span>
                <span className="truncate text-xs text-muted-foreground">{role}</span>
              </span>
              <ChevronsUpDown aria-hidden="true" className="ml-auto size-4" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent side={isMobile ? 'top' : 'right'} align="end" className="min-w-56" onCloseAutoFocus={afterMenuClose}>
            <DropdownMenuLabel className="font-normal">
              <span className="block text-xs text-muted-foreground">{SHELL_COPY.signedInAs}</span>
              <span className="block truncate text-sm font-medium">{user?.email}</span>
              {role ? <span className="block text-xs text-muted-foreground">{role}</span> : null}
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild><a href={mapHref}><MapIcon aria-hidden="true" />{SHELL_COPY.openMap}</a></DropdownMenuItem>
            {areaLink ? <DropdownMenuItem asChild><a href={areaLink.href}><Shield aria-hidden="true" />{areaLink.label}</a></DropdownMenuItem> : null}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => { signOutChosen.current = true; }}><LogOut aria-hidden="true" />{SHELL_COPY.signOut}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <ConfirmDialog
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          title={SHELL_COPY.signOutConfirm.title}
          impact={SHELL_COPY.signOutConfirm.impact}
          actionLabel={SHELL_COPY.signOut}
          busyLabel={SHELL_COPY.signingOut}
          destructive
          onConfirm={onSignOut}
        />
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
