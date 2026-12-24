#!/bin/sh
# The end-to-end tests in two halves at once: one build, two apps on their own ports.
# Not only for speed: the tests all come from one address, and together they make more
# changes in ten minutes than one app's own rate limit allows.
cd "$(dirname "$0")/.." || exit 1
npm run build > /dev/null || exit 1
E2E_BUILT=1 E2E_PORT=4183 npx playwright test --shard=1/2 --output=test-results/1 & a=$!
E2E_BUILT=1 E2E_PORT=4193 npx playwright test --shard=2/2 --output=test-results/2 & b=$!
wait $a; ra=$?
wait $b; rb=$?
[ $ra = 0 ] && [ $rb = 0 ]
