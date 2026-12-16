# QWiQ 12.0 — Marketplace Cloud Preview

An incremental upgrade of the 11.1 Hero Restore Vercel source. All development listings are samples; no real charges, shipments, commercial offers or actual stored-value cards. This is a deployable preview candidate, not an audited production marketplace.

## Deployment (existing qwiqv10 project)

Extract the ZIP into a new folder. You should see `vercel.json`, `requirements.txt`, `public/`, `api/`, `login_otp.py` and this document directly inside it. Do not upload only `public/`, your `.env`, local SQLite database or backups.

```sh
cd ~/Downloads/GEN-AI
unzip QWiQ-Vercel-Marketplace-v12.zip -d QWiQ-Vercel-Marketplace-v12
cd QWiQ-Vercel-Marketplace-v12
npx vercel link
npx vercel deploy
```
Choose existing project **qwiqv10**. Test the preview at `/`, `/manage.html` and `/api/cloud-status`. Check images, For You/category filtering, Lens file selection, add to bag, wishlist moves, and the account page. A staff login must be denied to customers; if the API status returns 404, use CLI/Git deployment of the entire folder, not static Drop. Settings: Other framework, project root, `public` output, no custom build command. Leave Python dependency installation available.

After the preview works and you have verified permission for every image in use:

```sh
npx vercel deploy --prod
```
Open https://qwiqv10.vercel.app/. If old assets remain, unregister the previous service worker and hard-refresh. Vercel Hobby is for non-commercial personal projects; check current plan terms before commercial use. No paid services were provisioned.

## Marketplace additions

* 90 development listings (85 previous + five additions); 27 underlying categories. Fifteen department tabs, including For You, Fashion, Mobiles, Electronics, Beauty, Home, Appliances, Toys, Baby, Food, Auto accessories, Sports, Furniture, Books and Office & tools.
* Existing brand, keyword, sort and subcategory filters plus min/max price, sample rating, in-stock and discount filters. For You uses recent product views and wishlist when personalization is enabled; fresh sessions get a randomized ordering. Existing products remain intact.
* Horizontally scrolling sample promotion cards target actual listing IDs; pause/manual navigation and reduced-motion handling. Product share links use `/?product=ID`. Existing four hero cutouts and floating motion remain.
* Account menu: orders, wishlist, profile, addresses, language, notification settings, gift cards, saved payment methods, privacy, devices, FAQ, terms, policies/licences, activity, help, logout. Guest functionality is local. Account addresses, orders, support tickets, preferences and sessions require a connected database. Hindi and Telugu affect department and account navigation only, not full text translation. Gift cards and saved payment methods are information-only screens; no real functionality is implied. Browser notification permission/preferences do not create background or marketing messaging.
* Cart has quantities, removal, move to wishlist, buy now, checkout, demo coupon, MRP totals, estimated savings, recent views, wishlist and suggestions. Buy now adds a missing product and opens checkout for the current bag without discarding other items. Signed-in checkout uses a server-calculated quote with coupon and delivery; cart totals are estimates. No real charge.
* Lens file upload and camera capture input (where the browser supports mobile capture); local histogram/color comparison, not object recognition, and no guaranteed exact model matches. No image uploaded to the server.
* Admin/seller Studio at `/manage.html` (also linked in the footer and authorized account dashboard): catalogue and image upload, inventory, brands, campaigns, orders, customers, coupons, analytics, audit log, support. Existing role enforcement remains server-side. Single-photo listings are accepted to avoid fake alternate angles.
* Signup retains live 8–20 character uppercase/lowercase/digit/symbol/no-space and matching-password checks, with server validation. Added passwordless email OTP login for verified accounts. Separate challenge table, HMAC, five-minute expiry, five wrong attempts, rate limits, one-time use, secure cookies and no code in public response. Unknown emails receive the same request message and no message is sent. Device view lists active sessions, not physical hardware/location; other sessions can be revoked. Member preferences are saved in a new table. Guests have local-only preferences. No live SMTP or PostgreSQL test has been performed.

## Optional photo preparation

Existing six photographic-looking reference assets came from the user-supplied project and their original reuse rights are **unverified**. Do not publish without permission. In the ZIP, 6/90 primary images are reference raster files, 84/90 are SVG concept illustrations. There are no missing primary asset files, but the requested all-real-photo catalogue is NOT complete. Download access to external media was blocked in the build environment. Nine Commons source pages with explicit licence terms are in `photo_sources.json`; a downloader is provided to install representative photographs on a network-enabled Mac, without runtime hotlinking. It does not promise to fetch all 90 images. Check exact model/image suitability yourself; the photographs are representative only.

```sh
python3 -m venv "$HOME/.qwiq-photo-env"
"$HOME/.qwiq-photo-env/bin/python" -m pip install Pillow
"$HOME/.qwiq-photo-env/bin/python" fetch_photos.py
```
Use `fetch_photos.py --list` to see source pages. Downloads are validated and resized; each successful file updates the local catalogue, offline snapshot, credits and cache manifest. Failed downloads retain the previous illustration. The command returns nonzero if any downloads failed. The nine available sources are documented with authors and licence links. The legacy `sync_photos.py` helper can import the three earlier known photos from your local Mac if checksums match. More actual product photos must be supplied with reuse permission and uploaded through Studio. Verify photo rights and matching products before publishing; access to a Google search result is not a reuse licence.


See AUTHENTICATION.md for current sign-in and setup.
