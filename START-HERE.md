# QWiQ storefront update

The folder is linked locally to qwiq. Extracted copies need npx vercel link to the existing project. Use npx vercel deploy for preview and npx vercel --prod for production. Keep the existing database and secrets. The build preserves 119 local product photos and tries additional Skybags sources. Inspect /photo-review.html for failures. If all Skybags URLs fail a labelled category example appears. Product images and 3D shapes are illustrative.

## Accounts
Customers select Account → Create account or Sign in with email and password. New customer emails are unverified and cannot claim staff privileges. Current password users keep their credentials. Existing OTP or Google-only users without passwords cannot acquire an existing account by re-registering. They need verified recovery. Customer sessions renew on account reload for 365 days and end on logout, revocation, suspension or cookie loss. Staff have separate shorter sessions.

Staff use their existing verified account and password at /manage.html. Accounts without a configured password need verified recovery through the administrator.

## Delivery
The staff Orders panel can set a dispatch point per order using a label and coordinates. Enter the actual vehicle type and expected arrival when known. A dispatched order can receive positions from a staff device travelling with the package. Choose Share GPS and leave that tab visible. Opening Track loads a map, refreshes every 15 seconds and labels old positions as last reports. Only the customer's own device shows their current position on request. Map tiles share the viewed area with OpenStreetMap. The drop pin is stored with consent. Configure QWIQ_STORE_LABEL, QWIQ_STORE_LAT and QWIQ_STORE_LON as defaults. Optional embedded Google Maps uses QWIQ_GOOGLE_MAPS_BROWSER_KEY. The day estimate uses distance and shipping method, excluding weekends but not holidays. No carrier feed, live payment or real shipment is included.

## Checks
Run node tests/storefront19.cjs, node tests/studio.cjs, node tests/storefront.cjs and python tests/test_v14_tracking.py. The tests use simulated sessions, permissions and GPS data. Validate cameras, map tiles, mobile navigation, a second staff device and real sign-in on an HTTPS preview.

## Storefront v20
Brand and department views use same-tab browser history and respect reduced motion. Lens compares photos on the device using colour, shape and edges. A confident match limits the list to one type. If uncertain, choose a type manually. The camera preview and its snapshot are mirrored horizontally. Gallery uploads retain their orientation.

Pay on delivery, UPI, card, net banking and wallet are simulated checkout choices. No funds move and no credentials are needed. Signed-in orders include the method on the demo receipt.

## v21
Track order starts the map and requests device GPS automatically for active orders. Stop GPS or close tracking to end the watch. The blue point stays on the device. Tile requests disclose the displayed area to OpenStreetMap. A saved drop pin appears separately when available. Without a checkpoint, demo orders show a labelled repeating simulation anchored to the drop, dispatch location or a sample Hyderabad area. It does not update order status or create tracking records. A real checkpoint takes priority.

Lens uses a precomputed visual index for 119 bundled photos. Weak matches are labelled possible matches. The remote-only photo is excluded. Refresh the index when replacing assets.

## v22
The tracking map uses a cached canvas with continuous pan, pinch and wheel zoom. Demo routes repeat every three minutes through two numbered sample hubs. The paths illustrate progress and do not follow street geometry. Real checkpoints replace the sample route. Blue arrows show GPS heading or direction inferred from position changes. Green arrows indicate demo travel direction or movement between recent parcel GPS updates.

## v23 — Delivery and tracking
This version supersedes the previous map instructions. Use GPS or enter a delivery address and select a pin on the embedded OpenStreetMap picker. Verify the entrance before submitting. Guest details are kept on the device. Signed-in checkout saves the confirmed point to the order. GPS area suggestions use BigDataCloud.

Select Show driving route to share rounded route endpoints with the public OSRM demo server. The same choice is available in tracking. This service is for demo use. Configure a suitable provider and CSP before commercial use. Road previews follow the returned driving geometry and simulated hubs follow the path. This is not a courier itinerary. When routing is unavailable, disabled, or unsuitable for the reported transport, the tracker only shows known points. The vehicle symbol reflects the reported mode or the current simulated road leg.

Tests cover simulated routing responses, GPS and picker interactions, account isolation, checkout, search and catalogue logic. Live road data and browser rendering still require verification.

## v24 — Orders and catalogue
New guest orders store item IDs and quantities. Older guest records that only have a total and count cannot be reconstructed. Account order history, confirmation and tracking resolve photos from the catalogue. Track order shows a demo truck even without routing. A confirmed checkpoint takes precedence. Select the vehicle control to recenter. Driving geometry still requires OSRM consent and availability.

The catalogue has 192 sample listings across 27 categories. The 72 new listings use illustrative INR prices. See public/product-sources-v24.json for listing and photo links. 119 photos are bundled locally. The Vercel build tries to cache the remaining 73 from external sources and checks file headers, size and duplicates. Check /photo-review.html after deployment. Source availability, exact variants and commercial usage rights need review before commercial use.

Regression checks cover thumbnail markup, tracking with and without a route, GPS, address selection, search, assistant lookup, checkout and account isolation. The upgrade test uses SQLite and preserves seller edits and inventory. Chrome could not be launched in this workspace. No live deployment or PostgreSQL run is claimed.

## v25 — Order access and route visibility
Use My orders beside Lens or on the confirmation screen. Guest history stays on the browser that placed the order. Signed-in customers see their own server history, including older account orders. Older guest orders created without item IDs cannot show matching photos. The map shows a demo dispatch marker when routing is off. With routing enabled, the three-minute preview stops at the destination without affecting actual delivery status. Real parcel reporting takes priority.

The catalogue now has 216 items and 107 brands. 119 images are local, and the build tries to import the remaining 97. New source links are in public/product-sources-v25.json. Prices are examples. Check availability and usage rights before commercial launch.

## v27 storefront
The catalogue has 221 items. Five YouTube embeds load in Shorts with one active player. Check playback, browser autoplay settings and remote image availability after deployment. Price sliders work alongside typed prices. One demo option per item is saved in this browser and copied onto the order. Options share stock and price. Ask for a full black outfit under ₹7,000 to test budget matching.

For demo orders with a delivery pin the three-minute preview starts when tracking opens. Red shows the remaining path and green shows progress. A dashed path is illustrative. Share the route endpoints with OSRM to request street geometry. Neither preview represents live courier progress. A reported checkpoint takes priority.

## v28 production update
All 221 seed items have bundled photos. Some listings use representative product images. The brand showcase was removed. Brand filters and model suggestions follow the search results. Saved addresses are under Account, with a saved delivery point available during checkout.

For owner access set QWIQ_BOOTSTRAP_ADMIN_EMAIL to the authorized Gmail address and configure Google Identity Services. Use Account → Studio owner access, choose a private password and complete Google sign-in as that owner. Existing suspended accounts and mismatched identities remain blocked. Admin includes seller functionality. No OTP is required.

The demo tracker calculates elapsed time from checkout. It shows packing and pickup for the first 15 seconds, then a 30-minute simulated delivery. Road geometry requires consent and OSRM availability. Without a route the tracker shows the stage and available points. Real reported checkpoints supersede the simulation.
