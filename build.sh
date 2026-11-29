#!/usr/bin/env bash
set -euo pipefail
: "${SUPABASE_URL:?Set SUPABASE_URL in Cloudflare Pages environment variables}"
: "${SUPABASE_ANON_KEY:?Set SUPABASE_ANON_KEY (publishable/anon key) in Cloudflare Pages environment variables}"
rm -rf dist
mkdir -p dist/demo
cp index.html styles.css app.js employee.html dist/
cp demo/hussein.html demo/hussein-mobile.html demo/employee-portal.html dist/demo/
cat > dist/supabase-config.js <<EOF
window.KHALIFA_SUPABASE_URL = "${SUPABASE_URL}";
window.KHALIFA_SUPABASE_ANON_KEY = "${SUPABASE_ANON_KEY}";
EOF
