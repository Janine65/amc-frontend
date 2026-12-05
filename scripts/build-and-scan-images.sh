#!/bin/sh
set -eu

if [ "$#" -lt 3 ] || [ $(( ($# - 1) % 2 )) -ne 0 ]; then
    printf 'Usage: %s COMPOSE_FILE SERVICE IMAGE [SERVICE IMAGE ...]\n' "$0" >&2
    exit 2
fi

compose_file=$1
shift

while [ "$#" -gt 0 ]; do
    service=$1
    image=$2
    shift 2

    printf '\nBuilding %s from %s\n' "$service" "$compose_file"
    docker compose -f "$compose_file" build "$service"

    printf '\nScanning %s for CRITICAL vulnerabilities with Trivy\n' "$image"
    mkdir -p "trivy_scans"
    trivy image -f json -o "trivy_scans/$service.json" --scanners vuln --severity CRITICAL --exit-code 1 "$image"
done
