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