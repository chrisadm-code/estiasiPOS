# Release procedure
<!-- qms: id=QMS-22 version=1.0 stand=2026-12-27 autor=chrisadm freigabe=chrisadm naechste-pruefung=2027-06-30 -->

How a commit becomes a versioned release, and how a deployment pins one.

The short version: **a version number exists only because someone pushed a tag
`vX.Y.Z`.** Merging a pull request, pushing to `master`, or having a green CI run
never produces one. Everything else publishes `:edge`.

Consequence worth stating up front: a `master` build reports
`APP_VERSION=edge`, so the in-app update check cannot order it against a
release. Since `d5d48d1` the API says so (`notComparable: true`) and the page
shows "Not a release build" instead of claiming "Update available" for an older
release. Before that fix, `edge` parsed as `0.0.0` and every release looked
newer.

## 1. How the version is resolved

`.github/workflows/docker-publish.yml`, job `version`:

```bash
VERSION="$INPUT_VERSION"
if [ -z "$VERSION" ] && [ "$GITHUB_REF_TYPE" = "tag" ]; then
  VERSION="${GITHUB_REF_NAME#v}"
fi
# No version: a plain push to master. Build and publish :edge only.
if [ -z "$VERSION" ]; then VERSION="edge"; fi
```

That value is passed to the backend image as the build arg `APP_VERSION`, which
is what `UpdateService` reports as `currentVersion`. The web image does not use
it; the updater image has no version of its own.

## 2. What each trigger publishes

| Trigger | `VERSION` | Tags pushed |
|---|---|---|
| Push to `master` (path filter, see below) | `edge` | `:edge`, `:sha-<7>` |
| Tag `v2.1.1` | `2.1.1` | `:2.1.1`, `:latest` |
| Manual run with `version: 2.1.1` | `2.1.1` | `:2.1.1`, `:latest` |
| Manual run, empty `version` | `edge` | `:edge`, `:sha-<7>` |

Images: `estiasipos-backend`, `estiasipos-web`, `estiasipos-updater` — each built
for `linux/amd64` and `linux/arm64` on native runners, then merged into one
multi-arch manifest.

The `master` path filter is `apps/backend/**`, `apps/web/**`,
`packages/types/**`, `updater/**`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`,
`package.json`, `turbo.json`, `docker-publish.yml`. A docs-only or memory-only
commit therefore publishes nothing new. A `v*` tag push ignores the filter
entirely and always builds.

## 3. Normal release

```bash
# 1. Bump every version file (there is no changesets / release-please here)
#    package.json, apps/backend, apps/web, packages/types, mobile
#    plus a CHANGELOG entry.
git commit -m "chore(release): align version numbers at 2.1.1"
git push origin master
```

```bash
# 2. Wait for CI on that exact commit to be green.
#    The release gate polls it; a tag on a commit whose CI is still running
#    waits, a tag on a red commit aborts the publish.

