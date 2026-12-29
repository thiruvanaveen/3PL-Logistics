// Every page in the app. The sidebar, page titles and links all read from this one list.
export const ROUTES = [
  { href: '/', name: 'Yard', icon: 'home' },
  { href: '/warehouse', name: 'Warehouse inside', icon: 'warehouse' },
  { href: '/inventory', name: 'Inventory', icon: 'box' },
  { href: '/shipments', name: 'Shipments', icon: 'truck' },
  { href: '/dock-plan', name: 'Dock plan', icon: 'clip' },
  { href: '/forklifts', name: 'Forklifts', icon: 'fork' },
  { href: '/team', name: 'Team', icon: 'users' },
  { href: '/reports', name: 'Reports', icon: 'chart' },
  { href: '/settings', name: 'Settings', icon: 'gear' },
] as const;
