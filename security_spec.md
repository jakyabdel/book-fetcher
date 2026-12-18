# Security Specification — Folio Index

## Data Invariants
1. Every `/users/{userId}` document belongs exclusively to `request.auth.uid == userId`, with verified email required on write.
2. Every `/searches/{searchId}` document has an immutable `ownerId == request.auth.uid`, valid bounded string lengths, enum-checked `formatFilter`/`status`, integer counts `0..500`, and server-enforced `createdAt`/`updatedAt == request.time`.
3. Every `/searches/{searchId}/links/{linkId}` document requires its parent `/searches/{searchId}` to exist and be owned by `request.auth.uid` on single-document operations (`get`, `create`, `update`, `delete`). Its `ownerId` and `searchId` are immutable and match the parent and caller.
4. All `allow list` queries strictly evaluate `resource.data.ownerId == request.auth.uid` (no blanket reads, no client-delegated security).
5. All `sourceUrl` values match `^https?://.+` and non-empty `directDownloadUrl` values match `^https?://.+`.
6. Every single-document ID (`userId`, `searchId`, `linkId`) matches `^[a-zA-Z0-9_\-]+$` with length `<= 128`.

## Dirty Dozen Payloads (Expected: PERMISSION_DENIED)
1. **Identity Spoofing on Search Create**: `{ ownerId: "other-user", query: "Dune", ... }`
2. **Unverified Email Write**: Valid search payload from token with `email_verified: false`
3. **Ghost Field / Shadow Update**: Search create or update containing extra field `isAdmin: true`
4. **Immutable Owner Tampering**: Updating `/searches/{id}` with `ownerId: "attacker"`
5. **Cross-User PII Read**: Authenticated User B attempting `get /users/userA`
6. **Blanket List Scraping**: Listing `/searches` without `where('ownerId', '==', uid)`
7. **Orphaned Link Creation**: Creating `/searches/nonexistent/links/link1`
8. **Cross-Tenant Link Injection**: Creating `/searches/userA_search/links/l1` as User B
9. **Client Timestamp Forgery**: Creating a search with `createdAt: Timestamp(2020-01-01)`
10. **Dangerous URL Scheme**: Saving `sourceUrl: "javascript:alert(1)"` or `directDownloadUrl: "data:text/html,..."`
11. **Value Poisoning / Resource Exhaustion**: Updating `verificationNote` to a 5,000-character string or `httpStatus: "200"` (wrong type)
12. **ID Poisoning**: Creating `/searches/<200-char-invalid$id>`
