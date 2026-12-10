# Contributing to Inside the Digit Machine

Thanks for wanting to help. Bug reports, ideas and pull requests are all welcome.
By taking part you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Report a bug or suggest an idea
Open an [issue](https://github.com/alfandysurya/digit-machine-explainer/issues/new/choose) and pick the bug report or feature request form.
For a security problem, don't open an issue: see [SECURITY.md](SECURITY.md).

## Set up
The trained model is committed, so you only need a static server. To retrain, follow "Run it locally" in the [README](README.md).
```sh
cd web && python -m http.server 8000   # open http://localhost:8000
```

## Before you open a pull request
Run the checks:
```sh
node tests/parity.mjs   # JavaScript and PyTorch must agree
```

- All visuals are drawn in code; please don't add copied images or code from other projects.
- If you retrain the model, commit the regenerated files in `web/model/` in the same pull request.
- Add a line under **Unreleased** in [CHANGELOG.md](CHANGELOG.md) for anything a user would notice.

## Pull requests
1. Fork the repository and create a branch from `main`.
2. Keep each pull request to one change, and explain what it does and why.
3. `main` is protected: every change goes through a pull request, and the checks must pass before it is merged.

## Versioning
The project uses [semantic versioning](https://semver.org). The maintainer picks the version number when releasing,
moves the **Unreleased** entries in CHANGELOG.md under it, and publishes a GitHub release.

## License
By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
