import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  XCircle,
} from 'lucide-react';
import type { LinkStatus } from '../types/books';

const STATUS_META: Record<
  LinkStatus,
  { label: string; colorClass: string; Icon: typeof CheckCircle2; spin?: boolean }
> = {
  verified: {
    label: 'Verified direct',
    colorClass: 'text-[#15803D]',
    Icon: CheckCircle2,
  },
  partial: {
    label: 'Page only',
    colorClass: 'text-[#B45309]',
    Icon: AlertTriangle,
  },
  verifying: {
    label: 'Verifying',
    colorClass: 'text-[#1E3A8A]',
    Icon: Loader2,
    spin: true,
  },
  pending: {
    label: 'Unverified',
    colorClass: 'text-[#475569]',
    Icon: Clock,
  },
  unreachable: {
    label: 'Unreachable',
    colorClass: 'text-[#B91C1C]',
    Icon: XCircle,
  },
  rejected: {
    label: 'Not a match',
    colorClass: 'text-[#B91C1C]',
    Icon: XCircle,
  },
};

export function LinkStatusLabel({ status }: { status: LinkStatus }) {
  const meta = STATUS_META[status] ?? STATUS_META.pending;
  const Icon = meta.Icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${meta.colorClass}`}
    >
      <Icon
        className={`w-3.5 h-3.5 shrink-0 ${meta.spin ? 'animate-spin' : ''}`}
        aria-hidden="true"
      />
      <span>{meta.label}</span>
    </span>
  );
}
