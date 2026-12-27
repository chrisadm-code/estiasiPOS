// EstiasiPOS updater — a tiny sidecar that moves the app's containers to a
// specific published version. Needed because a container can't replace itself,
// and because CasaOS pins every image to an exact version (no :latest), so
// "pull the same tag again" (Watchtower) would never find anything new.
//
//   POST /v1/update  {"version":"2.1.1"}   Authorization: Bearer <UPDATER_TOKEN>
//   GET  /v1/status                         same auth -> {state, version, error}
//
// Safety: it only ever touches the containers named in TARGET_CONTAINERS, and
// only swaps the image reference of the containers it is told to manage (same
// repository), so it can't be pointed at an arbitrary image. Images are pulled
// first — if that fails nothing has been touched. Each container is replaced
// with the same config/network/volumes/devices; on any failure the old one is
// put back. Data lives in volumes/bind mounts, which are never removed.
//
// M-23: a release is installed by the *digest* named in a signed digests.json,
// not by the tag. A retagged image or a stolen registry token therefore fails
// the signature or the digest check instead of silently replacing the app.
const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');

const SOCKET = process.env.DOCKER_SOCKET || '/var/run/docker.sock';
// Fail closed: this process holds the Docker socket, so an empty token must
// lock every endpoint rather than leave it open (authed() already denies when
// the token is empty). No default value — a published default would be a
// publicly known password.
const TOKEN = process.env.UPDATER_TOKEN || '';
const TARGETS = (process.env.TARGET_CONTAINERS || 'estiasipos-restaurant-backend,estiasipos-restaurant-web').split(',').map((s) => s.trim()).filter(Boolean);
const PORT = Number(process.env.PORT || 8080);
const VERSION_RE = /^\d+\.\d+\.\d+$/;
// 1.10.0 > 1.9.2. A tag that is not plain x.y.z (a "latest", a branch name) is never treated as older or newer.
function olderThan(a, b) {
  if (!VERSION_RE.test(a) || !VERSION_RE.test(b)) return false;
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i];
  return false;
}

// A container running a non-semver tag (:dev from a local `up --build`, :edge
// from CasaOS, :latest) has no comparable version. Moving it to a release is a
// one-way conversion nobody asked for and, for :dev, silently replaces a local
// build. Require the operator to opt in explicitly instead of guessing.
const isPinned = (tag) => VERSION_RE.test(String(tag)) || /^sha256:[0-9a-f]{64}$/.test(String(tag));

// Where the signed digest list is published. The release repository is not the
// same string as the GHCR namespace, so it is a separate value. GitHub resolves
// repository names case-insensitively; this matches update.service.ts.
const UPDATE_REPO = process.env.UPDATE_REPO || 'chrisadm-code/estiasipos';
// The first release that ships digests.json + digests.json.sig. Releases before
// it have no signed list, so they keep the old tag pull with a warning: refusing
// them outright would strand every install that is still on an older version,
// because the update to the first signed release would be the one refused.
//
// Set this to the first version you actually sign. 2.0.0 and 2.1.0 were both
// tagged without a digests.json in their release (2.1.0 was tagged by mistake on
// an earlier commit), so the first signed release is 2.1.1. If you tag a
// different version as the first signed one, set this to it — a release below
// this value falls back to an unverified tag pull.
const SIGNED_FROM = process.env.UPDATE_SIGNED_FROM || '2.1.1';
// Baked into the image so the sidecar needs no network round trip for it and no
// mutable file on disk. An operator override exists for testing and for a key
// rotation; it is a deliberate downgrade of the same trust root, documented in
// docs/update-signing.md.
const PUBKEY_PATH = process.env.UPDATE_SIGNING_PUBKEY || '/app/update-signing.pub';
const DIGESTS_MAX_BYTES = 64 * 1024;
const SIGNATURE_MAX_BYTES = 4 * 1024;

const status = { state: 'idle', version: null, error: null, step: null };

