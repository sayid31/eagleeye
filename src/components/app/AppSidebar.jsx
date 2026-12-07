// src/components/app/AppSidebar.jsx
/** Sidebar of the shell: brand, grouped menu (desktop collapsible to icons, mobile Sheet with every item), account menu. */
import { Link } from 'react-router';
import { Badge } from '@/components/ui/badge';
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader, SidebarMenu, SidebarMenuButton,
  SidebarMenuItem, SidebarRail, useSidebar,
} from '@/components/ui/sidebar';
import { SHELL_COPY } from '@/copy/en/shell';
import { UserMenu } from './UserMenu.jsx';
import { navIcon } from './navIcons.js';
import { resolveNav, switchGroup } from './navModel.js';

function MenuItem({ item, active }) {
  const { isMobile, setOpenMobile, state } = useSidebar();
  // A tooltip exists only while the desktop sidebar is collapsed to icons: a hidden-but-open tooltip would swallow the first Esc inside the mobile sheet.
  const tooltip = !isMobile && state === 'collapsed' ? item.label : undefined;
  const Icon = navIcon(item.icon ?? item.id);
  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild isActive={active} tooltip={tooltip}>
        <Link to={item.path} aria-current={active ? 'page' : undefined} onClick={() => { if (isMobile) setOpenMobile(false); }}>
          <Icon aria-hidden="true" />
          <span>{item.label}</span>
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

/** A link to another page of the product (plain anchor: the map and the other area are separate bundles, not router routes). */
function SwitchItem({ item }) {
  const { isMobile, state } = useSidebar();
  const tooltip = !isMobile && state === 'collapsed' ? item.label : undefined;
  const Icon = navIcon(item.icon);
  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild tooltip={tooltip}>
        <a href={item.href}>
          <Icon aria-hidden="true" />
          <span>{item.label}</span>
        </a>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

/**
 * @param {{brand: {name: string, badge?: string}, area: string, groups: import('./navModel.js').NavGroup[], pathname: string,
 *   user?: object, areaLink?: {href: string, label: string} | null, onSignOut: () => void}} props
 */
export function AppSidebar({ brand, area, groups, pathname, user, areaLink, onSignOut }) {
  // One active item: the longest matching path, so `/server-log/audit` does not also light up `/server-log`.
  const activeId = resolveNav(groups, pathname)?.item.id;
  const switchTo = switchGroup({ areaLink });
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild className="group-data-[collapsible=icon]:justify-center">
              <a href="/app" title={SHELL_COPY.openMap}>
                <img src="/logo.svg" alt="" width="20" height="36" className="h-8 w-auto shrink-0" />
                {/* Hidden (not clipped) in icon mode: the 32 px button would otherwise show a sliver of the brand name beside the logo. */}
                <span className="grid flex-1 text-left leading-tight group-data-[collapsible=icon]:hidden">
                  <span className="truncate font-semibold">{brand.name}</span>
                  {brand.badge ? <Badge variant="secondary" className="mt-0.5 w-fit">{brand.badge}</Badge> : null}
                </span>
              </a>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <nav aria-label={SHELL_COPY.sidebarLabel(SHELL_COPY.areas[area] ?? area)} className="flex flex-col gap-2">
          {groups.map((group) => (
            <SidebarGroup key={group.id}>
              {group.title ? <SidebarGroupLabel>{group.title}</SidebarGroupLabel> : null}
              <SidebarGroupContent>
                <SidebarMenu>{group.items.filter((item) => !item.hidden).map((item) => <MenuItem key={item.id} item={item} active={item.id === activeId} />)}</SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          ))}
        </nav>
        {/* Its own landmark, labelled by its title: the page menu above stays the only "… navigation" list. */}
        <nav aria-labelledby="sidebar-switch-title" className="mt-auto">
          <SidebarGroup>
            <SidebarGroupLabel id="sidebar-switch-title">{switchTo.title}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>{switchTo.items.map((item) => <SwitchItem key={item.id} item={item} />)}</SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </nav>
      </SidebarContent>
      <SidebarFooter><UserMenu user={user} onSignOut={onSignOut} /></SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
