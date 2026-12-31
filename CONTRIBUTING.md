# Contributing to DeClaude

Run the tests on Windows with Node.js 22.13 or newer. Install dependencies with `npm.cmd ci --ignore-scripts --no-audit --no-fund` and run `npm.cmd test`.

Use disposable test folders for removal tests. Keep live package removal mocked. When adding a cleanup target, include a positive test and a preservation test for nearby user files. Keep the default preview read-only.

Report the Windows version, Node.js version, installation method, expected behavior and actual behavior. Redact usernames and local paths. Never attach credentials, raw databases, transcripts or unfiltered logs.
