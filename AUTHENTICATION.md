# QWiQ v26
Use email and password for customer signup and sign-in. Staff use their existing verified staff account and password at /manage.html. Registration never provides staff privileges. No email code or Resend configuration is required. Existing users without a password need identity-verified recovery through the site operator. Never create another account as a way to claim an existing one.

Keep QWIQ_ENABLE_CLOUD_PREVIEW=1, QWIQ_DATABASE_URL and the existing AUTH_SECRET on the server. Preserve the configured owner email. Existing accounts, session records and historical tables are retained. No code is sent or accepted, including for the owner. Customer sessions renew on account load for up to a year. Staff sessions use a shorter expiry.

Run tests/test_v14_tracking.py and tests/test_marketplace.py with the development dependencies installed. Deploy the website separately. QWiQ.apk opens the hosted storefront in the default web browser and needs internet access. It contains no account secrets or app permissions. The Python builder in android uses a fresh signing key for each build. Rebuilding requires uninstalling the previous launcher before installation.
