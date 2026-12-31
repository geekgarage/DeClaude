using System;
using System.IO;
using System.Text;
using System.Diagnostics;
using System.Reflection;
using System.Security.Cryptography;
using System.Windows.Forms;

[assembly: AssemblyTitle("DeClaude")]
[assembly: AssemblyDescription("DeClaude Windows cleanup launcher")]
[assembly: AssemblyProduct("DeClaude")]
[assembly: AssemblyCompany("GeekGarage.dk")]
[assembly: AssemblyCopyright("Copyright (c) 2026 GeekGarage.dk")]

internal static class Launcher
{
    // Use the build-time list inside the executable, never an adjacent manifest.
    private static void CheckPayload(string folder)
    {
        using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("Payload"))
        using (var reader = new StreamReader(stream, Encoding.UTF8))
        using (var sha = SHA256.Create())
        {
            string line;
            int count = 0;
            while ((line = reader.ReadLine()) != null)
            {
                string name = line.Substring(65);
                string file = Path.Combine(folder, name);
                using (var data = File.OpenRead(file))
                {
                    string hash = BitConverter.ToString(sha.ComputeHash(data)).Replace("-", "");
                    if (!String.Equals(hash, line.Substring(0, 64), StringComparison.OrdinalIgnoreCase))
                        throw new InvalidDataException("A packaged file has changed: " + name);
                }
                count++;
            }
            if (count == 0) throw new InvalidDataException("Missing package information.");
        }
    }

    [STAThread]
    private static int Main(string[] args)
    {
        bool test = args.Length == 1 && args[0] == "--smoke-test";
        if (args.Length != 0 && !test) return 2;
        try
        {
            string folder = AppDomain.CurrentDomain.BaseDirectory;
            CheckPayload(folder);
            var psi = new ProcessStartInfo {
                FileName = Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe"),
                Arguments = "-NoLogo -NoProfile -NonInteractive -STA -File \"" +
                    Path.Combine(folder, "Desktop.ps1") + "\"" + (test ? " -SmokeTest" : ""),
                WorkingDirectory = folder,
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardError = true
            };
            psi.EnvironmentVariables.Remove("NODE_OPTIONS");
            psi.EnvironmentVariables.Remove("NODE_PATH");
            using (var child = Process.Start(psi))
            {
                string error = child.StandardError.ReadToEnd();
                child.WaitForExit();
                if (child.ExitCode != 0)
                    throw new InvalidOperationException(String.IsNullOrWhiteSpace(error) ?
                        "Windows PowerShell could not run the desktop app." : error.Trim());
            }
            return 0;
        }
        catch (Exception ex)
        {
            if (test) Console.Error.WriteLine(ex.Message);
            else MessageBox.Show(ex.Message + "\n\nExtract the complete official ZIP into a new folder. " +
                "If Windows policy blocks scripts, consult your administrator.",
                "DeClaude could not start", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return 1;
        }
    }
}