# 3. Tag and push.
git tag -a v2.1.1 -m "EstiasiPOS 2.1.1"
git push origin v2.1.1
```

```bash
# 4. Debian packages and the GitHub release are a SEPARATE manual run.
#    deb.yml has no v* trigger.
gh workflow run deb.yml -f version=2.1.1
```

Order matters: step 4 asserts that the `:2.1.1` images exist (it runs
`docker manifest inspect` on every image written into the package). Run it
before `docker-publish` has finished and it fails with `manifest unknown`,
which is the intended behaviour — a `.deb` pinned to a missing tag would
install fine and then die at first start.

## 4. The release gate

`scripts/dev/release-gate.mjs` (ISO 9001 8.6) refuses to publish without proof
that `ci.yml` finished green for exactly this commit:

- **green** → `publish=true`, build proceeds
- **failed / timed_out / startup_failure / action_required** → run fails
- **every run cancelled** → `publish=false`, job green but nothing published

The third case is deliberate. `ci.yml` runs in concurrency group
`ci-${{ github.ref }}` with `cancel-in-progress: true`, so a push that lands
during the previous commit's CI cancels it. There is no evidence for that older
commit, and publishing it late would move `:edge` backwards past the newer
commit. Skipping is correct.

A `v*` tag push starts no CI of its own (`ci.yml` triggers on
`branches: [master]` and `pull_request` only), so the gate finds the completed
master run by `head_sha`. That is why the tag must point at a commit whose CI
already ran.

## 5. What "released" means per distribution channel

| Channel | Pinned to | Where |
|---|---|---|
| CasaOS / ZimaOS (`casaos/docker-compose.yml`) | `:2.0.0` (backend, web) | GHCR |
| `.deb` / `install-linux.sh` | the release's version tag | GHCR |
| Repo `docker-compose.yml` (source build) | `${APP_VERSION:-dev}` | local / GHCR |
| k3s manifests (`kds-deployment-greece/`) | `@sha256:…` digest | GHCR |

The `.deb` installer resolves the **latest published GitHub release**, so a tag
alone (no release, no assets) is invisible to it.

## 6. Pinning without a release: the `sha-` fallback

Every `master` push publishes a second, immutable tag next to `:edge`:

```bash
TAGS="-t $IMAGE:edge -t $IMAGE:sha-${GITHUB_SHA::7}"
```

`${GITHUB_SHA::7}` is the first seven characters of the commit hash, e.g.
`sha-d5d48d1`. Use it to pin a deployment to a known commit without cutting a
release:

```yaml
image: ghcr.io/chrisadm-code/estiasipos-backend:sha-d5d48d1
```

Two limitations, both real:

1. **Only `master` pushes produce it.** A `v*` tag publishes `:X.Y.Z` and
   `:latest`, not `sha-`. And the path filter applies — a docs-only commit
   produces no tag at all.
2. **The image still reports `APP_VERSION=edge`.** You get a reproducible
   *deployment*, not a comparable *version*: `/settings/updates` will show
   "Not a release build". Version comparison needs a real `vX.Y.Z` tag.

A `sha-` tag is never moved. `:edge` and `:latest` are moved on every publish.

## 7. Deploying on k3s

`imagePullPolicy` decides whether a pod restart means new code:

| `imagePullPolicy` | Behaviour |
|---|---|
| `Always` | pulls on every container start |
| `IfNotPresent` | uses the node cache when the image is present |
| (unset) | `Always` for `:latest`/no tag, `IfNotPresent` otherwise |

Rules for a POS that must not change under the operator's hands:

- **Pin by digest** — `ghcr.io/…@sha256:…` — when the rollout must be
  byte-identical. A digest cannot be re-pointed; `IfNotPresent` is then safe
  because the cache *is* the right image.
- **Pin by `sha-<7>`** when you want a stable commit without a release.
- **Never a moving tag with `Always`.** `:edge` + `Always` re-deploys whatever
  landed last on every restart, including the nightly reboot — an unreviewed
  update with no rollback path.
- **Never a moving tag with `IfNotPresent`.** The node keeps the cached image, so
  a restart changes nothing while the tag has moved on; across several nodes the
  same tag name can mean different code.
- **Record the running digest after every rollout.** Without it a rollback needs
  `kubectl rollout undo`, and that only reaches `revisionHistoryLimit`
  ReplicaSets (default 10). On the Greek node the backend deployment is already
  at revision 104, so most of that history has been pruned.

Rollback with a digest pin is exact:

```bash
kubectl -n kds rollout undo deploy/kds-backend   # previous ReplicaSet
kubectl -n kds set image deploy/kds-backend backend=ghcr.io/…@sha256:<old>
```

**The in-app updater does not work on k3s.** `updater/server.js` talks to
`/var/run/docker.sock`; a k3s node runs containerd, so the sidecar would fail on
its first pull. On k3s "Update now" correctly answers "This install has no
updater" — updating is a manifest change plus `kubectl apply`, as above. The
Docker/CasaOS deployment is the one the sidecar is built for.

## 8. Known inconsistencies

Three moving-tag pins are inconsistent with a versioned release:

1. **k3s namespace `pos-grc`** runs `:edge` with `imagePullPolicy: Always`
   (host `kds-gr.chriscybercheck.de`). Every restart of that pod takes whatever
   `:edge` currently is. Either pin it, or declare the namespace a scratch
   environment in writing.
2. **`casaos/docker-compose.yml`** pins backend and web to `:2.0.0` but the
   updater to `:edge` (line 113). The updater is version-agnostic in behaviour,
   but the pin should still be a version or a digest so the installed stack is
   describable in one version number.
3. **Repo `docker-compose.yml`** reads `${APP_VERSION:-dev}` for backend and web
   and `:latest` for the updater. A deployment that does not set `APP_VERSION`
   pulls `:dev`. Already tracked under "Not yet done" in `CHANGELOG.md`.

## 9. Checklist

- [ ] every version file bumped, `CHANGELOG.md` updated
- [ ] `ci.yml` green on the exact commit to be tagged
- [ ] `git tag -a vX.Y.Z` pushed
- [ ] `docker-publish` finished; `:X.Y.Z` and `:latest` exist for all three images
- [ ] `gh workflow run deb.yml -f version=X.Y.Z` — release and assets created
- [ ] deployment pinned to digest or version tag, `imagePullPolicy` checked
- [ ] running digest written down (rollback path)
- [ ] `/settings/updates` shows the new version, not "Not a release build"
