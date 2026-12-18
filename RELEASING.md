# Releasing a version

Conidia announces new versions through the GitHub releases of
[FedeiaTech/conidia](https://github.com/FedeiaTech/conidia/releases). The app only tells people a
version exists; they install it from the notice with one click, or download it from that page.

## Choose the version number

Versions follow [Semantic Versioning](https://semver.org/). Commits use Conventional Commits, so
the commit types since the last release decide the number:

| Since the last release                                          | Raise                             | Example       |
| --------------------------------------------------------------- | --------------------------------- | ------------- |
| Any `feat:` commit                                              | the middle number, reset the last | 0.1.3 → 0.2.0 |
| Only `fix:` commits (and `refactor:`, `docs:`, `chore:`)        | the last number                   | 0.2.0 → 0.2.1 |
| A change that breaks saved data or existing behavior on purpose | the first number (after 1.0.0)    | 1.4.2 → 2.0.0 |

To list the commits since the last release:

```bash
git log --oneline v0.1.0..HEAD
```

## Prepare the release

1. Move the entries under a new heading in [CHANGELOG.md](CHANGELOG.md), for example
   `## [0.2.0] - 2027-01-15`. Write each entry for the person using the app, not for developers:
   - **Added**: each new feature, what it does and where to find it.
   - **Fixed**: each problem fixed, described as the symptom people saw.
   - **Changed** and **Removed**: anything that now works differently.
2. Set the same version in `package.json`.
3. Build the installer and check it on a clean profile and on an existing one:

   ```bash
   pnpm run build:desktop
   pnpm exec electron-builder --config config/electron-builder.config.cjs --win --publish never
   ```

   It writes `dist/conidia-windows-setup.exe`.

4. Commit with `chore: release vX.Y.Z` and tag it `vX.Y.Z`.

## Publish on GitHub

1. Create a release from the `vX.Y.Z` tag, titled `Conidia X.Y.Z`.
2. Paste that version's CHANGELOG section as the release notes.
3. Attach the Windows installer **and** `dist/latest.yml`. The app reads `latest.yml` to find the
   installer and check its SHA-512 before installing it, so a release without it cannot be
   installed from the notice.
4. Publish it as a normal release. The app ignores drafts and pre-releases, so testing builds can be
   shared that way without announcing them.

## Settings survive updates

Settings, projects, colonies and history live in the user data folder (`%APPDATA%\conidia` on
Windows), not in the install folder. The installer replaces the program files and never touches that
folder, because `deleteAppDataOnUninstall` stays off. To keep it that way:

- Do not change `name` (`conidia`) in `package.json`: the user data folder is named after it.
- Do not change `appId` (`com.iatech.conidia`) in `config/electron-builder.config.cjs`: Windows
  matches the installed app to its update by this id.
- Do not turn on `deleteAppDataOnUninstall`.
- When a change alters the format of saved settings, add a migration that reads the old format, and
  check the new build against a profile created by the previous version.
