set -u

report=domain-integrity.sarif
sarif_file=
sarif=false

usage_error() {
  printf 'domain-integrity action: %s\n' "$1" >&2
}

run_check() {
  local version=$INPUT_VERSION relative arg code=0
  local -a args=(--project "$INPUT_PROJECT" --config "$INPUT_CONFIG")

  if [[ -z "$version" ]]; then
    version=$(node -p 'require(process.env.ACTION_PATH + "/package.json").version.split(".")[0]') || return 2
  fi
  if [[ ! "$version" =~ ^[a-zA-Z0-9][a-zA-Z0-9.+_-]*$ ]]; then
    usage_error 'version must be an npm version, major or dist-tag'
    return 2
  fi

  cd -- "$GITHUB_WORKSPACE" && CDPATH='' cd -- "${INPUT_WORKING_DIRECTORY:-.}" || return 2
  relative=$(node -e '
    const fs = require("node:fs");
    const path = require("node:path");
    const relative = path.relative(fs.realpathSync(process.env.GITHUB_WORKSPACE), process.cwd());
    if (path.isAbsolute(relative) || relative.split(path.sep)[0] === ".." || /[\r\n]/.test(relative)) {
      console.error("domain-integrity action: working-directory must be under the workspace");
      process.exit(2);
    }
    process.stdout.write(relative.split(path.sep).join("/"));
  ') || return 2

  if [[ ${INPUT_CATEGORY:-domain-integrity} != domain-integrity ]]; then
    local category_hash
    category_hash=$(node -p 'require("node:crypto").createHash("sha256").update(process.env.INPUT_CATEGORY).digest("hex")') || return 2
    report=domain-integrity.$category_hash.sarif
  fi

  if [[ -n "$INPUT_BASELINE" ]]; then args+=(--baseline "$INPUT_BASELINE"); fi
  while IFS= read -r arg; do
    arg=${arg%$'\r'}
    case "$arg" in
      '') continue ;;
      --|--format|--format=*|--help|-h|--version|-V|--update-baseline|--update-baseline=*|--project|--project=*|-p*|--config|--config=*|-c*|--baseline|--baseline=*)
        usage_error "args cannot include $arg in a SARIF check"
        return 2 ;;
    esac
    args+=("$arg")
  done <<< "$INPUT_ARGS"

  npx --yes --package="domain-integrity@$version" -- domain-integrity check "${args[@]}" --format sarif > "$report" || code=$?
  if [[ -f "$report" ]]; then sarif_file=${relative:+$relative/}$report; fi
  case "$code" in
    0|1) ;;
    *) return 2 ;;
  esac
  if ! node -e '
    const fs = require("node:fs");
    try {
      const sarif = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
      if (sarif.version !== "2.1.0" || !Array.isArray(sarif.runs)) process.exit(1);
    } catch { process.exit(1); }
  ' "$report"; then
    usage_error 'check did not produce a SARIF report'
    return 2
  fi
  sarif=true
  return "$code"
}

code=0
run_check || code=$?
printf 'code=%s\nsarif-file=%s\nsarif=%s\n' "$code" "$sarif_file" "$sarif" >> "$GITHUB_OUTPUT"
