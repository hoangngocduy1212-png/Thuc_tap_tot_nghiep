# MongoDB Collections

## `appointments`

Appointment records reference `listings`, renter and landlord users. `status` is one of `pending`, `confirmed`, `counter`, `rejected`, `expired`, `completed`, `noshow`, `unconfirmed`, or `cancelled`.

| Field | Type | Purpose |
| --- | --- | --- |
| `listingId`, `renterId`, `landlordId` | ObjectId | Listing and both parties |
| `time`, `proposedTime`, `respondBy` | Date | Current/proposed visit time and current response deadline |
| `status` | string | Current appointment state |
| `reminders` | array of `{ key: string, sentAt: Date }` | Atomic idempotency ledger for scheduled reminders; each key is claimed once before notification creation |
| `completedBy`, `cancelledBy`, `cancelledAt` | ObjectId/Date | Actor and timestamp for user-driven outcomes |
| `createdAt` | Date | Creation timestamp; this collection does not update `updatedAt` |

The `reminders` keys include `confirmed_1440m`, `confirmed_60m`, `response_pending`, `response_counter`, and `need_result`. A state transition away from the applicable state prevents later claims. Existing records without `reminders` are treated as having no reminder sent.

Indexes: unique partial `{ listingId: 1, time: 1 }` for confirmed appointments; `{ renterId: 1, status: 1 }`; `{ landlordId: 1, status: 1 }`; `{ status: 1, respondBy: 1 }`; `{ status: 1, time: 1 }` for reminder and result scans.

## `notifications`

Each notification belongs to a recipient and stores `type`, required display `title` and `message`, `read`, optional polymorphic `refType`/`refId`, and optional `refStatus`. Appointment notifications use `refType: "appointment"`; frontend navigation selects the renter or landlord route, then uses `refStatus` for the status tab and `refId` to focus the card. Notification records are persisted before best-effort Socket.IO delivery.

Index: `{ userId: 1, read: 1, createdAt: -1 }`.

## `conversations`

`landlord` conversations link one renter, one landlord and one listing. `participantKey` is a deterministic unique key for that tuple, used to make concurrent open requests idempotent without relying on a unique multikey index. `readState` contains one `{ userId, lastReadAt }` entry per participant. `lastMessage` stores `{ type, content, senderId }` and `lastMessageAt` drives inbox ordering.

Indexes: `{ participantIds: 1, lastMessageAt: -1 }`; unique partial `{ participantKey: 1 }` for landlord conversations with a key. Existing records without `participantKey` remain outside the partial unique index until migrated.

## `messages`

Messages store `type` (`text`, `listing_card`, or `system`), defaulting to `text`; `senderType` additionally allows `system` for appointment-originated conversation entries. A `listing_card` requires an immutable `listingSnapshot` containing `listingId, title, price, area, address, areaName, imageUrl, roomStatus`; the snapshot preserves what the renter asked about even if the listing changes or disappears. Other message types must not carry a snapshot.

Index: `{ conversationId: 1, createdAt: 1 }`; cursor pagination additionally orders by `_id` to disambiguate messages sharing a timestamp.