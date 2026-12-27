// Tests for the release signature gate (M-23). Pure functions only, so they run
// in CI without network, Docker or a release.
//
// The fixture testdata/digests.json is signed with the private key whose public
// half is updater/update-signing.pub, which is baked into the image. Its *bytes*
// are the signed artifact: editing it breaks the signature and the first test
// below is the only warning you get. If the key is ever rotated, re-sign the
// fixture with the new key and replace update-signing.pub — a test that
// silently stops proving the check is worse than no test.
//
// The fixture names (tellerklar-*) are deliberately left as they were signed in
// the sibling project: renaming them would invalidate the signature. The code
// under test never assumes a product name — it looks up whatever repo name the
// container actually runs.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const {
  verifyDigests,
  verifySignature,
  parseDigests,
  signatureRequired,
  splitImage,
  imageRef,
  imageName,
  isPinned,
  versionOf,
  olderThan,
} = require("./server.js");

const dir = fileURLToPath(new URL("./", import.meta.url));
const key = readFileSync(`${dir}update-signing.pub`, "utf8");
const otherKey = readFileSync(`${dir}testdata/other-key.pub`, "utf8");
const blob = readFileSync(`${dir}testdata/digests.json`);
const sig = readFileSync(`${dir}testdata/digests.json.sig`, "utf8");
const D = (c) => `sha256:${c.repeat(64)}`;

test("a correctly signed digest list verifies", () => {
  const parsed = verifyDigests(blob.toString(), sig, key);
  assert.equal(parsed.version, "1.54.0");
  assert.match(parsed.images["tellerklar-backend"], /^sha256:[0-9a-f]{64}$/);
});

test("a tampered digest list is rejected", () => {
  // Swapping one digest is exactly the attack the signature exists to stop:
  // the registry would happily serve whatever that digest now names.
  const evil = blob.toString().replace("sha256:1111", "sha256:dead");
  assert.throws(
    () => verifyDigests(evil, sig, key),
    /not signed by the pinned update key/,
  );
});

test("a tampered signature is rejected", () => {
  const raw = Buffer.from(sig.trim(), "base64");
  raw[10] ^= 0xff;
  assert.throws(
    () => verifySignature(blob.toString(), raw.toString("base64"), key),
    /not signed by the pinned update key/,
  );
});

test("a well-formed signature from a different key is rejected", () => {
  // The shape must not be mistaken for authenticity.
  assert.throws(
    () => verifySignature(blob.toString(), sig, otherKey),
    /not signed by the pinned update key/,
  );
});

test("an empty signature is rejected", () => {
  assert.throws(
    () => verifySignature(blob.toString(), "", key),
    /digests.json.sig is empty/,
  );
  assert.throws(
    () => verifySignature(blob.toString(), "   \n", key),
    /digests.json.sig is empty/,
  );
});

test("a signed but malformed payload is rejected after the signature holds", () => {
  // Signed by us, so the signature passes and the structure check is reached.
  const signedBad = JSON.stringify({ version: "1.54.0" });
  assert.throws(() => parseDigests(signedBad), /has no images map/);
  assert.throws(() => parseDigests("not json"), /not valid JSON/);
  assert.throws(
    () => parseDigests(JSON.stringify({ version: "1.0.0", images: {} })),
    /empty images map/,
  );
  assert.throws(
    () => parseDigests(JSON.stringify({ images: { a: D("a") } })),
    /has no version/,
  );
});

test("a digest that is not sha256:64-hex is rejected", () => {
  // A bad digest must never reach the pull: a short or uppercase value would be
  // passed to the engine as if it were a digest and fail at the worst moment.
  assert.throws(
    () =>
      parseDigests(
        JSON.stringify({
          version: "1.0.0",
          images: { "estiasipos-backend": "sha256:xyz" },
        }),
      ),
    /is not a sha256 digest/,
  );
  assert.throws(
    () =>
      parseDigests(
        JSON.stringify({
          version: "1.0.0",
          images: { "estiasipos-backend": D("A") },
        }),
      ),
    /is not a sha256 digest/,
  );
});

