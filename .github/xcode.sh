#!/bin/bash
# Lance xcodebuild, puis montre les erreurs et les mesures dans le résumé public de GitHub.
xcodebuild "$@" 2>&1 | tee xcode.log
code=${PIPESTATUS[0]}
resume() {
  lignes=$(grep -E "$2" xcode.log | sort -u | head -40 | cut -c1-400)
  [ -n "$lignes" ] && printf '::%s::%s\n' "$1" "$(printf '%s' "$lignes" | sed 's/%/%25/g' | awk '{printf "%s%%0A", $0}')"
}
resume notice "^MESURE"
if [ "$code" -ne 0 ]; then
  resume error "error:|failed:"
fi
exit "$code"