function docker(method, path, body) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
    const req = http.request({ socketPath: SOCKET, method, path, headers: payload ? { 'Content-Type': 'application/json', 'Content-Length': payload.length } : {} }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString();
        if (res.statusCode >= 400) {
          let msg = text;
          try { msg = JSON.parse(text).message || text; } catch {}
          return reject(new Error(`docker ${method} ${path.split('?')[0]} -> ${res.statusCode}: ${msg}`));
        }
        resolve(text);
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}
const json = async (m, p, b) => { const t = await docker(m, p, b); return t ? JSON.parse(t) : null; };
const enc = encodeURIComponent;

function splitImage(ref) {
  // "ghcr.io/chrisadm-code/estiasipos-backend:1.4.0" -> repo + tag (a registry
  // port colon is before the last slash, so only a colon after it is a tag).
  const at = ref.indexOf('@');
  if (at !== -1) {
    // "repo@sha256:..." is a digest pin, not a tag. It has to be recognised here:
    // the container we create after an update carries exactly this form, so the
    // next update would otherwise read "sha256" as the tag.
    return { repo: ref.slice(0, at), tag: ref.slice(at + 1) };
  }
  const slash = ref.lastIndexOf('/');
  const colon = ref.indexOf(':', slash + 1);
  return colon === -1 ? { repo: ref, tag: 'latest' } : { repo: ref.slice(0, colon), tag: ref.slice(colon + 1) };
}

const DIGEST_RE = /^sha256:[0-9a-f]{64}$/;

async function pull(repo, tag) {
  const out = await docker('POST', `/images/create?fromImage=${enc(repo)}&tag=${enc(tag)}`);
  for (const line of out.split('\n')) {
    if (!line.trim()) continue;
    let o; try { o = JSON.parse(line); } catch { continue; }
    if (o.error) throw new Error(`pull ${repo}:${tag} failed: ${o.error}`);
  }
}

// A digest is immutable; a tag is not. Pulling repo@sha256:... is what makes
// the signed list worth anything, because the registry can no longer decide
// what the tag resolves to. The engine resolves a multi-arch index digest to
// the right platform manifest for us.
async function pullByDigest(repo, digest) {
  const out = await docker('POST', `/images/create?fromImage=${enc(`${repo}@${digest}`)}`);
  for (const line of out.split('\n')) {
    if (!line.trim()) continue;
    let o; try { o = JSON.parse(line); } catch { continue; }
    if (o.error) throw new Error(`pull ${repo}@${digest} failed: ${o.error}`);
  }
}

function createBody(info, image, imageEnv = []) {
  const cfg = { ...info.Config, Image: image };
  // The old container's Env also holds everything its *image* baked in (e.g.
  // APP_VERSION). Carrying those over would pin the new container to the old
  // image's values, so keep only what was set on the container itself
  // (compose / CasaOS environment).
  if (Array.isArray(cfg.Env) && imageEnv.length > 0) {
    const baked = new Set(imageEnv);
    cfg.Env = cfg.Env.filter((e) => !baked.has(e));
  }
  // An unset hostname defaults to the old container's id — don't carry that over.
  if (cfg.Hostname && info.Id.startsWith(cfg.Hostname)) delete cfg.Hostname;
  const endpoints = {};
  for (const [name, n] of Object.entries(info.NetworkSettings.Networks || {})) {
    endpoints[name] = { Aliases: (n.Aliases || []).filter((a) => !info.Id.startsWith(a)), Links: n.Links || null };
  }
  return { ...cfg, HostConfig: info.HostConfig, NetworkingConfig: { EndpointsConfig: endpoints } };
}

