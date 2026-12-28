#!/usr/bin/env bash
set -euo pipefail

MODE="${1:-headless}"
if [ "$#" -gt 0 ]; then
  shift
fi

if [ "${1:-}" = "--" ]; then
  shift
fi

cd /workspace

if [ ! -d /workspace/node_modules ]; then
  bun install --frozen-lockfile
fi

run_headless() {
  if [ "$#" -gt 0 ]; then
    exec "$@"
  fi

  case "${PI_BROWSER_KIND:-}" in
    firefox)
      export PI_REQUIRE_FIREFOX_TEST=1
      exec bun test tests/browser-firefox.test.ts
      ;;
    edge)
      export PI_BROWSER_TARGET=edge
      export EDGE_BIN=/usr/bin/microsoft-edge-stable
      exec bun test tests/browser-dom.test.ts
      ;;
    *)
      echo "Unsupported PI_BROWSER_KIND: ${PI_BROWSER_KIND:-<unset>}" >&2
      exit 1
      ;;
  esac
}

run_vnc() {
  local browser_kind="${PI_BROWSER_KIND:-}"
  case "${browser_kind}" in
    firefox | edge) ;;
    *)
      echo "Unsupported PI_BROWSER_KIND for vnc mode: ${browser_kind:-<unset>}" >&2
      exit 1
      ;;
  esac

  bun run "build:${browser_kind}"

  export DISPLAY=:99
  local xvfb_pid=""
  local fluxbox_pid=""
  local x11vnc_pid=""
  local websockify_pid=""
  local browser_pid=""

  cleanup() {
    local exit_code="${1:-0}"
    trap - INT TERM
    for pid in "${browser_pid}" "${websockify_pid}" "${x11vnc_pid}" "${fluxbox_pid}" "${xvfb_pid}"; do
      if [ -n "${pid}" ] && kill -0 "${pid}" 2>/dev/null; then
        kill "${pid}" 2>/dev/null || true
      fi
    done
    wait 2>/dev/null || true
    exit "${exit_code}"
  }

  trap 'cleanup 0' INT TERM

  Xvfb :99 -screen 0 1440x900x24 -ac +extension GLX +render -noreset >/tmp/xvfb.log 2>&1 &
  xvfb_pid=$!
  for _ in $(seq 1 50); do
    if [ -S /tmp/.X11-unix/X99 ]; then
      break
    fi
    sleep 0.1
  done
  if [ ! -S /tmp/.X11-unix/X99 ]; then
    echo "Xvfb failed to start on display :99" >&2
    cleanup 1
  fi

  fluxbox >/tmp/fluxbox.log 2>&1 &
  fluxbox_pid=$!

  x11vnc -display :99 -forever -shared -nopw -rfbport 5900 -quiet >/tmp/x11vnc.log 2>&1 &
  x11vnc_pid=$!

  websockify --web=/usr/share/novnc/ 6080 127.0.0.1:5900 >/tmp/websockify.log 2>&1 &
  websockify_pid=$!

  echo "noVNC ready at http://127.0.0.1:6080/vnc.html (Ctrl+C to stop and destroy container)"

  case "${browser_kind}" in
    edge)
      microsoft-edge-stable \
        --no-sandbox \
        --disable-dev-shm-usage \
        --no-first-run \
        --no-default-browser-check \
        --user-data-dir=/tmp/edge-profile \
        --load-extension=/workspace/dist/edge \
        https://example.com &
      browser_pid=$!
      ;;
    firefox)
      mkdir -p /tmp/ff-profile
      cat >/tmp/ff-profile/user.js <<'EOF'
user_pref("xpinstall.signatures.required", false);
EOF
      echo "Firefox unpacked extension: load /workspace/dist/firefox/manifest.json from about:debugging#/runtime/this-firefox"
      firefox --no-remote -profile /tmp/ff-profile about:debugging#/runtime/this-firefox https://example.com &
      browser_pid=$!
      ;;
  esac

  local browser_exit=0
  wait "${browser_pid}" || browser_exit=$?
  cleanup "${browser_exit}"
}

case "${MODE}" in
  headless)
    run_headless "$@"
    ;;
  vnc)
    run_vnc
    ;;
  *)
    echo "Unsupported QA mode: ${MODE}. Expected headless or vnc." >&2
    exit 1
    ;;
esac
