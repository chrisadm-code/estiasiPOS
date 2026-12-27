# Update signature and digest pinning
<!-- qms: id=QMS-23 version=1.0 stand=2026-12-27 autor=chrisadm freigabe=chrisadm naechste-pruefung=2027-06-30 -->

**Status: portiert, noch nicht aktiv.** The mechanism is in the tree and tested;
it becomes effective with the first signed release (see *Bootstrap* below).

Why: the updater pulled `repo:X.Y.Z` — a mutable tag. What that tag resolved to
was decided by the registry alone. A retagged image, a stolen GHCR token, or an
accidental tag drift would all have been installed without anything noticing.

## How it works

1. The backend calls `POST /v1/update {"version":"2.1.1"}` on the sidecar.
2. The sidecar downloads `digests.json` and `digests.json.sig` from the GitHub
   release `v2.1.1`.
3. It verifies the signature over `digests.json` against the public key **baked
   into the image** (`/app/update-signing.pub`, `node:crypto`, no extra
   dependency).
4. It checks that the `version` inside the signed file matches the requested
   one — a valid signature over an **old** list would otherwise be a replay.
5. It pulls each image as `repo@sha256:<index-digest>` and replaces the
   container with exactly that reference.

`digests.json` looks like this:

```json
{
  "version": "2.1.1",
  "images": {
    "estiasipos-backend": "sha256:…",
    "estiasipos-web": "sha256:…",
    "estiasipos-updater": "sha256:…"
  }
}
```

The digest is the **index digest** of the multi-arch manifest, not a platform
one — otherwise only one architecture would be installed. The engine resolves
it to the matching platform itself.

The image names in that map are the last path segment of the repository the
container actually runs, so a list signed for a different product cannot be
installed here: the lookup fails with `refusing to install an unlisted image`.

## What this closes

- **Retagging in the registry.** An overwritten `:2.1.1` fails, because the
  signed digest is pulled instead of the tag.
- **A stolen GHCR token / compromised registry access.** Without the signing
  key no matching `digests.json` can be produced.
- **Accidental tag drift** (wrong build under the right tag).
- **Replay** of an old, genuinely signed list onto another version.

## Limits — not "solved", read before operating

- **Whoever can write to this repository can do anything.** They can change the
  workflow, sign with the same key, and rebuild a release. That is not a hole in
  the procedure, it is the definition of the trust anchor: the anchor is the
  repository, not the registry. The gain is that an attack now needs **full repo
  write access** instead of only registry access.
- **The private key lives as the CI secret `UPDATE_SIGNING_KEY`.** Whoever
  obtains it can produce valid lists for arbitrary digests. Rotation = new
  keypair, new `updater/update-signing.pub`, new updater image.
- **`UPDATE_SIGNING_PUBKEY` / `UPDATE_SIGNING_PUBKEY_PEM`** let the operator
  override the key at runtime. That is for tests and rotation and it lowers the
  anchor to "whoever can change the container environment". Do not set them in
  production.
- **Releases before the first signed one** have no signed list. For them the
  updater falls back to the tag pull with a warning. That is deliberate:
  otherwise no existing installation would ever reach the first signed version.
  From `UPDATE_SIGNED_FROM` (default `2.1.1`) upward the signature is mandatory.
- **No transparency log.** `--tlog-upload=false` keeps the signing step
  offline-capable; there is therefore no public proof of *when* which digest was
  signed. If that is needed, use keyless cosign with Rekor — but then the Fulcio
  chain has to be verified in the updater, which is deliberately not part of
  this step.
- **The downgrade guard stays best-effort.** After a digest pin the container no
  longer carries a version in `Config.Image`; the version is read from
  `APP_VERSION`, which the images bake in. If it is missing or not semver
  (`:dev`, `:edge`), no comparison is possible and the guard is skipped.

## Bootstrap

The fork has three tags and only one of them is a signed release:

