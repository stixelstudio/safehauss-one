# Test SafeHauss ONE free on GitHub Codespaces

Codespaces runs the app on a private GitHub machine for free. A personal account gets a monthly quota, about 60 hours on the smallest machine. It is for **testing with demo data only**. Do not enter real guests, real bank details or real door codes.

## Start (first time)
1. Open the repo `safehauss-one` on GitHub and choose **Code › Codespaces › Create codespace on main**. Wait about 2–3 minutes while it installs.
2. In the terminal at the bottom, run:
   ```bash
   bash scripts/staging-start.sh
   ```
   - It asks for a **host code**. Choose your own, at least 10 characters. It is not shown on screen and not saved in git.
   - It adds 5 demo bookings. To start empty, run `SEED_DEMO=0 bash scripts/staging-start.sh` instead.
3. In the **Ports** tab, find port **8790**. Right-click it and choose **Port Visibility › Public**. This is needed so a phone can open guest links without a GitHub login.
4. Open the link shown (`https://<name>-8790.app.github.dev/host`) and enter your host code.

## Next times
- Open the same codespace from GitHub › Codespaces, then run `bash scripts/staging-start.sh` again.
- Your data stays in `data/` inside the codespace.
- A codespace stops after about 30 minutes with nobody using it. While it is stopped, links do not open. Start it again before testing.

## Google Drive filing (optional)
In GitHub, go to **Settings › Codespaces › Secrets** and add these two secrets for the repo:
- `DRIVE_BRIDGE_URL`: the Apps Script `/exec` URL.
- `DRIVE_BRIDGE_SECRET`: the same value as the script's `SHARED_SECRET`.

Then restart the codespace.

## Limits
- This is not a live server. The URL changes if you create a new codespace.
- Deleting the codespace deletes the test data. Run `npm run backup -- backups` first if you want to keep it.
- Later, when you move to your own domain and a paid host, the same app runs unchanged: set `PUBLIC_BASE_URL`, `APP_SECRET` and the disk paths.
