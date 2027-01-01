# ADR 0027: Attachments

- Status: accepted
- Date: 2026-11-30

## Context

Burak asked for files and pictures in channels and conversations. Text is not end-to-end
encrypted yet (ADR 0007 covers voice; text is planned), and Burak worried that storage
could be abused for videos. Four choices: where files live, how they are encrypted, the
limits, and what happens to pictures.

## Decision

**Where (1B).** An S3-compatible object store. In development SeaweedFS 4.53 in Docker
(Apache-2.0; MinIO no longer publishes images), any S3 service later. The apps upload and
download straight to and from it through short-lived signed links (AWS Signature Version
4, tested against AWS's own example), so files never pass through Phoenix. An upload
link is bound to the exact size asked for: a larger upload is refused by the store.

**Encryption (2C).** The app encrypts each file with AES-GCM and a new 256-bit key; the
store only ever holds the encrypted bytes. The key and nonce travel with the message
(with the file's name, type, size and, for pictures, width and height), so whoever may
read the message may open the file. Until text is end-to-end encrypted the server can
see the keys; once it is, files become end-to-end encrypted with no stored file to move.
The server cannot make thumbnails: pictures are decrypted on the device.

**Limits (3B, against abuse).** At most 25 MB a file and 5 files a message; 2 GB stored
per person; 500 MB uploaded a day (deleted ones count too, ADR 0208); 10 uploads a minute. Videos are allowed. Compression
would not help (pictures and videos are already compressed, and encrypted bytes cannot
be compressed): the limits do. All of them are configuration. No expiry for now; to be
reconsidered with real usage.

**Pictures (4A).** JPEG, PNG and WebP are made at most 2048 px on their longer side and
saved again as WebP in the app before encryption, which drops their location and camera
data (a 3000×2000 photo of 234 kB became 27 kB). GIFs and other files go as they are.

**In the apps.** A paperclip in the composer, files dropped on the channel or pasted;
the files wait above the composer (name, size, remove) and go with Send ("Uploading
1/2…"). A message may be only files. Pictures show at most 360×280 in a box sized
before they load (the list never jumps) and open full size over the page with "Save";
videos (MP4, WebM) are fetched and played only on request; other files are cards that
download and decrypt on click. Previews of a message that is only files say "Sent a
file" or "Attachment".

**Keeping and deleting.** An `attachments` row records each stored file (uploader, its
stored size, its message). Deleting a message deletes its files at once. Uploads never
sent (after an hour), and files whose message went with a deleted community,
conversation or account, are removed with their objects by the daily clean-up
(ADR 0009).

## Consequences

- `Nosilence.Storage` (S3, or memory in tests), `Nosilence.Attachments`,
  `POST /api/attachments` (an id and upload link), `GET /api/attachments/usage`;
  `attachments` accepted when sending and returned in message payloads with download
  links (an hour).
- Client: `attachments/files.ts` (prepare, encrypt, upload, open) and
  `attachments/Attachments.tsx`; the desktop CSP allows the store.
- Production needs an S3 service, its endpoint and keys (`STORAGE_*`), and CORS for the
  apps' origins (Deferred, Phase 12).


## Amendment (2026-12-01)

In channels, the files' names, types, sizes and keys now travel inside the message's
ciphertext (ADR 0030); the server keeps only the file ids, so files in channels are
end-to-end encrypted. Conversations follow with E3.
Since ADR 0031 the same holds in conversations: every file is end-to-end encrypted.