async function replace(name, newImage) {
  const info = await json('GET', `/containers/${enc(name)}/json`);
  const oldName = `${name}-old`;
  const wasRunning = !!info.State?.Running;
  await docker('DELETE', `/containers/${enc(oldName)}?force=true`).catch(() => {}); // leftover from a failed run
  let stopped = false;
  let renamed = false;
  try {
    // stop/rename used to sit outside the try: a rename failure left the app
    // stopped with no rollback at all.
    await docker('POST', `/containers/${enc(name)}/stop?t=20`);
    stopped = true;
    await docker('POST', `/containers/${enc(name)}/rename?name=${enc(oldName)}`);
    renamed = true;
    const oldImage = await json('GET', `/images/${enc(info.Image)}/json`).catch(() => null);
    const created = await json(
      'POST',
      `/containers/create?name=${enc(name)}`,
      createBody(info, newImage, oldImage?.Config?.Env ?? []),
    );
    await docker('POST', `/containers/${enc(created.Id)}/start`);
  } catch (err) {
    await docker('DELETE', `/containers/${enc(name)}?force=true`).catch(() => {});
    if (renamed) {
      await docker('POST', `/containers/${enc(oldName)}/rename?name=${enc(name)}`).catch(() => {});
      if (wasRunning) await docker('POST', `/containers/${enc(name)}/start`).catch(() => {});
    } else if (stopped && wasRunning) {
      // Nothing was renamed, so the original container is still under `name`.
      await docker('POST', `/containers/${enc(name)}/start`).catch(() => {});
    }
    throw err;
  }
  await docker('DELETE', `/containers/${enc(oldName)}`).catch(() => {});
}

/** Put one already-replaced container back on its previous image. */
async function rollback(name, oldImage) {
  const info = await json('GET', `/containers/${enc(name)}/json`);
  const oldName = `${name}-old`;
  await docker('DELETE', `/containers/${enc(oldName)}?force=true`).catch(() => {});
  await docker('POST', `/containers/${enc(name)}/stop?t=20`).catch(() => {});
  await docker('POST', `/containers/${enc(name)}/rename?name=${enc(oldName)}`);
  try {
    // No baked-in env to strip here: the container's Env is compose's, and the
    // old image supplies its own APP_VERSION when it starts.
    const created = await json(
      'POST',
      `/containers/create?name=${enc(name)}`,
      createBody(info, oldImage, []),
    );
    await docker('POST', `/containers/${enc(created.Id)}/start`);
    await docker('DELETE', `/containers/${enc(oldName)}`).catch(() => {});
  } catch (err) {
    await docker('POST', `/containers/${enc(oldName)}/rename?name=${enc(name)}`).catch(() => {});
    if (info.State?.Running) await docker('POST', `/containers/${enc(name)}/start`).catch(() => {});
    throw err;
  }
}

let publicKey = null;
function loadPublicKey() {
  if (publicKey) return publicKey;
  const inline = process.env.UPDATE_SIGNING_PUBKEY_PEM;
  publicKey = inline && inline.includes('BEGIN PUBLIC KEY') ? inline : fs.readFileSync(PUBKEY_PATH, 'utf8');
  return publicKey;
}

async function fetchText(url, limit) {
  const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`GET ${url} -> ${res.status}`);
  const text = await res.text();
  if (text.length > limit) throw new Error(`GET ${url} exceeded ${limit} bytes`);
  return text;
}

// The whole point of the exercise: what is verified here is the list of digests,
// and the list is what the pull then uses. A tampered list fails the signature;
// a tampered image fails the digest. Neither can be fixed up by the registry.
// A valid signature over a list for a *different* version is a replay, so the
// version inside the signed payload must match the requested one.
function verifySignature(blobText, sigB64, key = loadPublicKey()) {
  const raw = Buffer.from(String(sigB64).trim(), 'base64');
  if (raw.length === 0) throw new Error('digests.json.sig is empty');
  if (!crypto.verify('sha256', Buffer.from(blobText), key, raw)) {
    throw new Error('digests.json is not signed by the pinned update key');
  }
}

