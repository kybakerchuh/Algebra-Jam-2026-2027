# Security Specification — Algebra Jam OST Student Progress

## 1. Data Invariants
1. A `studentProgress` document lives exclusively at `/studentProgress/{userId}` where `userId == request.auth.uid`.
2. Unauthenticated or unverified-email requests cannot read, create, update, or delete any document.
3. Collection listing (`/studentProgress`) is strictly denied (`allow list: if false`) so no student can enumerate or scrape other students' records.
4. Every `studentProgress` document must contain strictly the required keys (`uid`, `displayName`, `lifetimeCorrect`, `lifetimeWrong`, `topics`, `createdAt`, `updatedAt`) and optional `legendUnlocked` (boolean) and `lifetimeWins` (integer `0..1000000`), with zero shadow keys.
5. `uid` must equal `request.auth.uid` on creation and is immutable forever.
6. `createdAt` must equal `request.time` on creation and is immutable forever; `updatedAt` must equal `request.time` on both creation and update.
7. `topics` must contain strictly the 11 OST Playbook topic keys (`LAZY_WAY`, `DATA_ANALYSIS`, `POLYNOMIALS`, `FUNCTIONS`, `QUADRATICS`, `EXPONENTIALS`, `LINEAR_1`, `LINEAR_2`, `SYSTEMS`, `EXPR_EQ_INEQ`, `SIMPLIFYING_EXPR`), each mapping strictly to `{ correct: int, wrong: int }` within `[0, 1000000]`.
8. On update, `lifetimeCorrect`, `lifetimeWrong`, `lifetimeWins`, and topic counters may only stay equal or increment monotonically (never forged downward), `legendUnlocked` (once `true`) cannot be reverted to `false`, and only allowed fields (`displayName`, `lifetimeCorrect`, `lifetimeWrong`, `lifetimeWins`, `topics`, `legendUnlocked`, `updatedAt`) can be modified.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Unauthenticated read/write**: `request.auth == null` targeting `/studentProgress/abc`.
2. **Unverified email write**: `request.auth.token.email_verified == false` targeting own doc.
3. **Cross-user read**: Signed-in user `uidA` calling `get` on `/studentProgress/uidB`.
4. **Cross-user collection list**: Signed-in user listing `/studentProgress`.
5. **Identity spoofing on create**: `uidA` creating `/studentProgress/uidA` with payload `{ uid: "uidB", ... }`.
6. **Shadow field injection**: Creating or updating `/studentProgress/uidA` with an extra field `{ isAdmin: true }`.
7. **ID poisoning**: Accessing `/studentProgress/` with invalid/oversized doc ID containing special characters (`$bad!id` or >128 chars).
8. **DisplayName overflow**: Updating `displayName` with a 500-character string (`> 120` limit).
9. **Client timestamp forgery**: Setting `createdAt` or `updatedAt` to a past/client Date instead of `request.time`.
10. **Immutable field tampering**: Attempting to alter `uid` or `createdAt` on an `update`.
11. **Topic key tampering / missing topic**: Sending `topics` missing `QUADRATICS` or containing an unknown topic key `HACKED`.
12. **Negative or overflowing counters**: Setting `lifetimeCorrect: -5` or `topics.LAZY_WAY.wrong: 99999999` or decrementing `lifetimeCorrect` / `lifetimeWins` below existing value.

## 3. Ladder Challenge Saves (`/ladderSaves/{userId}`) Invariants & Checks
1. A `ladderSaves` document lives exclusively at `/ladderSaves/{userId}` where `userId == request.auth.uid` and `request.auth.token.email_verified == true`.
2. `allow list: if false;` prevents any user from listing other students' ladder runs; `get`, `create`, `update`, `delete` are strictly owner-only.
3. `difficulty` must be one of `'rookie' | 'allstar' | 'legend'`.
4. `teams` must be a list of strictly 10 team code strings (`size() == 10`), and on `'legend'` `teams[8] == 'HTL'` (Heights Legends as Game #9) and `teams[9] == 'ALG'` (Algebra Titans as Game #10).
5. `currentIndex` must be an integer `0..9`, `wins` `0..10`, `losses` `0..1000`, `completed` boolean, and `midMatch` must contain strictly the validated numeric/boolean snapshot fields with bounded ranges (`quarter` `1..20`, fouls `0..4`, scores `0..999`, clock/turbo non-negative finite bounds).
6. `uid` and `createdAt` are immutable after creation; `createdAt` on create and `updatedAt` on create/update must equal `request.time`.

## 4. Public All-Time Leaderboard (`/leaderboard/{userId}`) Invariants & Checks
1. Strict PII split collection: `/leaderboard/{userId}` stores ONLY `uid`, `firstName` (`1..40` chars, Google Sign-In first name only), `totalWins` (`int 0..1000000`), `lifetimeCorrect` (`int 0..10000000`), and `updatedAt` (`== request.time`). No email addresses or full private profile data are stored here.
2. Public Top-10 queries (`orderBy('totalWins', 'desc').limit(10)` and `orderBy('lifetimeCorrect', 'desc').limit(10)`) are allowed via explicit `resource.data` field/type validation in `allow get` / `allow list`.
3. Create and update writes are strictly owner-only (`userId == request.auth.uid` with verified email), reject any shadow keys (`hasOnly`), enforce monotonic non-decreasing `totalWins` and `lifetimeCorrect`, and forbid deletion.

## 5. Head-to-Head Cloud Rooms (`/h2hRooms/{roomCode}` and `/h2hRooms/{roomCode}/slots/{slotId}`)
1. `allow list: if false;` on `/h2hRooms` and `/slots` so no user can enumerate or scrape active rooms.
2. Only verified signed-in users (`isSignedIn()`) may create a room (`hostUid == request.auth.uid`), join an open `LOBBY` room (`guestUid == ''`) via an allowlisted 4-key update (`guestUid`, `guestName`, `guestTeamId`, `updatedAt`), or participate in an active room (`hostUid == request.auth.uid || guestUid == request.auth.uid`).
3. Host simulation/lobby state lives in `/h2hRooms/{roomCode}` (writable only by `hostUid` after join); Guest inputs, actions, and math answers/continue flags live exclusively in `/h2hRooms/{roomCode}/slots/guest` (parent-gated via `get()` to `room.guestUid == request.auth.uid`).
4. Every fixed-size native array (`metaVec`, `flags`, `pVec`, `bVec`, `evVec`, `strVec`, `mVec`, `mFlags`, `mStrs`) uses strict `hasAll` + `hasOnly` (exact 22 keys), exact list length bounds, string size limits, and server-validated `updatedAt == request.time`.
