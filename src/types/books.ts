export type BookFormatFilter = 'any' | 'pdf' | 'epub' | 'txt' | 'html';

export type BookFormat =
  | 'pdf'
  | 'epub'
  | 'mobi'
  | 'txt'
  | 'html'
  | 'audio'
  | 'multiple'
  | 'unknown';

export type LinkStatus =
  | 'pending'
  | 'verifying'
  | 'verified'
  | 'partial'
  | 'rejected'
  | 'unreachable';

export type VerificationConfidence = 'high' | 'medium' | 'low' | 'none';

export type SearchStatus = 'fetched' | 'verifying' | 'completed';

export interface CandidateLink {
  id: string;
  bookTitle: string;
  author: string;
  sourceTitle: string;
  sourceUrl: string;
  domain: string;
  snippet: string;
  format: BookFormat;
}

export interface BookLinkRecord extends CandidateLink {
  ownerId: string;
  searchId: string;
  status: LinkStatus;
  directDownloadUrl: string;
  verifiedBookMatch: boolean;
  isDirectDownload: boolean;
  requiresAuthOrPaywall: boolean;
  httpStatus: number;
  contentType: string;
  confidence: VerificationConfidence;
  verificationNote: string;
  createdAtMs: number;
  updatedAtMs: number;
  verifiedAtMs?: number;
  isSample?: boolean;
}

export interface BookSearchRecord {
  id: string;
  ownerId: string;
  query: string;
  authorFilter: string;
  formatFilter: BookFormatFilter;
  status: SearchStatus;
  totalLinks: number;
  verifiedCount: number;
  summary: string;
  createdAtMs: number;
  updatedAtMs: number;
  isSample?: boolean;
}

export interface VerificationResultPayload {
  id: string;
  status: Exclude<LinkStatus, 'pending' | 'verifying'>;
  directDownloadUrl: string;
  verifiedBookMatch: boolean;
  isDirectDownload: boolean;
  requiresAuthOrPaywall: boolean;
  httpStatus: number;
  contentType: string;
  confidence: VerificationConfidence;
  verificationNote: string;
  format: BookFormat;
}

export interface SearchApiResponse {
  query: string;
  summary: string;
  links: CandidateLink[];
}

export interface VerifyApiResponse {
  results: VerificationResultPayload[];
  checkedAt: string;
}

export type ActiveTab = 'search' | 'verified' | 'all' | 'history';
