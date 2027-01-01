# Code signing policy

**DeClaude.exe is unsigned.** The [SignPath Foundation](https://signpath.org/) declined our initial application because the project needs more public evidence of adoption and sustained community engagement. We plan to reapply as the project gains visibility. No paid signing subscription is planned. Future releases will identify which files are signed. A checksum alone cannot establish publisher identity.

## Who is responsible

- Author, repository owner and reviewer of external changes: [GeekGarage](https://github.com/geekgarage).
- Release and signing approver: [GeekGarage](https://github.com/geekgarage). This is a single-maintainer project.
- Contributors must submit changes for review. Review covers executable code, dependencies, packaging scripts and CI. Anyone with repository write access or SignPath access must use MFA.

## Release process

The Windows workflow builds DeClaude.exe from the public C# source. It embeds hashes of the packaged application scripts, UI, Node executable and installed dependencies. The launcher checks those files before opening the GUI. These checks do not protect a replaced unsigned executable. They do not authenticate files run separately, such as a script started outside the launcher.

Only the DeClaude launcher is proposed for Authenticode signing. Third-party binaries retain their upstream signatures or remain unsigned. DeClaude does not request new signatures on Node.js or native npm modules. PowerShell execution policy still applies.

After enrollment, each signing request will require manual review of the source commit, version, build origin and artifact by the approver. A rejected or failed request must stop the release. The planned provider credit, applicable only to approved Foundation-signed builds, is “Free code signing provided by [SignPath.io](https://signpath.io/), certificate by [SignPath Foundation](https://signpath.org/).”

## Verify a download

Compare the ZIP hash with the SHA-256 value in the official GitHub release. After extraction, check the launcher using PowerShell.

```powershell
Get-FileHash .\DeClaude-Windows-x64.zip -Algorithm SHA256
Get-AuthenticodeSignature .\DeClaude\DeClaude.exe | Format-List Status,SignerCertificate,TimeStamperCertificate
```

For a release advertised as signed, expect Valid and the publisher specified in that release. If verification fails, stop and report the release version and hash through [GitHub](https://github.com/geekgarage/DeClaude/issues). Remove private information from reports.

See the [Privacy policy](PRIVACY.md) and [SignPath Foundation terms](https://signpath.org/terms.html).
