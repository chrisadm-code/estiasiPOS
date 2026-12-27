# No dependencies: talks to the Docker Engine API over the mounted socket, and
# verifies release signatures with node:crypto — no cosign binary in here, so the
# sidecar that holds the Docker socket stays as small as it was.
FROM node:24-alpine
WORKDIR /app
COPY server.js ./
# Trust root for the release digests. Baked into the image on purpose: a key read
# from a mounted file or fetched over the network would be as movable as the tag
# it is meant to protect. Rotating it means a new image, which is the point.
COPY update-signing.pub /app/update-signing.pub
USER root
EXPOSE 8080
CMD ["node", "server.js"]
