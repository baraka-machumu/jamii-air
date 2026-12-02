// The portal's frame (App Flow §15.1, Design Brief §13).
//
// Three bands: a sidebar that names the sections, a top bar that says where you are and who you
// are signed in as, and the content. Admins-only links are hidden for a moderator - the API
// refuses them anyway, and a dead link is worse than no link.
//
// The sidebar collapses to icons (remembered per browser) and becomes an overlay below `lg`, so
// the portal is usable on a laptop screen and does not break on a tablet. When it is collapsed,
// each icon keeps its name in a tooltip *and* in aria-label: the tooltip is the convenience, the
// label is what a screen reader and a touch user get.
//
// Seller applications carries the number waiting (App Flow §16.11), and Payments the payments held
// for review (K6 P4), so either is seen from any page.
//
// The sidebar is Kidili purple, the page and the cards white (Design Brief 13.1): the portal
// reads as the same family as the app without becoming a brand showcase. The open page is a white
// pill on the purple, the way the app marks its open tab.
import { useState } from 'react';
import {
  ChevronLeft, FileWarning, Gauge, KeyRound, LogOut, Megaphone, Menu, Monitor, Moon, Package, Receipt, ScrollText,
  Shield, SlidersHorizontal, Store, Sun, Users, Wallet, X,
} from 'lucide-react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { SessionExpiryWarning } from '@/components/SessionExpiryWarning';
import { ToastHost } from '@/components/Toast';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup,
  DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Avatar } from '@/components/Avatar';
import { KidiliMark } from '@/components/KidiliMark';
import { usePaymentsWaiting } from '@/api/orders';
import { usePendingApplications } from '@/api/sellers';
import { cn } from '@/lib/utils';
import { logout } from '@/auth/session';
import { useSession } from '@/stores/session';
import { type ThemeChoice, useTheme } from '@/stores/theme';

interface NavItem {
  to: string;
  label: string;
  icon: typeof Gauge;
  superAdminOnly?: boolean;
  /** Shows how many are waiting beside the label. */
  counted?: 'applications' | 'payments';
}

/** Grouped the way the work runs: what you act on, then what you administer. */
const GROUPS: { heading: string; items: NavItem[] }[] = [
  {
    heading: 'Moderation',
    items: [
      { to: '/', label: 'Dashboard', icon: Gauge },
      { to: '/reports', label: 'Reports', icon: FileWarning },
      { to: '/users', label: 'Users', icon: Users },
      { to: '/rooms', label: 'Udaku rooms', icon: Megaphone },
    ],
  },
  {
    heading: 'Shops',
    items: [
      { to: '/seller-applications', label: 'Seller applications', icon: Store, counted: 'applications' },
      { to: '/products', label: 'Products', icon: Package },
      { to: '/orders', label: 'Orders', icon: Receipt },
      { to: '/payments', label: 'Payments', icon: Wallet, counted: 'payments' },
    ],
  },
  {
    heading: 'Administration',
    items: [
      { to: '/invites', label: 'Invite codes', icon: KeyRound },
      { to: '/audit-log', label: 'Audit log', icon: ScrollText },
      { to: '/admins', label: 'Admins', icon: Shield, superAdminOnly: true },
      { to: '/payment-settings', label: 'Payment settings', icon: SlidersHorizontal, superAdminOnly: true },
    ],
  },
];

const COLLAPSE_KEY = 'jamii-admin-sidebar-collapsed';

/** The page name for the top bar: the longest matching nav path wins, so /reports/:id says Reports. */
function sectionName(pathname: string): string {
  const all = GROUPS.flatMap((group) => group.items);
  const match = all
    .filter((item) => item.to === '/' ? pathname === '/' : pathname.startsWith(item.to))
    .sort((a, b) => b.to.length - a.to.length)[0];
  if (match) return match.label;
  if (pathname.startsWith('/posts')) return 'Reports';
  return 'Portal';
}

