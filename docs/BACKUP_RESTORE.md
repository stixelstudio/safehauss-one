# Backup & restore (SafeHauss ONE)

## Backup (safe while the app is running)
```bash
npm run backup -- /path/to/private/backups
```
The command creates a new folder `safehauss-one-backup-<time>/` containing three things:

- `safehauss.db` is a consistent snapshot, taken with SQLite `VACUUM INTO`.
- `files/` holds every private upload: proofs, receipts, evidence and QR images.
- `manifest.json` lists a sha256 for every file, the record counts, the cash position and a books check.

Files are created with private permissions (0600 for files, 0700 for folders). **Bank details inside are encrypted with `APP_SECRET`.** Keep `APP_SECRET` in a safe place separate from the backup: without it the bank details cannot be read, and anyone who holds both can read them.

Suggested schedule:
- Daily backup.
- Keep 7 daily and 4 weekly copies.
- Keep one copy off the server, for example in a private Drive folder `99 Backups & Previous Versions` (manual upload).

## Restore (into a NEW place only)
```bash
npm run restore -- <backup-folder> <new-db-path> <new-files-dir>
```
- It refuses to write over an existing database or into a non-empty files folder.
- It then checks:
  - the database and every file checksum;
  - SQLite `integrity_check`;
  - the same record counts as the backup;
  - every upload the database points to exists;
  - the books check;
  - the same cash position.
- It prints `Restore verified` or a list of problems.

To switch to a restored copy, follow these steps:
1. Stop the app.
2. Point `DB_PATH` and `FILES_DIR` to the restored copy, using the same `APP_SECRET`.
3. Start the app.
4. Check that one booking, one PDF and one upload open correctly.

## Check the books at any time
```bash
npm run verify:books -- <db-path>
```

## Drill done on 24 Dec 2026 (staging data)
The record is in `docs/screenshots/backup-drill.txt`:
- 7 bookings, 17 documents, 9 uploads and cash RM121.50 were restored identically.
- A second restore over the same database was refused.
- The automated test `tests/qa.test.js` (S05) also starts the app on the restored copy and checks login, PDF, upload and encrypted bank reveal. It changes one byte in a copy of the backup and expects the restore to flag it.
