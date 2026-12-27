// Update check — which installed versions may be ordered against a release tag.
//
// Regression under test (found 2026-12-27 on k3s): APP_VERSION=edge was parsed
// with parseInt("edge") -> NaN -> 0.0.0, so every release tag looked newer.
// The UI then offered "Update available" to v2.0.0 on a build that was ahead
// of it, i.e. a downgrade. Only "dev" was special-cased before.
//
// Network is stubbed via global.fetch; no GitHub or GHCR call is made.

import { UpdateService } from './update.service';

const TAG_URL =
  'https://api.github.com/repos/chrisadm-code/estiasipos/tags?per_page=1';

interface StubOptions {
  /** Latest tag the GitHub stub answers with (null = no tag at all). */
  tag?: string | null;
  /** Status of the GHCR manifest HEAD (404 = images not published yet). */
  manifestStatus?: number;
}

function stubFetch({ tag = 'v2.0.0', manifestStatus = 200 }: StubOptions = {}) {
  global.fetch = jest.fn((input: unknown) => {
    const url = String(input);
    if (url === TAG_URL) {
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve(tag === null ? [] : [{ name: tag }]),
      });
    }
    if (url.startsWith('https://ghcr.io/token')) {
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ token: 'stub-token' }),
      });
    }
    if (url.startsWith('https://ghcr.io/v2/')) {
      return Promise.resolve({
        ok: manifestStatus === 200,
        status: manifestStatus,
      });
    }
    return Promise.reject(new Error(`unexpected fetch: ${url}`));
  }) as unknown as typeof fetch;
}

const originalFetch = global.fetch;
const originalAppVersion = process.env.APP_VERSION;
const originalUpdaterUrl = process.env.UPDATER_URL;

beforeEach(() => {
  delete process.env.APP_VERSION;
  delete process.env.UPDATER_URL;
});

afterEach(() => {
  global.fetch = originalFetch;
  if (originalAppVersion === undefined) delete process.env.APP_VERSION;
  else process.env.APP_VERSION = originalAppVersion;
  if (originalUpdaterUrl === undefined) delete process.env.UPDATER_URL;
  else process.env.UPDATER_URL = originalUpdaterUrl;
});

describe('checkForUpdate — an "edge" build is not comparable with a release', () => {
  it('reports notComparable and never offers the release', async () => {
    process.env.APP_VERSION = 'edge';
    process.env.UPDATER_URL = 'http://updater:8080';
    stubFetch({ tag: 'v2.0.0' });

    const info = await new UpdateService().checkForUpdate();

    expect(info.currentVersion).toBe('edge');
    expect(info.latestVersion).toBe('v2.0.0');
    expect(info.updateAvailable).toBe(false);
    expect(info.building).toBe(false);
    expect(info.notComparable).toBe(true);
  });

  it('stays notComparable with a branch name or a short SHA', async () => {
    stubFetch({ tag: 'v9.9.9' });

    for (const version of ['feature/bill-split', 'd6bbedf', '2.0.0-rc1']) {
      process.env.APP_VERSION = version;
      process.env.UPDATER_URL = 'http://updater:8080';
      const info = await new UpdateService().checkForUpdate();
      expect(info.notComparable).toBe(true);
      expect(info.updateAvailable).toBe(false);
    }
  });
});

describe('checkForUpdate — real release versions keep working', () => {
  it('offers a newer release', async () => {
    process.env.APP_VERSION = '1.0.0';
    process.env.UPDATER_URL = 'http://updater:8080';
    stubFetch({ tag: 'v2.0.0' });

    const info = await new UpdateService().checkForUpdate();

    expect(info.updateAvailable).toBe(true);
    expect(info.notComparable).toBe(false);
  });

  it('reports up to date on the same version', async () => {
    process.env.APP_VERSION = '2.0.0';
    stubFetch({ tag: 'v2.0.0' });

    const info = await new UpdateService().checkForUpdate();

    expect(info.updateAvailable).toBe(false);
    expect(info.notComparable).toBe(false);
  });

  it('does not offer an older tag as an update', async () => {
    process.env.APP_VERSION = '2.1.0';
    stubFetch({ tag: 'v2.0.0' });

    const info = await new UpdateService().checkForUpdate();

    expect(info.updateAvailable).toBe(false);
    expect(info.notComparable).toBe(false);
  });

  it('marks a release whose images are not published yet as building', async () => {
    process.env.APP_VERSION = '1.0.0';
    process.env.UPDATER_URL = 'http://updater:8080';
    stubFetch({ tag: 'v2.0.0', manifestStatus: 404 });

    const info = await new UpdateService().checkForUpdate();

    expect(info.building).toBe(true);
    expect(info.updateAvailable).toBe(false);
  });
});

describe('checkForUpdate — "dev" keeps its original meaning', () => {
  it('offers the release only when an updater is configured', async () => {
    process.env.APP_VERSION = 'dev';
    stubFetch({ tag: 'v2.0.0' });

    const withoutUpdater = await new UpdateService().checkForUpdate();
    expect(withoutUpdater.updateAvailable).toBe(false);
    expect(withoutUpdater.notComparable).toBe(false);

    process.env.UPDATER_URL = 'http://updater:8080';
    const withUpdater = await new UpdateService().checkForUpdate();
    expect(withUpdater.updateAvailable).toBe(true);
    expect(withUpdater.notComparable).toBe(false);
  });
});

describe('checkForUpdate — no tag reachable', () => {
  it('reports no version and no update', async () => {
    process.env.APP_VERSION = 'edge';
    stubFetch({ tag: null });

    const info = await new UpdateService().checkForUpdate();

    expect(info.latestVersion).toBeNull();
    expect(info.updateAvailable).toBe(false);
    expect(info.notComparable).toBe(true);
  });

  it('survives a GitHub failure without inventing a version', async () => {
    process.env.APP_VERSION = '1.0.0';
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: false,
        status: 500,
        json: () => Promise.resolve({}),
      }),
    ) as unknown as typeof fetch;

    const info = await new UpdateService().checkForUpdate();

    expect(info.latestVersion).toBeNull();
    expect(info.updateAvailable).toBe(false);
    expect(info.currentVersion).toBe('1.0.0');
  });
});