| Tag | Signed list | Note |
|---|---|---|
| `v2.0.0` | no | first fork release |
| `v2.1.0` | no | **tagged by mistake on an earlier commit** (`d5d48d1`, before this mechanism); its images carry no signature check |
| `v2.1.1` | yes | first signed release |

`UPDATE_SIGNED_FROM` therefore defaults to `2.1.1`, not `2.1.0`: a container on
`2.1.0` must still be able to update, and there is no signed list for that
version to verify.

- A container on `2.0.0` or `2.1.0` updating to `2.1.1`: signature required,
  list present — works.
- A container on `2.0.0` updating to `2.1.0`: tag pull with a warning, as before.
- A container on `2.1.0` updating to itself: not a release step, nothing to do.

If the first signed release ends up being a different version, set
`UPDATE_SIGNED_FROM` to it. Setting it lower than the first signed release makes
the signature mandatory for a version that has no list, and every update to it
fails.

## Setup (once, by the operator)

This fork reuses the keypair already in use by the TellerKlar sibling
repository, and `updater/update-signing.pub` is byte-identical to that one. That
is a deliberate choice: one secret to guard instead of two, in exchange for a
rotation that has to touch both products.

1. The keypair exists already (cosign v2, ECDSA P-256). Do **not** put the
   private key in the repository.
2. `updater/update-signing.pub` is the anchor; it ships as a copy inside the
   image.
3. In GitHub under *Settings → Secrets and variables → Actions*:
   - `UPDATE_SIGNING_KEY` = the complete content of `cosign.key`
   - `UPDATE_SIGNING_KEY_PASSWORD` = the password, if the key has one (leave
     empty otherwise)
4. Build a release with tag `v*`. The `sign` job in
   `.github/workflows/docker-publish.yml` creates `digests.json`, signs it,
   verifies the signature against `updater/update-signing.pub` **before** the
   upload, and attaches both to the release.

The signing step fails when `UPDATE_SIGNING_KEY` is missing — an unsigned
release is not published. If the release does not exist yet, the job creates it
before uploading.

To use a **separate** key for this fork instead: `cosign generate-key-pair`,
replace `updater/update-signing.pub`, store the new private key in this
repository's secret, and re-sign the test fixture
`updater/testdata/digests.json` (see the note at the top of
`updater/signature.test.mjs`).

## Verifying

```sh
# check the signature against the checked-in anchor
cosign verify-blob --key updater/update-signing.pub \
  --signature digests.json.sig --insecure-ignore-tlog=true digests.json

# unit tests of the verification logic (no network, no Docker)
node --test updater/*.test.mjs
```

The tests cover: a valid signature, a tampered list, a tampered signature, a
foreign key, an empty signature, a structurally invalid payload, digest format,
the signature-required boundary, digest pins in `splitImage`, `imageRef`, and the
downgrade check via `APP_VERSION`.

The test fixture is signed with the key whose public half is
`updater/update-signing.pub`. Its **bytes** are the signed artifact: changing the
image names inside it breaks the signature. That is why the fixture still names
`tellerklar-*` — the code under test never assumes a product name, it looks up
whatever repository the container runs.

## Why `node:crypto` and not cosign in the sidecar

The updater holds the Docker socket and is deliberately `node:24-alpine` **with
no dependency at all**. A cosign binary would bring ~90 MB of Go code plus
network access to Fulcio/Rekor into exactly the container that may replace
containers. cosign signs ECDSA over SHA-256 in DER form; `crypto.verify('sha256',
blob, pubkey, sig)` checks that without anything else.

## What this does not cover

- **k3s.** The sidecar talks to `/var/run/docker.sock`; a k3s node runs
  containerd, so the sidecar does not run there at all. On k3s the protection is
  the digest pin in the manifest, which is stronger than a signature because it
  names the content hash directly. See `RELEASING.md` §7.
- **The `.deb` installer.** It resolves the latest published GitHub release and
  installs version-pinned images; it does not verify `digests.json`.
