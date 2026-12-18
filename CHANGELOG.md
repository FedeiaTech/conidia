# Changelog

Every published version of Conidia is listed here, newest first. Each GitHub release copies its
section from this file. Versions follow [Semantic Versioning](https://semver.org/): a version that
adds features raises the middle number (0.**2**.0), and a version that only fixes problems raises
the last one (0.2.**1**). See [RELEASING.md](RELEASING.md) for how a version is prepared.

Installing a newer version keeps your settings, projects, colonies and history.

## [0.4.0] - 2026-12-18

### Added

- **Save files from remote colonies to Artifacts.** In colonies that run on another computer (over
  SSH or a paired Conidia server), right-click a file in the file explorer and choose **Save to
  Artifacts**. Conidia reads the file from that computer and keeps a copy on yours, like any other
  artifact.

### Changed

- Removed an unused internal file. Nothing changes for you.

## [0.3.0] - 2026-12-18

### Added

- **Install updates from the notice.** When a new version is out, the notice now has an **Install
  and restart** button. Conidia downloads the installer from the GitHub release, checks that it is
  exactly the published file, closes, installs it and opens again by itself. Your settings,
  projects and running terminals are kept. **View releases** still opens the releases page if you
  prefer to read the notes first.
- If the download fails or the file does not match the published one, nothing is installed and the
  notice says why.

## [0.2.0] - 2026-12-17

### Added

- **Export and import your settings.** Use **File > Export Settings…** to save your preferences
  (theme, language, terminal, agents and the rest) to a `.json` file, and **File > Import
  Settings…** to load that file on another computer or after reinstalling. Importing only changes
  the settings the file contains; everything else stays as it is.
- For safety, the file never includes keys, tokens, cookies, signed-in accounts, plugin permissions
  or folders that only exist on this computer, and importing a file can never change them.

## [0.1.0] - 2026-12-12

The first version of Conidia.

### Installing

- Download `conidia-windows-setup.exe` from the release and run it. Conidia installs for your
  user only and adds a desktop shortcut.
- The installer is not code-signed yet, so Windows may show "Windows protected your PC". Choose
  **More info**, then **Run anyway**.
- To update later, run the installer of the newer version. Your settings are kept.

### Added

- **Artifacts library.** Keep the files your colonies produce. Right-click a file in the file
  explorer, or the tab of an open file, and choose **Save to Artifacts**. Conidia stores a copy on
  your computer (in `%APPDATA%\conidia\artifacts`), so it stays even after you delete the colony or
  its worktree, and it survives updates. Nothing is uploaded anywhere.
- **Artifacts page.** Lists everything you saved, newest first, with the colony and agent it came
  from. You can:
  - search by name, colony, agent or tag, and filter by colony or file type;
  - preview Markdown, text and images on the page;
  - open HTML, PDF and other documents in their default app, or show the file in its folder;
  - rename an artifact and add tags;
  - export one file, or tick several and export them together as a `.zip`;
  - delete an artifact (you are asked to confirm).
- Files from remote (SSH) colonies cannot be saved yet; the option only appears for local files.
- For safety, Conidia never launches scripts or programs from the library: files it cannot preview
  can only be shown in their folder.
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
