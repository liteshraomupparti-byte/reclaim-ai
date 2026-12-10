import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatRelativeTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Recently';
  const diffMs = Date.now() - date.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatStatusLabel(status: string): string {
  const map: Record<string, string> = {
    reported: 'Reported',
    match_found: 'Match Found',
    verification_pending: 'Verification Pending',
    ownership_verified: 'Ownership Verified',
    handover_scheduled: 'Handover Scheduled',
    recovered: 'Recovered',
    closed: 'Closed',
    pending: 'Match Ready',
    reviewing: 'Reviewing',
    verified: 'Verified',
    disputed: 'Disputed',
    escalated: 'Under Review',
    rejected: 'Not Verified',
  };
  return map[status] || status.replace(/_/g, ' ');
}

export function getGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good morning';
  if (hr < 18) return 'Good afternoon';
  return 'Good evening';
}

export function getInitials(name: string): string {
  return name
    .split(' ')
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

export const CATEGORIES = [
  'Wallet',
  'ID & Cards',
  'Electronics',
  'Keys',
  'Bag & Backpack',
  'Bottle & Drinkware',
  'Accessories',
  'Eyewear',
  'Books & Notes',
  'Other',
];

export const CAMPUS_AREAS = [
  "St. Mary's Rehabilitation University",
  "St. Mary's Integrated Campus Hyderabad",
  "Dr. Bharathi Rao's Rehabilitation Center",
  "St. Mary's SMEC Block",
  "St. Mary's Engineering College",
  'Academic Block',
  'Library',
  'Hostel',
  'Cafeteria',
  'Sports Ground',
  'Parking Area',
];

export const CAMPUSES = [
  "St. Mary's Rehabilitation University",
  "St. Mary's Integrated Campus Hyderabad",
  'Deshmukhi Campus, Telangana',
];
