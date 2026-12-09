# Aura Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default-Deny Catch-All**: Any path outside explicit match blocks is denied for read and write.
2. **PII Isolation**: User profile documents (`/users/{userId}`), saved addresses (`/users/{userId}/addresses/{addressId}`), orders (`/orders/{orderId}`), and support tickets (`/supportTickets/{ticketId}`) are strictly readable and listable only by the owning authenticated user (`request.auth.uid == userId`) or a verified admin (`isAdmin()`).
3. **Verified Identity & Anti-Spoofing**: All write operations require `request.auth != null && request.auth.token.email_verified == true`. Admin email checks strictly enforce `request.auth.token.email_verified == true`.
4. **Master Gate Subcollection Sync**:
   - Product reviews (`/products/{productId}/reviews/{reviewId}`) require parent product existence via `exists()` and `incoming().productId == productId`.
   - Support messages (`/supportTickets/{ticketId}/messages/{messageId}`) fetch the parent `/supportTickets/{ticketId}` via `get()` to confirm `ticket.userId == request.auth.uid || isAdmin()`, and verify `senderRole` (`'support'` restricted to `isAdmin()`, `'customer'` restricted to ticket owner).
5. **Immutable Ownership & Timestamps**: `userId`, `uid`, and `createdAt` cannot be modified after creation; `createdAt` and `updatedAt` must equal `request.time`.
6. **Terminal State Locking**: Orders reaching `delivered` or `cancelled` and support tickets reaching `resolved` (except customer reopen or admin correction) are locked against arbitrary tampering; customers cannot self-promote order status from `confirmed` to `delivered` or alter order totals.
7. **Strict Keys & Boundary Limits**: Every document write validates `keys().hasAll(...)` and `keys().hasOnly(...)` on create, `affectedKeys().hasOnly(...)` on update, string `.size()` limits, numeric ranges, and `isValidId()` regex (`^[a-zA-Z0-9_\-]+$`) on document IDs.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Shadow Field Injection on Profile Create**: Creating `/users/{uid}` with extra field `isAdmin: true`.
2. **Unverified Email Spoofing**: Admin-restricted write with `email == 'joelonoruoiza@gmail.com'` and `email_verified == false`.
3. **Cross-User Order Read**: User B calling `get` or `list` on `/orders/{orderId}` owned by User A.
4. **Order Total Tampering**: Customer updating `/orders/{orderId}` to change `total` from `285` to `1`.
5. **Order Status Escalation**: Customer updating `/orders/{orderId}` to set `status: 'shipped'` or `'delivered'`.
6. **Support Role Spoofing**: Customer creating a `/supportTickets/{id}/messages/{msgId}` with `senderRole: 'support'`.
7. **Cross-User Address Scraping**: User B calling `list` on `/users/{userA}/addresses`.
8. **ID Poisoning**: Creating `/orders/<2000-char-id>` or `/users/{uid}/cartItems/invalid$id`.
9. **Client Timestamp Forgery**: Creating an order with `createdAt` backdated instead of `request.time`.
10. **Non-Admin Product Tampering**: Regular customer attempting `create` on `/products/{productId}`, modifying `price`/`title`, or increasing/negating `stockCount`.
11. **Orphaned Review Creation**: Creating a review under `/products/nonexistent-id/reviews/r1`.
12. **Blanket Order List Query**: Unscoped `list` on `/orders` by a non-admin user without `where('userId', '==', uid)`.
