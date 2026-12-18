export interface VerdictRow {
  id?: unknown;
  status?: unknown;
  verifiedBookMatch?: unknown;
  isDirectDownload?: unknown;
  requiresAuthOrPaywall?: unknown;
  directDownloadUrl?: unknown;
  format?: unknown;
  confidence?: unknown;
  verificationNote?: unknown;
}

export function extractVerdictsJson(rawText: string): VerdictRow[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  const candidates: string[] = [trimmed];
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  if (fenced?.[1]) {
    candidates.push(fenced[1].trim());
  }

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  }

  for (const snippet of candidates) {
    try {
      const parsed = JSON.parse(snippet) as unknown;
      if (parsed && typeof parsed === 'object' && Array.isArray((parsed as { verdicts?: unknown }).verdicts)) {
        return (parsed as { verdicts: VerdictRow[] }).verdicts;
      }
      if (Array.isArray(parsed)) {
        return parsed as VerdictRow[];
      }
    } catch {
      // Try next JSON extraction candidate
    }
  }
  return [];
}
