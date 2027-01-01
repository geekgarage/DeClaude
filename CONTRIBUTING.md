# Contributing to DeClaude

Run the tests on Windows with Node.js 22.13 or newer. Install dependencies with `npm.cmd ci --ignore-scripts --no-audit --no-fund` and run `npm.cmd test`.

Use disposable test folders for removal tests. Keep live package removal mocked. When adding a cleanup target, include a positive test and a preservation test for nearby user files. Keep the default preview read-only.

Report the Windows version, Node.js version, installation method, expected behavior and actual behavior. Redact usernames and local paths. Never attach credentials, raw databases, transcripts or unfiltered logs.

## Privacy checks

Keep indicator rules in `privacy.cjs` independent of deletion eligibility. Document each family and the strength of its evidence in the README incident table. Test positive and negative matches, bounded reads, protected data and redaction with disposable fixtures. Never include captured personal cache data in tests. Run `npm.cmd test` on Node 22 and 24, then `.\Desktop.ps1 -SmokeTest` on Windows. Check the report before and after a simulated cleanup and test the optional browser permissions in a disposable browser profile. Confirm that declining access leaves the normal cleanup workflow available.

## Windows releases

Push a version tag such as `v1.2.0` on a reviewed commit to publish a release. Pull requests, pushes to main and manual runs only build and test. Use the workflow's verified archive for any manual release. GitHub's automatic source archives do not include the portable runtime.

For a local Windows build with Python 3.11+ and npm, run `python scripts/release.py`. To check the finished archive independently, run `python scripts/release.py --verify dist/DeClaude-Windows-x64.zip`. The app license belongs at the ZIP root inside DeClaude, the Node.js license under runtime, and dependency notices alongside their packages. Keep LevelDB and Snappy notices under classic-level.

Review dependency changes before updating scripts/licenses.json. Check the package sources and bundled native code for new terms, attribution and notice requirements. Retain all required notices. Hash their bytes with SHA-256 after converting CRLF to LF. The dependency fingerprint covers the lockfile packages object without its root entry, serialized by Python json.dumps with sort_keys=True. For Node.js updates verify the Windows x64 archive against the official Node.js release checksums and review its LICENSE before changing the version and hashes. Never refresh hashes solely to pass CI.

## SignPath onboarding

We plan to reapply to the SignPath Foundation after DeClaude gains wider adoption. Keep signing disabled until approval and configuration are complete. See the [code signing policy](CODE_SIGNING.md) and [privacy policy](PRIVACY.md).

The release job compiles the x64 launcher from launcher/DeClaude.cs with the Windows .NET Framework 4.x C# compiler. No signing certificate is required for local builds. The unsigned launcher is a separate GitHub Actions artifact. The runtime, dependencies and PowerShell scripts are never submitted for signing.

After acceptance, follow the [SignPath GitHub connector guide](https://docs.signpath.io/trusted-build-systems/github) and [Foundation conditions](https://signpath.org/terms.html).

1. Connect the repository as a trusted build source. Restrict signing to this repository, the release workflow and reviewed version tags. Protect release tags and review the workflow before each release. Require manual approval in SignPath for every signing request.
2. Configure one ZIP containing exactly one PE file named DeClaude.exe at its root. Require product name DeClaude, matching numeric product and file versions (for example 1.2.0.0 for tag v1.2.0), Authenticode signing and a trusted timestamp. Reject unexpected files.
3. Create a GitHub environment named `signpath` restricted to release tags. Store a submitter-only token in its secret `SIGNPATH_API_TOKEN`. Set environment variables `SIGNPATH_ORGANIZATION_ID`, `SIGNPATH_PROJECT_SLUG`, `SIGNPATH_POLICY_SLUG`, `SIGNPATH_ARTIFACT_SLUG` and `SIGNPATH_PUBLISHER`. The publisher value must be the exact full certificate subject supplied by SignPath. Never store approval credentials in GitHub.
4. Update the README and policies to reflect actual approval. Set the repository Actions variable `DECLAUDE_SIGNING` to `signpath` only when ready. An unset variable or `unsigned` selects explicitly unsigned releases. Review that variable before tagging. For a permanent signed-only policy remove the unsigned path after enrollment.
5. On a version tag, approve the matching request in SignPath after checking the build. The workflow verifies signature, signer and timestamp, replaces the launcher, and rechecks the ZIP and preview. In signing mode, errors or timeouts prevent publication. Verify the downloaded release again before announcing it.
