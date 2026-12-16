#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
node import-photos.cjs --local
for test in tests/*.cjs; do node "$test"; done
for test in test_v14_tracking assistant_catalog test_marketplace test_cloud test_photo_import test_auth_v13 test_google_login test_upgrade24; do
  python "tests/$test.py"
done
