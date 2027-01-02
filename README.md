# DeClaude

[![Windows tests](https://github.com/geekgarage/DeClaude/actions/workflows/windows.yml/badge.svg)](https://github.com/geekgarage/DeClaude/actions/workflows/windows.yml)

[Download Windows app](https://github.com/geekgarage/DeClaude/releases/latest/download/DeClaude-Windows-x64.zip) · [Source ZIP](https://github.com/geekgarage/DeClaude/archive/refs/heads/main.zip) · [Contributing](CONTRIBUTING.md) · [Sponsor my projects](#sponsor-my-projects)

DeClaude is a Windows utility for removing Claude Desktop and Claude Code from the current user's environment. **Running it without flags only previews the cleanup.** It does not need an Anthropic account or upload scan results.

**The Windows launcher is unsigned.** We plan to reapply to the [SignPath Foundation](https://signpath.org/) once DeClaude has broader community adoption and more independent public references. See our [code signing policy](CODE_SIGNING.md).

## Tracking removal

**DeClaude removes recognized local traces of Umber Finch, Sift, and Glistening Summit** when you select the relevant cleanup actions and confirm removal.

- **Umber Finch** - recognized component files and matching local storage keys.
- **Sift** - cached scripts such as `s-122.js`, Claude Desktop cookies including `__ssid`, and matching local storage keys.
- **Glistening Summit** - recognized files and local storage keys such as `cai_glistening_summit.next`.

Preview does not apply removal actions. A match does not prove that spyware ran or sent data. Cleanup covers supported local Claude locations and cannot guarantee removal of every copy. The Desktop scan leaves browser profiles and cloud data untouched.

## Privacy report (v1.5.0)

Choose **Scan this PC**, then **Privacy report**. The report groups local evidence by storage area across recognized profiles. Review the separate removal list to see exact paths. Report matches never add cleanup actions. **Save anonymous text report** creates a new file containing categories, statuses and counts only. The ordinary cleanup log and console can contain personal paths.

- **Found** means a matching string, key or recognized filename exists. A device registry, device ID file, Desktop ID file or token file is reported by filename only. A token file alone says nothing about tracking.
- **No match observed** applies only to the inspected material. **Incomplete** includes unreadable, changed, protected or over-limit data. Unlisted locations were not inspected. A clean report cannot establish that no information was shared.
- After confirmed cleanup, the app automatically runs another read-only scan, except for Cowork repair (restart first). It compares observed labels, counts completed actions and rechecks removed paths. A missing marker can also mean a profile is no longer recognizable. Windows operations and individual Local Storage key changes are counted separately from verified absent paths. Remaining actions may include items you intentionally kept.
- Detection checks readable bytes in Desktop caches, network and cookie files, Service Worker CacheStorage and ScriptCache, IndexedDB, Session Storage, WebStorage, Shared Dictionary and selected installation components. The scan does not open IndexedDB for writing or reconstruct records. Inactive records and unrelated content can match. Full database removal skips the individual Local Storage key check.
- The additional raw scan is bounded to 256 MiB, 12,000 entries and 12 nested levels. It checks plain and zero-separated text and attempts up to eight standalone gzip streams of at most 512 KiB each with a 2 MiB output limit per stream. Embedded, encrypted or differently compressed data may be missed. These limits do not control the separate removal plan.
- **Check Cursor extension versions** is optional. It checks local Claude Code manifests in `%USERPROFILE%\.cursor\extensions` against the versions below. It cannot verify origin, past installations or compromise. No extension is run or removed. If a version matches, review Cursor's response guidance before cleanup.

### Privacy incidents and indicator sources

| Incident / scope | Evidence and limits |
| --- | --- |
| Sift, web and Desktop, June 2024 to December 2026 | [Anthropic disclosure](https://support.claude.com/en/articles/19350237-chat-titles-and-location-data-erroneously-shared-with-our-fraud-prevention-provider) covers titles, some URLs and limited mobile location data. Claude Code in Desktop and on the web had shorter exposure periods. Terminal Claude Code was excluded from the described title sharing. Local markers include `__ssid`, `_sift_session_id`, Sift domains and candidate numeric scripts such as `s-122.js`. Other numeric script names appear as **Possible Sift script**, a weak hint only. |
| Umber Finch, Claude Desktop | [Anthropic's test notice](https://support.claude.com/en/articles/19289096-removing-a-fraud-prevention-test-from-claude) describes a disabled device check. Finding the component does not establish that the check ran. |
| Glistening Summit, web and Desktop | [Community observations](https://www.reddit.com/r/ClaudeAI/comments/1ywd1n6/so_umber_finch_is_gone_but_what_is_glistening/) describe strings such as `cai_glistening_summit.next`. Treat as an indicator only. |
| Cursor marketplace, Claude Code 2.1.312 and 2.1.313 | [Cursor's security notice](https://cursor.com/blog/claude-code-extension-security-notice) describes unauthorized packages. The version check is limited to Cursor. An update or uninstall alone does not establish remediation. |

Local deletion cannot recall data already sent to a provider. The report uses local rules from `privacy.cjs` and does not contact the linked sites.

## Windows app

[Code signing policy](CODE_SIGNING.md) | [Privacy policy](PRIVACY.md)

Download **DeClaude-Windows-x64.zip** from [Releases](https://github.com/geekgarage/DeClaude/releases/latest). Extract the entire folder and double-click **DeClaude.exe**. The portable Windows x64 package includes Node.js and the required modules. It uses Windows PowerShell and WPF. No separate npm installation is needed for the GUI.

1. Choose **Scan this PC**. Use **Add folder** for additional installation locations or moved profiles.
2. Review paths, warnings and indicator matches. Eligible actions start checked. Clear any you want to keep. A Windows app uninstall can affect its whole package, including unchecked package data. Remaining package files are backed up before removal.
3. Close running Claude apps and scan again if prompted. Back up important work. Choose **Review removal** and confirm only if you accept permanent deletion.
4. Check the cleanup log and open Privacy report for the automatic rescan. Closing a preview cancels it. A cleanup already in progress cannot be canceled.

The screenshots show the earlier layout. v1.5.0 adds a Cursor checkbox and a report button above the results.

![DeClaude Windows interface](docs/desktop.png)

If Windows policy blocks downloaded scripts, do not disable it. Review the source and use an approved installation method. For troubleshooting, run Windows PowerShell in the extracted folder and enter `.\Desktop.ps1` to see startup errors.

To uninstall DeClaude, close the app and delete its extracted folder and ZIP. Keep any separate DeClaude-preserved backups until you have checked their contents.

## Choose the cleanup scope

All extra options start unchecked. Changing a checkbox clears the preview. Scan again before confirming.

- **Full cleanup** removes the selected global Claude Code profile (including saved conversations, memory, skills, installed plugins, generated skill workspaces and file history) and recognized Desktop session data. These files are not backed up. A project may still reference a Claude plugin after the plugin is removed.
- Full cleanup can remove empty Claude Desktop scratch folders. It preserves Git shadow directories, unrecognized folders, links and scratch workspaces containing files.
- **Remove Local Storage** separately backs up the whole selected Claude Desktop LevelDB, verifies its files and then removes the original, including non-tracking records. The backup path appears in the preview and report. This option is independent of Full cleanup. Leave it off to remove only matching live tracking keys.
- **Protect project folder** in the location picker excludes a local project tree. Project-local .claude directories, Markdown and source files belong with the project. Global .claude/projects stores Claude history and memory. Full cleanup can erase that data even when the actual project is intact. Review paths before deleting.

DeClaude looks for direct references to installed Claude tools in known local project settings. This check is best effort. It cannot infer every dependency, especially those in offline or network projects. Back up any custom work kept in global Claude storage. Folders containing Git repositories are preserved, including generated plugin and skill checkouts. Add your own work as a protected project, especially if it has no repository markers.

### Windows leftovers

Full cleanup also offers recognized Cowork logs, Claude Desktop's data-folder notice, temporary SDK state and two current-user notification and background registrations. Git object stores, Copilot marketplaces, other apps' icon caches and Windows-managed package records stay in place.

Start with a normal preview. For machine-wide leftovers, remove Claude first, then run DeClaude as administrator under the same Windows account and rescan with **Full cleanup**. Review the exact disabled Cowork service and outbound firewall rules. Use the separate repair below if Windows manages the service as part of an MSIX package. Each target is rechecked before removal. A registered Claude package on any account blocks service and firewall changes. DeClaude does not request elevation automatically or change security policy.

Two more items are available in **Full cleanup** starting with v1.4.2.

- **Stale Claude Code URL handler** removes the current user's `HKCU\Software\Classes\claude-cli` registration only when the label, keys and command match Claude Code and `%USERPROFILE%\.local\bin\claude.exe` is missing. Live, customized and ambiguous registrations stay in place. If Claude Code was still installed during the scan, rescan after uninstalling it.
- **Empty Claude temp folders** checks `%LOCALAPPDATA%\Temp\claude` for generated session, bundled skill, filesystem probe, sandbox status and diff folders. It skips trees containing files, links or Git markers, and respects protected paths. Each directory is removed only if empty. A new file or project marker cancels cleanup of that tree.

### Temporary scratchpad (v1.5.1)

**Full cleanup** checks `%LOCALAPPDATA%\Temp\claude\s` separately. The preview offers one action for an empty tree or a tree containing only recognized SDK state. A file must be named `cache-break-state-<UUID>.json`, be at most 64 KiB, and contain a single top-level `sdk` object. The preview shows the file count. Uncheck the action to keep the entire scratchpad.

If a Git marker, possible Git object, project marker, protected path, link, unexpected file or unreadable entry is found, DeClaude keeps the tree. Check the warning for the reason. Inspection stops beyond 32 levels or 4,096 entries. Identification is conservative and cannot prove ownership. Use **Protect project folder** for any work you store here. Close Claude before cleanup.

DeClaude compares the tree to the preview and rechecks file hashes before deletion. It removes directories individually only when empty. Changes can interrupt cleanup. Review the report and rescan instead of manually deleting the remaining tree. Protected data may remain after uninstall.

### Repair Cowork service

**Tested and confirmed after reboot in v1.4.1.** On the Windows PC we tested, DeClaude removed the orphaned `CoworkVMService` registration and its Application event source. After a reboot, `sc.exe query CoworkVMService` returned error 1060 (service not installed). DeClaude also confirmed the service was absent, and both registry entries were gone.

Only use this after Claude Desktop has been uninstalled. If Windows still lists **CoworkVMService**, try a normal restart first. A packaged service can be owned by Windows AppX deployment, so standard service deletion can return access denied even for an administrator.

1. Run DeClaude as administrator, select **Repair Cowork service** and click **Check service**. This mode excludes every other cleanup action. After the scan, choose **Back to normal scan** or uncheck **Repair Cowork service** to restore the normal controls. This discards the preview without applying it. In v1.5.0, use the checkbox.
2. Review the package and registration count. This is a targeted registry repair outside the standard Windows uninstaller. DeClaude verifies the stopped, disabled service, exact Claude package identity, missing package files, absence of dependent services and absence of installed or provisioned Claude packages. It refuses to modify an unrecognized service.
3. If you confirm, DeClaude exports the service key and its matching Application event source, when present, to separate .reg files under **%LOCALAPPDATA%\DeClaude-preserved-Cowork-&lt;GUID&gt;**. It compares a second export before removing the registrations. Keep the backup path from the report. Exports contain registry data, not a complete system restore point. An interrupted repair can leave partial changes.
4. **Restart Windows**, then repeat the check. Windows can still list a cached service before restart. A successful post-restart check finds neither registration nor service. DeClaude never restarts Windows automatically. It does not erase historical event logs or change service permissions.

PowerShell preview and confirmed repair in the extracted ZIP

    .\DeClaude.ps1 -RepairCoworkService
    .\DeClaude.ps1 -RepairCoworkService -Apply

### Optional browser cleanup

Browsers are separate from Desktop's **Remove Local Storage** option. Both steps below are optional and independent.

- **Claude browser bridges** (PowerShell flag `-Browser`) offers recognized Windows native messaging registrations for Chrome, Edge, Island and Prisma Access Browser plus the current user's local Claude MCP browser bridge. This does not clear site data.
- **Site data and extension...** opens instructions for a separate helper included in the ZIP. It works in the current Chrome or Edge profile. No browser extension is installed automatically.

1. Close Claude tabs and save drafts. Open `chrome://extensions` or `edge://extensions`. If your organization disables developer extensions, respect that policy.
2. Enable Developer mode, choose **Load unpacked** and select the extracted **browser** subfolder. Click **DeClaude browser cleanup** in the Extensions menu.
3. Optionally select **Check cookie names**. Approve temporary cookie and site permissions to check for `__ssid` and `_sift_session_id` at the selected HTTPS URLs. This checks only matching cookies visible to this profile. It does not clear anything.
4. **Review site cleanup** clears cookies, local storage, IndexedDB, cache and service workers for `https://claude.ai`. Cookies cover the whole domain. The separate Anthropic checkbox adds the apex and www origins and can sign you out of other Anthropic services. This leaves general browsing history, passwords and other websites alone.
5. To remove the Claude extension, choose **Check for Claude**. Allow optional extension management access, then confirm **Uninstall Claude** in the browser. The helper targets only the Chrome Web Store Claude extension with ID `fcoeoabgfenejglbffodgkkbkcdhcgfn`. Other editions may need manual removal.
6. Choose **Remove DeClaude helper** afterward. Restore the previous Developer mode setting. Repeat for other profiles as needed.

See the [Chromium site cleanup API](https://developer.chrome.com/docs/extensions/reference/api/browsingData) and [extension management API](https://developer.chrome.com/docs/extensions/reference/api/management) for permission details.

### Locked files

Save work before choosing **Close Claude and rescan**. DeClaude uses Windows Restart Manager to identify file owners and shows the Claude processes it can close. After confirmation it checks the process identity again, requests a normal exit where available, and forces a stop if needed. Unsaved work may be lost. It rescans the installation paths and presents a new list for review before deletion. Unverified processes and unrelated applications are left running. Close them yourself if a warning identifies one.

## Screenshots

These screenshots use sample paths and results. Click any image for a larger view.

| 1. Start a read-only scan | 2. Choose what to remove |
| --- | --- |
| [![Home screen with Scan this PC and Add folder](docs/desktop.png)](docs/desktop.png) | [![Four actions selected with Code settings unchecked](docs/results.png)](docs/results.png) |
| **3. Confirm permanent removal** | **4. Check the cleanup report** |
| [![Confirmation dialog listing the four selected actions](docs/confirmation.png)](docs/confirmation.png) | [![Example report showing four completed actions and zero errors](docs/report.png)](docs/report.png) |

Windows localizes the confirmation buttons. In this example, **Ja** means Yes and **Nej** means No.

## Sponsor my projects

If DeClaude helped you, you can support my work on DeClaude, [DualMesh](https://github.com/geekgarage/dualmesh), and my other open-source projects.

[![GitHub Sponsors](https://img.shields.io/badge/GitHub_Sponsors-24292F?style=for-the-badge&logo=githubsponsors&logoColor=EA4AAA)](https://github.com/sponsors/geekgarage)
[![Ko-fi](https://img.shields.io/badge/Ko--fi-007F92?style=for-the-badge&logo=kofi&logoColor=white)](https://ko-fi.com/A7A32BIJ9D)
[![Buy Me a Coffee](https://img.shields.io/badge/Buy_Me_a_Coffee-FFDD00?style=for-the-badge&logo=buymeacoffee&logoColor=black)](https://buymeacoffee.com/geekgarage)
[![Amazon gift list](https://img.shields.io/badge/Amazon_Gift_List-FF9900?style=for-the-badge)](https://www.amazon.de/registries/gl/guest-view/3R5NJ3G9ZLPTL)

## Source setup and command line

Use Windows 10 or 11, PowerShell, and Node.js 22.13 or newer with npm. Windows x64 is the tested platform. Extract the entire ZIP into its own directory. Open PowerShell in the folder containing DeClaude.ps1 and run these commands.

```powershell
npm.cmd ci --ignore-scripts --no-audit --no-fund
.\DeClaude.ps1
```

After installing the dependencies, run `.\Desktop.ps1` in Windows PowerShell to use the GUI from source. The first command downloads the locked dependencies from npm, including the native LevelDB library. The scan and cleanup run locally. Use a standard Windows account. Leave security policy in place if Windows blocks a script and review it with your administrator.

Close Claude Desktop, Code terminals and editor sessions using Claude. Back up important work before permanently deleting files. Review each path. When ready, run the following command and type **REMOVE** at the prompt.

```powershell
.\DeClaude.ps1 -Apply
```

For a read-only scan with the optional Cursor check and anonymous export, choose a new local text filename.

```powershell
.\DeClaude.ps1 -CheckCursor -PrivacyReport .\DeClaude-privacy.txt
```

With `-Apply`, the exported file contains the verification report after cleanup. If there are no eligible actions, it contains the preview. Service repair is separate. Redirecting standard output is not an anonymous export.

Review the automatic rescan for leftovers. DeClaude lists a tracking-key action only if the database contains matching live keys. A remaining Local Storage folder is expected. If a database cannot be checked, the scan displays a warning. Warnings require review. A failed operation returns an error and does not roll back earlier actions. Adding `-Yes` to `-Apply` skips the confirmation prompt.

To preview the additional cleanup options from PowerShell, run the following command.

    .\DeClaude.ps1 -Full -RemoveLocalStorage

Use -ProtectProject with local folders to exclude them. Add -Apply to perform the reviewed cleanup. Include -StopClaude with -Apply to allow closing eligible Claude processes and rescanning their paths. The CLI asks for STOP before closing processes and REMOVE before deletion. The -Yes flag skips both prompts.

## Nonstandard locations

The script checks Windows package registrations, uninstall records, App Paths, named running processes, PATH, the npm prefix, common native install folders, Desktop's downloaded CLI copies and CLAUDE_CONFIG_DIR. For portable installs outside those locations, supply one or more local folders. It does not crawl entire drives.

```powershell
.\DeClaude.ps1 -ScanRoot 'D:\Applications','E:\Portable Tools'
.\DeClaude.ps1 -DesktopData 'D:\Claude profile' -CodeConfig 'D:\Code preferences'
```

Repeat the same options with `-Apply` to clean those locations. ScanRoot recursively searches installation folders. DesktopData points to the exact Desktop profile containing Claude-specific markers. CodeConfig points to the exact Code configuration folder with a history, credentials or .claude.json marker. Do not select general document or project directories. Network paths, drive roots and junction targets are unsupported. Automatic discovery can miss renamed, unregistered or inaccessible installations.

## Cleanup boundaries

| Area | Behavior |
| --- | --- |
| Claude Code | Removes product-identified native binaries, version files, verified global npm package folders and matching shims. Clears recognized global preferences, settings backups, credentials, diagnostic logs, shell snapshots and caches. |
| Desktop | Removes recognized app binaries, versioned Electron bundles, downloaded Code binaries, profile preferences, cache, cookies, device identifiers, diagnostic and network data. This signs the user out locally. |
| Windows package | Uses Remove-AppxPackage only for the current user's Claude_pzs8sxrjxfjjc package. Before package removal it copies remaining package files to a timestamped DeClaude-preserved folder in LocalAppData and verifies their SHA-256 hashes. Protect that folder as sensitive. The copy may retain private app data. |
| Tracking | Checks for readable Umber Finch, Sift and Glistening Summit markers in targeted artifacts. Removes recognized standalone files, bundled app code, cached scripts including s-122.js, Desktop cookies including __ssid, and matching site-specific Local Storage keys. It verifies all other LevelDB keys and values after cleanup. |
| Preserved in the default mode | Code projects, history.jsonl, conversation transcripts, file history, workspace source, project settings, CLAUDE.md, Desktop session directories, IndexedDB, uploads, worktrees, and mixed settings containing legacy history. These may retain personal data. Keeping raw files does not guarantee a future app can reopen them. |

DeClaude checks for links, nested project markers and common source formats before removing directories. It skips ambiguous paths. Keep user-created files outside installation and cache folders. No filename heuristic can recognize every user file stored inside an application bundle. Do not change files while cleanup is running.

A string match does not establish that a component ran or transmitted data. Compressed, encrypted, renamed or obsolete records can escape detection. DeClaude does not perform forensic erasure or block reinstallation. It does not erase cloud conversations, delete accounts, scan other users' browser profiles, or clean WSL, unrelated Anthropic tools, IDE extensions or project-local npm dependencies. It does not execute arbitrary registry uninstall commands. Review classic installer registrations, shortcuts, protected folders and unsupported installer remnants separately in Windows Installed apps.

## Verification and development

```powershell
npm.cmd test
```

Tests use temporary directories, synthetic installation data, a disposable LevelDB and an isolated registry fixture under HKCU\Software\DeClaude-test-&lt;GUID&gt;. Windows package removal is mocked. The tests never uninstall a real package. The PowerShell command-line launcher passes options to declaude.cjs. windows.ps1 provides Windows inventory, executable identification and package removal. The lockfile pins dependency versions.

Related documentation includes [Claude Code setup and uninstall](https://code.claude.com/docs/en/setup) and [Microsoft's Windows package removal reference](https://learn.microsoft.com/powershell/module/appx/remove-appxpackage).

## License

DeClaude is available under the [MIT License](LICENSE). Copyright (c) 2026 GeekGarage.dk. Bundled third-party components retain their own licenses.