export function AppLayout() {
  const admin = useSession((s) => s.admin);
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem(COLLAPSE_KEY) === '1'; } catch { return false; }
  });
  const [drawer, setDrawer] = useState(false);
  const waiting = usePendingApplications().data ?? null;
  const payments = usePaymentsWaiting().data;
  const held = payments && payments.held !== '0' ? payments.held : null;

  const toggleCollapsed = () => setCollapsed((on) => {
    try { localStorage.setItem(COLLAPSE_KEY, on ? '0' : '1'); } catch { /* a preference, not data */ }
    return !on;
  });

  const visible = (items: NavItem[]) => items.filter((i) => !i.superAdminOnly || admin?.role === 'SUPER_ADMIN');

  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex min-h-screen bg-canvas">
        {/* Below lg the sidebar is an overlay; the scrim is only there when it is open. */}
        {drawer && (
          <button
            type="button"
            aria-label="Close menu"
            className="fixed inset-0 z-30 bg-black/40 lg:hidden"
            onClick={() => setDrawer(false)}
          />
        )}

        <nav
          aria-label="Sections"
          className={cn(
            'fixed inset-y-0 left-0 z-40 flex flex-col bg-linear-to-b from-sidebar to-sidebar-deep text-sidebar-foreground',
            'transition-[width,transform] duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0',
            collapsed ? 'w-16' : 'w-60',
            drawer ? 'translate-x-0 shadow-raised' : '-translate-x-full',
          )}
        >
          <div className={cn('flex h-16 shrink-0 items-center gap-2', collapsed ? 'justify-center px-2' : 'px-4')}>
            <Link to="/" className="flex min-w-0 items-center gap-2.5" aria-label="Kidili Admin, go to dashboard">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white shadow-sm">
                <KidiliMark className="size-7" />
              </span>
              {!collapsed && (
                <span className="flex min-w-0 flex-col leading-tight">
                  <span className="truncate font-display text-lg font-black tracking-wider">KIDILI</span>
                  <span className="truncate text-xs text-sidebar-muted">Admin portal</span>
                </span>
              )}
            </Link>
            <Button
              variant="ghost"
              size="icon"
              className="ml-auto size-8 hover:bg-white/10 lg:hidden"
              aria-label="Close menu"
              onClick={() => setDrawer(false)}
            >
              <X aria-hidden className="size-4" />
            </Button>
          </div>

          <div className="flex-1 overflow-y-auto p-2">
            {GROUPS.map((group) => {
              const items = visible(group.items);
              if (items.length === 0) return null;
              return (
                <div key={group.heading} className="mb-4">
                  {/* Collapsed, the headings would be noise; the groups still read as groups by the gap. */}
                  {!collapsed && (
                    <h2 className="px-3 pb-1.5 font-sans text-[0.6875rem] font-semibold tracking-widest text-sidebar-muted/80 uppercase">
                      {group.heading}
                    </h2>
                  )}
                  <ul className="space-y-0.5">
                    {items.map((item) => (
                      <li key={item.to}>
                        <SidebarLink
                          item={item}
                          collapsed={collapsed}
                          active={pathname === item.to}
                          count={item.counted === 'applications' ? waiting : item.counted === 'payments' ? held : null}
                          onNavigate={() => setDrawer(false)}
                        />
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>

          <div className="shrink-0 border-t border-white/10 p-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={toggleCollapsed}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className={cn('hidden w-full text-sidebar-muted hover:bg-white/10 hover:text-sidebar-foreground lg:flex', collapsed ? 'justify-center px-0' : 'justify-start')}
            >
              <ChevronLeft aria-hidden className={cn('size-4 transition-transform', collapsed && 'rotate-180')} />
              {!collapsed && <span>Collapse</span>}
            </Button>
          </div>
        </nav>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-3 border-b bg-canvas/85 px-4 backdrop-blur-md sm:px-6">
            <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open menu" onClick={() => setDrawer(true)}>
              <Menu aria-hidden className="size-4" />
            </Button>
            {/* Where you are. The screen below still owns its own <h1>. */}
            <span className="truncate font-display font-extrabold">{sectionName(pathname)}</span>

            <div className="ml-auto flex items-center gap-2">
              <ThemeMenu />
              {admin && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="sm" className="h-auto gap-2 rounded-xl px-2 py-1" aria-label={`Account: ${admin.displayName}`}>
                      <Avatar name={admin.displayName} />
                      <span className="hidden min-w-0 flex-col items-start leading-tight sm:flex">
                        <span className="truncate font-medium">{admin.displayName}</span>
                        <span className="truncate text-xs text-muted-foreground">
                          {admin.role === 'SUPER_ADMIN' ? 'Super-admin' : 'Moderator'}
                        </span>
                      </span>
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuLabel>{admin.email}</DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={() => void logout()}>
                      <LogOut aria-hidden />
                      Log out
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
          </header>

          <SessionExpiryWarning />
          <main className="mx-auto w-full max-w-[1600px] flex-1 p-4 sm:p-6">
            <Outlet />
          </main>
          {/* One host for the whole portal: a mutation inside a dialog confirms through it without
              the screen that opened the dialog knowing about it. */}
          <ToastHost />
        </div>
      </div>
    </TooltipProvider>
  );
}

function SidebarLink({ item, collapsed, active, count, onNavigate }: {
  item: NavItem;
  collapsed: boolean;
  active: boolean;
  /** How many are waiting, already formatted ("3", "50+"); null when none. */
  count: string | null;
  /** Below lg the sidebar is an overlay, so following a link has to close it behind you. */
  onNavigate: () => void;
}) {
  const link = (
    <NavLink
      to={item.to}
      end={item.to === '/'}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      aria-label={collapsed ? `${item.label}${count ? `, ${count} waiting` : ''}` : undefined}
      className={({ isActive }) => cn(
        'relative flex items-center gap-3 rounded-xl px-3 py-2.5 font-display font-bold transition-colors',
        collapsed && 'justify-center px-0',
        isActive
          ? 'bg-sidebar-active text-sidebar-active-foreground shadow-sm'
          : 'text-sidebar-muted hover:bg-white/10 hover:text-sidebar-foreground',
      )}
    >
      <item.icon aria-hidden className="size-4.5 shrink-0" />
      {!collapsed && <span className="truncate">{item.label}</span>}
      {count && (collapsed
        ? <span aria-hidden className="absolute top-1.5 right-2.5 size-2 rounded-full bg-sidebar-count ring-2 ring-sidebar" />
        : <span className="ml-auto rounded-full bg-sidebar-count px-2 py-px font-sans text-xs font-bold tabular-nums text-sidebar-count-foreground">
          {count}<span className="sr-only"> waiting</span>
        </span>)}
    </NavLink>
  );

  if (!collapsed) return link;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{link}</TooltipTrigger>
      <TooltipContent side="right">{item.label}</TooltipContent>
    </Tooltip>
  );
}

const THEMES: { value: ThemeChoice; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
];

function ThemeMenu() {
  const { choice, setChoice } = useTheme();
  const current = THEMES.find((t) => t.value === choice) ?? THEMES[2]!;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="rounded-xl" aria-label={`Theme: ${current.label}`}>
          <current.icon aria-hidden className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>Theme</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={choice} onValueChange={(value) => setChoice(value as ThemeChoice)}>
          {THEMES.map((theme) => (
            <DropdownMenuRadioItem key={theme.value} value={theme.value}>
              <theme.icon aria-hidden className="text-muted-foreground" />
              {theme.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
