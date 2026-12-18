<h1 align="center">
  <img src="resources/build/icon.png" alt="Conidia" width="64" valign="middle" /> Conidia
</h1>

<p align="center"><b>Grow ideas in parallel.</b><br/>by iaTech</p>

Conidia is a desktop workspace for running AI coding agents side by side. You add a **project** (a repository or folder), then grow **colonies** from it: parallel copies, each with its own branch, terminals, chat and changes. Colonies that need you float to the top, so you review instead of hunting.

<p align="center"><img src="screenshots/home-dark.png" alt="Conidia home screen, dark" width="49%" /> <img src="screenshots/home-light.png" alt="Conidia home screen, light" width="49%" /></p>

## What it does

- **Colonies:** one isolated copy of a project per task, on its own Git branch.
- **Triage list:** colonies grouped by urgency: needs you, working, ready to review, idle.
- **Agents:** native chat and terminal agents inside each colony.
- **Review:** changed files and an in-place diff next to the chat.
- **Cycles:** scheduled prompts that run on a repository.
- **Browser, terminal and notes** tabs beside the agent.

## Install

Download `conidia-windows-setup.exe` from the latest [release](https://github.com/FedeiaTech/conidia/releases/latest) and run it. The installer is not code-signed yet, so Windows may show "Windows protected your PC": choose **More info**, then **Run anyway**.

## Run from source

```bash
pnpm install
pnpm dev
```

Type checks: `pnpm run tc:web`, `pnpm run tc:node`, `pnpm run tc:cli`. Lint: `pnpm exec oxlint`.

## Status

Windows is the tested platform. Add-ons can be installed from any plugin catalog you add by its Git address.

New versions are published on the [releases page](https://github.com/FedeiaTech/conidia/releases), each with what it adds and fixes. Conidia lets you know when one is out, and installing it keeps your settings. Changes are listed in [CHANGELOG.md](CHANGELOG.md).

## License

MIT. See [LICENSE](LICENSE), which keeps the notices of the code this project builds on.

## Contact

iatechsoftware@gmail.com
