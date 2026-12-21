import { BarChart3, Bell, BellRing, Cloud, CloudLightning, History, Info, LayoutDashboard, Network, Radio } from 'lucide-react';

export const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/sensors', label: 'Live Sensor Monitoring', icon: Radio },
  { to: '/simulation', label: 'Flood Simulation', icon: CloudLightning },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/history', label: 'Historical Data', icon: History },
  { to: '/alerts', label: 'Alert History', icon: BellRing },
  { to: '/notifications', label: 'Notifications', icon: Bell },
  { to: '/cloud', label: 'Cloud & Settings', icon: Cloud },
  { to: '/architecture', label: 'System Architecture', icon: Network },
  { to: '/about', label: 'About Project', icon: Info },
];
