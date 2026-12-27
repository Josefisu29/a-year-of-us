# Firestore Security Specification — A Year of Us

## 1. Data Invariants
1. **Owner-Only Private Workspaces (`/users/{userId}/workspaces/{workspaceId}`):** Only the verified authenticated owner (`request.auth.uid == userId`) can read, create, update, or delete their workspace snapshot. No cross-user access or list scraping is possible.
2. **Master Gate for Live Circles (`/liveCircles/{circleId}`):**
   - Creating a Circle sets `ownerId == request.auth.uid` and atomically creates the owner's membership document via `existsAfter()`.
   - Subcollection reads/writes (`members`, `contributions`) verify active membership via `get()`/`exists()` on `/liveCircles/{circleId}/members/$(request.auth.uid)`.
   - Only `owner` or `contributor` members can post contributions; `viewer` members are strictly read-only.
   - A member joining via an invitation link can only create their own membership doc (`memberId == request.auth.uid`) with a non-owner role matching the Circle's `defaultInviteRole` (`contributor` or `viewer`) — never self-assigning `owner`.
   - Archived Circles (`status == 'archived'`) are terminal and block further content updates.
3. **PII-Free Hosted Celebrations (`/hostedCelebrations/{celebrationId}`):**
   - Celebration invitations store zero guest emails or private notes. Direct `get` by ID allows viewing an invitation link; `list` is restricted strictly to `resource.data.ownerId == request.auth.uid`.
   - Guest RSVPs (`/hostedCelebrations/{celebrationId}/rsvps/{rsvpId}`) are keyed by `request.auth.uid` (no email field stored), readable only by the respondent or the celebration owner, and writable only when the parent celebration exists and is not `completed`.
4. **Strict Temporal & Structural Integrity:** All `createdAt`/`updatedAt` timestamps must equal `request.time`. All document IDs match `^[a-zA-Z0-9_-]+$` (`<= 128` chars). Every string enforces explicit `.size()` bounds. No shadow fields allowed (`hasOnly`).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-user workspace read/write**: User B reads or writes `/users/userA/workspaces/primary`. -> **DENIED**.
2. **Workspace shadow field injection**: User A writes `{ ...validWorkspace, isAdmin: true }`. -> **DENIED** (`hasOnly`).
3. **Unverified email write**: Authenticated user with `email_verified: false` attempts to write a workspace or contribution. -> **DENIED**.
4. **Self-assigned Circle owner**: Non-owner creates `/liveCircles/c1/members/attacker` with `role: 'owner'`. -> **DENIED**.
5. **Viewer posting contribution**: Member with `role: 'viewer'` creates `/liveCircles/c1/contributions/x1`. -> **DENIED**.
6. **Non-member reading Circle contributions**: Outsider lists `/liveCircles/c1/contributions`. -> **DENIED**.
7. **Author spoofing in contribution**: Contributor submits `authorId: 'someone-else'`. -> **DENIED**.
8. **Archived Circle mutation**: Owner tries to modify an already `archived` Circle. -> **DENIED** (terminal state lock).
9. **Hosted Celebration scraping (`list`)**: Non-owner runs `list` on `/hostedCelebrations`. -> **DENIED**.
10. **Guest reading another guest's RSVP**: Guest B gets `/hostedCelebrations/cel1/rsvps/guestA`. -> **DENIED**.
11. **RSVP on completed celebration**: Guest creates/updates RSVP when parent celebration has `status: 'completed'`. -> **DENIED**.
12. **ID poisoning & timestamp forgery**: Client uses 200-char ID or forged `createdAt` not equal to `request.time`. -> **DENIED**.
