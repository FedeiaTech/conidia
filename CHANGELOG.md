# Changelog

Every published version of Conidia is listed here, newest first. Each GitHub release copies its
section from this file. Versions follow [Semantic Versioning](https://semver.org/): a version that
adds features raises the middle number (0.**2**.0), and a version that only fixes problems raises
the last one (0.2.**1**). See [RELEASING.md](RELEASING.md) for how a version is prepared.

Installing a newer version keeps your settings, projects, colonies and history.

## [0.1.0] - Not released yet

The first version of Conidia.

### Added

- **New version notice.** Conidia checks the public list of releases 30 seconds after it starts
  and then every 12 hours. When a newer version exists, a notice names it and links to the releases
  page, where each version lists what it adds and fixes. You see the notice once per version.
- **Help > Check for Updates…** checks right away and always answers: a newer version, "you are on
  the latest version", or "could not check" with a link to the releases page.
- **Help > Release Notes** opens the releases page.
- Crash reports go to support by email: the crash dialog copies the report and opens a draft to
  iatechsoftware@gmail.com, so you see exactly what is sent.
- Spanish translation of the whole interface.

### Changed

- The welcome flow shows the same steps and layout to everyone.

### Removed

- Usage statistics, cloud accounts, cloud sharing and automatic diagnostic uploads inherited from
  the project Conidia builds on. Conidia sends nothing about you or your work.
- Inherited experiments that showed different welcome screens and tips to different people.

### Privacy

- The version check is an anonymous read of the public GitHub releases list. It sends no account,
  cookies or install identifier, and it never downloads or installs anything by itself.
