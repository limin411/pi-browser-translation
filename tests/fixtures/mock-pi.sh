#!/usr/bin/env bash
set -euo pipefail

# Offline mock pi CLI fixture for W01-W04 tests.
# Control files are read from the current working directory (the bridge's
# private sandbox directory), so tests never need to mutate process.env.
work_dir="${PWD}"

if [[ "${1:-}" == "--version" ]]; then
  echo "pi 0.0.0-mock"
  exit 0
fi

# Log every non-version invocation (argv, cwd, stdin) for offline assertions.
calls_root="${work_dir}/.mock-pi-calls"
call_dir="${calls_root}/call-$$-${RANDOM}"
mkdir -p "${call_dir}"
: > "${call_dir}/argv.bin"
printf '%s\0' "$0" >> "${call_dir}/argv.bin"
for arg in "$@"; do
  printf '%s\0' "${arg}" >> "${call_dir}/argv.bin"
done
pwd -P > "${call_dir}/cwd.txt"
cat > "${call_dir}/stdin.txt"

has_list_models=0
for arg in "$@"; do
  if [[ "${arg}" == "--list-models" ]]; then
    has_list_models=1
  fi
done

if [[ "${has_list_models}" -eq 1 ]]; then
  if [[ -f "${work_dir}/.mock-pi-list-fail" ]]; then
    echo "Error: mock unable to list models" >&2
    exit 1
  fi
  echo "WARN: mock noisy stderr while listing models" >&2
  printf 'provider   model      context   max-out   thinking   images   \n'
  printf '\n'
  printf 'mock       model-a    128K      16K       yes        no       \n'
  printf 'mock       model-b    64K       8K        no         yes\n'
  printf 'mock       model-c    32K       4K        true       false\n'
  exit 0
fi

sleep_file="${work_dir}/.mock-pi-sleep-seconds"
if [[ -f "${sleep_file}" ]]; then
  sleep_secs="$(tr -d '[:space:]' < "${sleep_file}")"
  if [[ -n "${sleep_secs}" ]]; then
    active_dir="${work_dir}/.mock-pi-active"
    mkdir -p "${active_dir}"
    marker="${active_dir}/$$-${RANDOM}"
    printf '%s\n' "$$" > "${marker}"
    sleep "${sleep_secs}" &
    sleep_child=$!
    cleanup() {
      rm -f "${marker}"
    }
    on_term() {
      kill "${sleep_child}" 2>/dev/null || true
      cleanup
      exit 143
    }
    trap cleanup EXIT
    trap on_term TERM INT
    wait "${sleep_child}" || true
    cleanup
    trap - EXIT TERM INT
  fi
fi

mode="normal"
mode_file="${work_dir}/.mock-pi-response-mode"
if [[ -f "${mode_file}" ]]; then
  mode="$(tr -d '[:space:]' < "${mode_file}")"
fi

provider="mock"
model="unknown"
prev=""
for arg in "$@"; do
  if [[ "${prev}" == "--provider" ]]; then
    provider="${arg}"
  fi
  if [[ "${prev}" == "--model" ]]; then
    model="${arg}"
  fi
  prev="${arg}"
done

case "${mode}" in
  auth-error)
    echo "Error: No API key found for provider ${provider} (401 Unauthorized)" >&2
    exit 1
    ;;
  model-not-found)
    echo "Error: Model ${provider}/${model} not found" >&2
    exit 1
    ;;
  upstream-error)
    echo "Error: upstream exploded with Authorization: Bearer sk-secret1234567890" >&2
    exit 1
    ;;
esac

MOCK_STDIN_FILE="${call_dir}/stdin.txt" \
MOCK_PROVIDER="${provider}" \
MOCK_MODEL="${model}" \
MOCK_MODE="${mode}" \
node <<'NODE'
const fs = require("node:fs");

const stdinText = fs.readFileSync(process.env.MOCK_STDIN_FILE, "utf8");
const match = stdinText.match(/<segments_json>\n([\s\S]*)\n<\/segments_json>\n?$/);
if (!match) {
  console.error("mock-pi: missing segments_json wrapper");
  process.exit(2);
}

let items;
try {
  items = JSON.parse(match[1]);
} catch (err) {
  console.error(`mock-pi: invalid segments JSON: ${err.message}`);
  process.exit(2);
}

const label = `${process.env.MOCK_PROVIDER}/${process.env.MOCK_MODEL}`;
const mode = process.env.MOCK_MODE || "normal";
let rows = items.map((item) => ({
  id: item.id,
  t: `[${label}] ${item.t}`,
}));

if (mode === "partial") {
  const filtered = rows.filter((row) => row.id !== 1);
  rows = filtered.length === rows.length && rows.length > 0
    ? rows.slice(0, -1)
    : filtered;
}
if (mode === "blank") {
  rows = rows.map((row) => ({ id: row.id, t: "   " }));
}

let output;
if (mode === "invalid-json") {
  output = "this is not a json array";
} else {
  output = JSON.stringify(rows);
  if (mode === "fenced") {
    output = `\`\`\`json\n${output}\n\`\`\``;
  }
}
process.stdout.write(output);
NODE