test("a release before the first signed one may install without a signature", () => {
  // The bootstrap case: 2.0.0 and 2.1.0 both exist as tags with no
  // digests.json in their release (2.1.0 was tagged by mistake on an earlier
  // commit), so demanding a signature would strand every install on them.
  assert.equal(signatureRequired("1.54.0"), false);
  assert.equal(signatureRequired("2.0.0"), false);
  assert.equal(signatureRequired("2.1.0"), false);
});

test("a release at or after the first signed one requires a signature", () => {
  assert.equal(signatureRequired("2.1.1"), true);
  assert.equal(signatureRequired("2.2.0"), true);
  assert.equal(signatureRequired("3.0.0"), true);
});

test("a non-semver target is not treated as older, so it needs a signature", () => {
  // olderThan() returns false for anything unparseable; that must fail closed
  // rather than open the pre-signing exception.
  assert.equal(signatureRequired("edge"), true);
  assert.equal(signatureRequired("latest"), true);
});

test("splitImage reads a digest pin as a digest, not as a tag", () => {
  // A container created by this updater runs as repo@sha256:…. Without this the
  // next update would read "sha256" as its tag and refuse to move.
  assert.deepEqual(
    splitImage(`ghcr.io/chrisadm-code/estiasipos-backend@${D("a")}`),
    {
      repo: "ghcr.io/chrisadm-code/estiasipos-backend",
      tag: D("a"),
    },
  );
});

test("a digest pin counts as pinned and is addressed with @", () => {
  assert.equal(isPinned(D("a")), true);
  assert.equal(isPinned("edge"), false);
  assert.equal(isPinned("latest"), false);
  assert.equal(imageRef("ghcr.io/x/y", D("a")), `ghcr.io/x/y@${D("a")}`);
  assert.equal(imageRef("ghcr.io/x/y", "2.1.0"), "ghcr.io/x/y:2.1.0");
});

test("imageName is the key used in the signed digests map", () => {
  assert.equal(
    imageName("ghcr.io/chrisadm-code/estiasipos-backend"),
    "estiasipos-backend",
  );
  assert.equal(imageName("localhost:5000/a/b-web"), "b-web");
});

test("versionOf reads the version the image baked in", () => {
  assert.equal(
    versionOf({ Config: { Env: ["JWT=keep", "APP_VERSION=2.0.0"] } }),
    "2.0.0",
  );
});

test("versionOf returns null when no usable version is present", () => {
  // "dev" and an absent entry both mean the downgrade guard cannot compare, so
  // the caller must skip it rather than guess. The guard is documented as
  // best-effort for that case.
  assert.equal(versionOf({ Config: { Env: ["APP_VERSION=dev"] } }), null);
  assert.equal(versionOf({ Config: { Env: ["APP_VERSION=edge"] } }), null);
  assert.equal(versionOf({ Config: { Env: [] } }), null);
  assert.equal(versionOf({}), null);
  assert.equal(versionOf(null), null);
  assert.equal(versionOf({ Config: { Env: ["APP_VERSION="] } }), null);
});

test("a digest-pinned container can still be downgraded-guarded via its baked version", () => {
  // Regression: comparing `from` (a digest after the first update) with newer
  // releases always returned false, which silently disabled the guard.
  const info = {
    Config: { Image: `ghcr.io/x/y@${D("a")}`, Env: ["APP_VERSION=2.0.0"] },
  };
  const from = splitImage(info.Config.Image).tag;
  assert.equal(from, D("a"));
  assert.equal(olderThan("1.9.0", from), false); // the broken comparison
  assert.equal(olderThan("1.9.0", versionOf(info)), true); // the fixed one
});

test("an edge-built image is not treated as a comparable version", () => {
  // The k3s deployment runs APP_VERSION=edge. If that parsed as a version the
  // downgrade guard would compare against 0.0.0 and allow anything.
  assert.equal(versionOf({ Config: { Env: ["APP_VERSION=edge"] } }), null);
  assert.equal(olderThan("2.0.0", versionOf({ Config: { Env: ["APP_VERSION=edge"] } }) || ""), false);
});
