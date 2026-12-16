#!/bin/bash
# Pull an official Docker Hub image, such as node:22-bullseye, from the first
# registry that serves it, and tag it with its Docker Hub name. A later
# `docker run <image>` then finds it locally and pulls nothing.
#
# Usage: scripts/pull-image.sh <image> [docker pull options, e.g. --platform]
#
# On 2026-12-16 Docker Hub refused GitHub runners' anonymous pulls with
# "unauthorized: incorrect username or password" and "toomanyrequests: too
# many failed login attempts". Google's and Amazon's mirrors of Docker Hub's
# official images served the same manifest digests, so a build fails only
# when all three registries fail.

set -euo pipefail

if [ $# -lt 1 ]; then
  echo "Usage: $0 <image> [docker pull options]" >&2
  exit 2
fi

IMAGE="$1"
shift

# The mirrors carry only Docker Hub's official images (library/<name>).
case "$IMAGE" in
  */*)
    echo "$IMAGE is not an official Docker Hub image" >&2
    exit 2
    ;;
esac

for REGISTRY in mirror.gcr.io/library public.ecr.aws/docker/library docker.io/library; do
  if docker pull "$@" "$REGISTRY/$IMAGE"; then
    docker tag "$REGISTRY/$IMAGE" "$IMAGE"
    exit 0
  fi
  echo "Could not pull $REGISTRY/$IMAGE" >&2
done

echo "No registry served $IMAGE" >&2
exit 1
