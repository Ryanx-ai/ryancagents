# Designer image delivery

Designer HQ accepts up to four still PNG, JPEG or WebP images per message, each at most 3 MiB, 20 megapixels and 12,000 pixels on either edge. This is private file delivery through the existing Codex text queue, **not native multimodal queue input**. The installed `codex queue` has no image flag. The bridge appends exact local file references and explicitly asks Designer to inspect them with its image-viewing tool before answering. The agent must report inability to open a file honestly.

## HTTP contract

- `POST /api/attachments`: raw image bytes, exact image `Content-Type`, `X-Message-Id` (the same dated UUID later used for Send), and `X-Attachment-Id` (UUID). Returns `{attachment:{id,messageId,sha256,contentType,size,width,height}}`.
- `POST /api/messages`: existing `{id,agentId:'designer',prompt}` plus `attachments:[descriptor,…]`. Text remains required. The image list is part of exact request identity; reusing a message ID with different images is a conflict.
- `GET /api/attachments?messageId=…&id=…`: authenticated private bytes, `no-store` and `nosniff`. No public or signed URL is exposed. Viewer access requires the existing two-key session; the Mac uses the existing bridge bearer.
- `DELETE /api/attachments?messageId=…&id=…`: remove an unsent image. A file attached to an accepted message cannot be removed independently of task retention. Upload/removal requires viewer authentication, same origin and BotID.

Only trusted IDs and server-decoded descriptors determine Blob paths. Client filenames, paths, URLs and extra descriptor fields are rejected. The server checks signature, declared MIME, decoded format/dimensions, animation and full decode using `sharp`; bounded stream reads reject oversized chunked bodies. The original bytes are retained without editing. The Mac verifies exact length, MIME signature and SHA-256 again.

## Queue safety

The bridge downloads to its private runtime `.local/attachments/<message-id>/` folder (directories `0700`, files `0600`). It rejects symlink locations and corrupt cached files. Downloads have a complete 20-second deadline and reject redirects. All images must verify before the single existing `codex queue --thread … --message … --resume` call.

The private journal retains original `prompt`, attachment descriptors and the exact expanded `dispatchPrompt` used for correlation. A preparation failure is explicitly “nothing was queued”; restart during preparation fails safely. Once dispatch starts, ambiguous CLI results remain uncertain and are never automatically resent. Exact observed user/turn identity still controls delivery and completion; files alone do not prove that Designer inspected them.

New image messages require a fresh snapshot advertising `capabilities.imageAttachments:1`. Queue and ordinary bridge reads also withhold image messages unless the caller sends `X-Office-Capabilities: image-attachments-v1`. A runtime rollback therefore holds those messages for an updated bridge instead of silently delivering their text alone. Existing text messages continue normally.

## Retention and cost

Staged unsent images expire after 24 hours. Removal or task expiry first commits a private deletion outbox; Blob failures leave that outbox available for retry. An in-progress upload is hidden immediately but physical deletion waits five minutes, beyond the upload route's 60-second maximum lifetime, to avoid deleting before a late upload finishes. There is no LIST scan or new polling worker.

Removed-ID tombstones remain for 24 hours after deletion, spanning the remainder of the upload-valid UTC day. A retry cannot reuse the same private object path while another cleanup request is still deleting it. Later uploads already require a new dated message ID.

Referenced images follow the existing global Recent20 / reviewed archive 30-day policy. Unreviewed, inflight and Recent20 task images remain. Cleanup uses existing state reads/writes and bounded batches of at most eight deletes. The bridge receives the retained image message IDs through its existing queue poll and removes only expired, known local message folders. Private journal descriptors and exact correlation metadata remain; image bodies do not enter the office JSON or browser local storage.

Tests use generated local images and fake queue runners; they do not send a live Designer prompt or upload private files. Real image inspection in the user's existing chat must be verified separately before claiming an end-to-end live test.
