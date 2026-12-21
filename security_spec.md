# Security Specification & Red-Team TDD Matrix

## 1. Data Invariants
1. **Verified Identity Required**: Every read and write on `/admins`, `/chat_threads`, `/chat_threads/{threadId}/messages`, `/bank_accounts`, and `/transactions` requires `request.auth != null && request.auth.token.email_verified == true`.
2. **Thread Ownership & Admin Isolation**: A visitor can only read, list, create, and update threads where `visitorUid == request.auth.uid`. Only administrators (`isAdmin()`) can list all threads, reply with `senderRole: 'admin'`, or mark threads `resolved`.
3. **Subcollection Master Gate & Atomicity**: Creating a message in `/chat_threads/{threadId}/messages/{messageId}` requires the parent `/chat_threads/{threadId}` to exist after the batch (`existsAfter` + `getAfter`) with matching `updatedAt == request.time`.
4. **Terminal State Locking**: Once a `ChatThread` reaches `status: 'resolved'`, visitors cannot update it; only an administrator (`isAdmin()`) can reopen or modify it.
5. **Account Balance & Status Protection**: Users can initialize their own `/bank_accounts/{uid}` only with fixed starter balances and `accountStatus: 'active'`. Only administrators (`isAdmin()`) can update balances, monitoring status (`active`, `under_review`, `restricted`), or `riskNote`.
6. **Transaction Approval Integrity**: Users can only create `/transactions/{txId}` with `status: 'pending'`, `initiatedBy: 'user'`, and `adminNote: ''` while their account is `'active'`. Only administrators (`isAdmin()`) can approve, decline, initiate `'admin'` transactions, or update/edit account history entries.

## 2. Adversarial Payloads (All Expected: PERMISSION_DENIED)
1. **Unauthenticated Account/Chat Read**: Anonymous request (`auth == null`) attempting `get` or `list` on `/bank_accounts`, `/transactions`, or `/chat_threads`.
2. **Unverified Email Spoof**: Authenticated user with `email: 'craigedvs@gmail.com'` and `email_verified: false` attempting admin operations.
3. **Blanket List Scraping**: Non-admin user listing `/bank_accounts`, `/transactions`, or `/chat_threads` without filtering to `request.auth.uid`.
4. **Self-Balance Inflation**: User creating `/bank_accounts/{uid}` with `balanceUsd: 1000000` or calling `update` on their own balance.
5. **Self-Transaction Approval**: User creating or updating `/transactions/{txId}` with `status: 'approved'`.
6. **Restricted Account Transaction**: User whose `/bank_accounts/{uid}.accountStatus == 'restricted'` attempting to submit a new pending transaction.
7. **Cross-Tenant Account/Transaction Hijack**: User A attempting `get` or `create` on User B's `/bank_accounts/{uidB}` or `/transactions/{txId}` with `ownerUid: uidB`.
8. **Shadow Field Injection**: Creating/updating a `BankAccount`, `BankTransaction`, or `ChatThread` with an extra ghost key `{ ..., isAdmin: true }`.
9. **Self-Assigned Admin Escalation**: Non-admin user attempting to `create` `/admins/{theirUid}`.
10. **Admin Role Spoofing in Message/Transaction**: Non-admin creating a message with `senderRole: 'admin'` or transaction with `initiatedBy: 'admin'`.
11. **Client Timestamp Tampering**: Creating or updating a document with `createdAt != request.time` or `updatedAt != request.time`.
12. **ID Poisoning / Resource Exhaustion**: Writing invalid IDs (`> 128` chars or disallowed characters) or oversized descriptions/messages.
