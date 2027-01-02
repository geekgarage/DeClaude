# Privacy policy

DeClaude scans and cleans files on the local Windows account. The application does not send scan results, filenames, account identifiers, credentials or conversation contents to GeekGarage, SignPath or an analytics service. It has no built-in telemetry, crash reporting or update checks.

## Local access

DeClaude reads installation locations, process information, application registrations, file metadata and selected Claude files to identify cleanup actions. It checks selected application storage for tracking markers. The interface displays local paths and warnings. Reports can reveal usernames or private folder names. Redact them before sharing screenshots or issue reports.

In Full cleanup mode DeClaude reads limited local session metadata and project configuration files to find references to global skills, plugins and workspaces. This may include the first 32 KiB of a local Claude transcript to locate its working directory. Full cleanup can permanently delete history and customizations. Windows Restart Manager identifies processes holding selected files. Their names, IDs and executable paths are used locally for review and rescanning.

Selecting Remove Local Storage creates a verified copy under LocalAppData in a DeClaude-preserved directory before removing the original. The backup can include tracking records, sign-in state and other sensitive data. It remains until you remove it.

To avoid modifying the original LevelDB during a scan, DeClaude copies the database to a temporary directory, checks active keys and removes the copy when done. An interruption may leave a folder named declaude-preview- followed by a random suffix in the Windows temporary directory. Treat it as sensitive.

The portable launcher reads the packaged files to verify their integrity. DeClaude may delete selected credentials and settings. Before removing a Windows package with remaining local data, it saves a verified copy under the user's LocalAppData folder in a DeClaude-preserved directory. This copy may contain sensitive files. It stays there until you remove it. Secure the copy and check that important work is safe before deleting it.

## Privacy report and optional checks

The indicator scan reads bounded portions of recognized Desktop stores, including IndexedDB and session data that can contain sensitive content, and may decompress small gzip files in memory. It does not copy these stores into the report. The optional Cursor check reads local Claude Code extension manifests to compare versions. A scan after cleanup repeats the selected checks without performing more removals.

The optional anonymous text report contains fixed categories, versions from the advisory, counts and statuses. It omits paths, account details, raw warnings, keys, values and matched text. The presence of particular software or markers may still be sensitive. Choose a private destination and review the report before sharing. Console output, screenshots and normal cleanup logs are separate.

## Machine and browser options

Full cleanup can inspect local service and firewall configuration and specific Windows registrations. Machine-wide removal checks for installed Claude packages across accounts. Standard scans do not require administrator access.

The optional browser bridge scan checks Claude native messaging registrations and local bridge files. The separate browser helper uses the browser's browsingData permission to request origin-scoped storage removal. Checking cookie names is a separate, optional action. It requests cookies and host access for https://claude.ai and, if selected, https://anthropic.com and https://www.anthropic.com. The browser API returns matching cookie objects, including values. The helper uses only the result count, never displays, saves or transmits values, and requests permission removal after each check. It does not request browsing history. If interrupted, check permissions or remove the helper. Cookies include subdomains. Only enable the extra Anthropic option if you accept losing those sign-ins. Optional management permission allows extension management. The helper checks a single Claude extension ID and requests browser confirmation before uninstalling it. Remove the helper when you finish.

Full cleanup checks the current user's claude-cli URL registration and whether its standard Claude Code executable still exists. It checks generated Claude temp directory names and metadata for empty folders. In `%LOCALAPPDATA%\Temp\claude\s` it inspects names and metadata, reads and hashes only candidate SDK state files up to 64 KiB, and keeps those hashes in memory for rechecking. A warning can include the path that prevented cleanup. Git markers, project data, unknown files, links and explicit exclusions block removal of the scratchpad.

The separate Cowork repair checks all-user and provisioned package inventory and the Windows service configuration. Before deleting registrations, it saves local registry exports under LocalAppData in a DeClaude-preserved-Cowork folder. These exports may contain machine-specific paths and identifiers. Keep them private.

## Other services

Downloading the release uses [GitHub](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement). Source installation and builds may contact npm and Node.js. Windows may independently contact Microsoft or certificate providers for app reputation, security or certificate checks. DeClaude does not send scan data to these services. Signing services are used at build time only, if enabled.

## Removing DeClaude

Close the app and delete its extracted directory and downloaded archive. No DeClaude service, startup task or system-wide runtime installation is needed for the portable build. Preserved backups are separate. Removing DeClaude does not undo a cleanup.

Questions can be raised through [GitHub issues](https://github.com/geekgarage/DeClaude/issues). Do not publish private data.