// Structure is checked only after the signature held: a shape error in unsigned
// input tells an attacker how to shape a payload, and nobody else anything.
function parseDigests(blobText) {
  let parsed;
  try { parsed = JSON.parse(blobText); } catch { throw new Error('digests.json is not valid JSON'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('digests.json is not an object');
  if (!parsed.version) throw new Error('digests.json has no version');
  if (!parsed.images || typeof parsed.images !== 'object' || Array.isArray(parsed.images)) {
    throw new Error('digests.json has no images map');
  }
  const names = Object.keys(parsed.images);
  if (names.length === 0) throw new Error('digests.json has an empty images map');
  for (const [name, digest] of Object.entries(parsed.images)) {
    if (!DIGEST_RE.test(String(digest))) throw new Error(`digests.json: ${name} is not a sha256 digest`);
  }
  return parsed;
}

function verifyDigests(blobText, sigB64, key = loadPublicKey()) {
  verifySignature(blobText, sigB64, key);
  return parseDigests(blobText);
}

async function fetchSignedDigests(version) {
  const base = `https://github.com/${UPDATE_REPO}/releases/download/v${version}`;
  const [blob, sig] = await Promise.all([
    fetchText(`${base}/digests.json`, DIGESTS_MAX_BYTES),
    fetchText(`${base}/digests.json.sig`, SIGNATURE_MAX_BYTES),
  ]);
  const parsed = verifyDigests(blob, sig);
  if (String(parsed.version) !== String(version)) {
    throw new Error(`digests.json is for ${parsed.version}, not ${version}`);
  }
  return parsed;
}

// "ghcr.io/chrisadm-code/estiasipos-backend" -> "estiasipos-backend"
const imageName = (repo) => String(repo).split('/').pop();

// A tag is addressed with ':' and a digest with '@'. Getting this wrong after an
// update would make rollback and cleanup reference an image that never existed.
const imageRef = (repo, ref) => (DIGEST_RE.test(String(ref)) ? `${repo}@${ref}` : `${repo}:${ref}`);

// After a digest-pinned update the container's Image is repo@sha256:… and carries
// no version. APP_VERSION is baked into the image as ENV, so the running version
// is still readable — without it the downgrade guard below silently sees "not a
// version" and lets any older release through.
function versionOf(info) {
  const env = Array.isArray(info?.Config?.Env) ? info.Config.Env : [];
  const entry = env.find((e) => e.startsWith('APP_VERSION='));
  const value = entry ? entry.slice('APP_VERSION='.length).trim() : '';
  return VERSION_RE.test(value) ? value : null;
}

// A release without a signed list may only be installed when it predates the
// first signed one.
const signatureRequired = (version) => !olderThan(version, SIGNED_FROM);

async function run(version) {
  Object.assign(status, { state: 'pulling', version, error: null, step: 'pulling images' });
  try {
    const plan = [];
    for (const name of TARGETS) {
      const info = await json('GET', `/containers/${enc(name)}/json`);
      const { repo, tag } = splitImage(info.Config.Image);
      plan.push({ name, repo, from: tag, to: version, fromVersion: versionOf(info) });
    }
    // Resolve what to install BEFORE touching anything. A release without a
    // signed list may only be installed if it predates the first signed one.
    let digests = null;
    if (signatureRequired(version)) {
      status.step = 'verifying signatures';
      digests = await fetchSignedDigests(version);
      for (const p of plan) {
        const d = digests.images[imageName(p.repo)];
        if (!d) throw new Error(`digests.json has no digest for ${imageName(p.repo)}; refusing to install an unlisted image`);
        p.digest = d;
      }
    } else {
      status.step = 'pulling images';
      console.warn(`release ${version} predates signed digest lists (${SIGNED_FROM}); falling back to a tag pull`);
    }
    // The token is the only thing standing between the network and a root process with the Docker socket, so an
    // update may not install an OLDER release (one with known holes) unless the operator opts in.
    if (process.env.UPDATER_ALLOW_DOWNGRADE !== 'true') {
      // Compare versions, not references: `from` may be a digest, which is
      // never "older", so the guard would be dead exactly where it matters.
      const down = plan.find((p) => p.fromVersion && olderThan(p.to, p.fromVersion));
      if (down) throw new Error(`Refusing to move ${down.name} from ${down.fromVersion} back to ${down.to}. Set UPDATER_ALLOW_DOWNGRADE=true to allow a rollback.`);
    }
    // An unpinned current tag (:dev from a local build, :edge from CasaOS,
    // :latest) cannot be compared, so the downgrade guard above silently
    // returns false for it and the first update would rewrite a local build to
    // a public release. Refuse unless the operator explicitly allows it.
    if (process.env.UPDATER_ALLOW_UNPINNED !== 'true') {
      const unpinned = plan.find((p) => !isPinned(p.from));
      if (unpinned) throw new Error(`Refusing to convert ${unpinned.name} from unpinned tag '${unpinned.from}' to ${unpinned.to}; set UPDATER_ALLOW_UNPINNED=true to allow it.`);
    }
    // Pull every image BEFORE touching a container. A missing web image must
    // not leave backend on the new version while web stays on the old one.
    for (const p of plan) {
      if (p.digest) await pullByDigest(p.repo, p.digest);
      else await pull(p.repo, p.to);
    }
    // Nothing to replace when every container is already on the target — report
    // that honestly instead of a green "done" after a no-op. A container pinned
    // by digest matches when its digest is the signed one.
    const onTarget = (p) => p.from === p.to || (p.digest && p.from === p.digest);
    if (plan.every(onTarget)) {
      Object.assign(status, { state: 'done', step: null });
      return;
    }
    status.state = 'restarting';
    const done = [];
    try {
      for (const p of plan) {
        if (onTarget(p)) continue;
        status.step = `restarting ${p.name}`;
        await replace(p.name, imageRef(p.repo, p.digest || p.to));
        done.push(p);
      }
    } catch (err) {
      // Roll back everything already swapped, not just the failing container.
      for (const p of done.reverse()) {
        try {
          status.step = `rolling back ${p.name}`;
          await rollback(p.name, imageRef(p.repo, p.from));
        } catch (rbErr) {
          console.error(`rollback of ${p.name} failed:`, rbErr.message);
        }
      }
      throw err;
    }
    Object.assign(status, { state: 'done', step: null });
    // Best-effort cleanup of the superseded images so disks don't fill up.
    for (const p of done) await docker('DELETE', `/images/${enc(imageRef(p.repo, p.from))}`).catch(() => {});
  } catch (err) {
    console.error('update failed:', err.message);
    Object.assign(status, { state: 'error', error: err.message, step: null });
  }
}

function authed(req) {
  const given = Buffer.from((req.headers.authorization || '').replace(/^Bearer /, ''));
  const want = Buffer.from(TOKEN);
  return want.length > 0 && given.length === want.length && crypto.timingSafeEqual(given, want);
}

const server = http.createServer((req, res) => {
  const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
  if (!authed(req)) return send(401, { error: 'unauthorized' });
  if (req.method === 'GET' && req.url === '/v1/status') return send(200, status);
  if (req.method === 'POST' && req.url === '/v1/update') {
    let raw = '';
    req.on('data', (c) => { raw += c; if (raw.length > 4096) req.destroy(); });
    req.on('end', () => {
      let version; try { version = JSON.parse(raw).version; } catch {}
      if (!VERSION_RE.test(String(version))) return send(400, { error: 'version must look like 1.2.3' });
      if (status.state === 'pulling' || status.state === 'restarting') return send(409, { error: 'update already running' });
      // Claim the state synchronously: run() is fire-and-forget and only sets
      // 'pulling' inside its async body, so two POSTs in the same tick would
      // both pass the check above and start competing replace loops.
      status.state = 'pulling';
      status.version = version;
      status.error = null;
      status.step = 'preparing';
      run(version); // runs on after this response; the app restarts underneath it
      send(202, { status: 'started', version });
    });
    return;
  }
  send(404, { error: 'not found' });
});

if (require.main === module) server.listen(PORT, () => console.log(`updater listening on :${PORT}, managing ${TARGETS.join(', ')}`));
module.exports = { splitImage, createBody, olderThan, isPinned, imageRef, imageName, versionOf, verifySignature, parseDigests, verifyDigests, signatureRequired, DIGEST_RE };
