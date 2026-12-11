using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

/// <summary>Exports only explicitly constructed public study assets, never a directory copy.</summary>
public static class StaticSiteExporter
{
    private static readonly Regex GeneratedAsset = new(
        @"^(?:index\.html|assets/app\.[a-f0-9]{64}\.js|practice/[a-f0-9]{64}/\d{4}-\d{2}\.json)$",
        RegexOptions.CultureInvariant);

    public static void Export(string root, string outputDirectory)
    {
        var source = Path.TrimEndingDirectorySeparator(Path.GetFullPath(root));
        var output = Path.TrimEndingDirectorySeparator(Path.GetFullPath(outputDirectory));
        var comparison = OperatingSystem.IsWindows() ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal;
        if (string.Equals(source, output, comparison) || source.StartsWith(output + Path.DirectorySeparatorChar, comparison))
            throw new InvalidOperationException("Export to a dedicated output directory, not the application or an ancestor directory.");

        // Reject unexpected content and links before writing or removing anything.
        // This also prevents an accidental source/config directory from being published.
        var existingFiles = InspectOutput(output);
        foreach (var file in existingFiles)
            if (!GeneratedAsset.IsMatch(RelativePath(output, file)))
                throw new InvalidOperationException("The static output directory contains a non-generated file. Use an empty dedicated directory.");

        var catalog = new ExamCatalog(source);
        var assets = new ClientAssets(source, catalog, staticSite: true);
        var expected = new Dictionary<string, byte[]>(StringComparer.Ordinal)
        {
            [assets.ScriptPath.TrimStart('/')] = Encoding.UTF8.GetBytes(assets.Script),
            ["index.html"] = Encoding.UTF8.GetBytes(assets.Html)
        };

        foreach (var (roundId, json) in assets.PracticeJson)
        {
            if (!Regex.IsMatch(roundId, @"^\d{4}-\d{2}$", RegexOptions.CultureInvariant))
                throw new InvalidDataException("Invalid practice round path.");
            var rows = JsonSerializer.Deserialize<PracticeQuestion[]>(json, JsonSerializerOptions.Web)
                ?? throw new InvalidDataException("A practice round must be a JSON array.");
            if (rows.Length != 100 || rows.Select(row => row.Id).Distinct(StringComparer.Ordinal).Count() != 100 ||
                !rows.Select(row => row.Number).Order().SequenceEqual(Enumerable.Range(1, 100)) ||
                rows.Any(row => row.Exam != $"original-{roundId}" || row.Subject != (row.Number - 1) / 20))
                throw new InvalidDataException("Each exported practice round must contain all 100 questions across five subjects.");
            expected.Add($"practice/{assets.PracticeVersion}/{roundId}.json", json);
        }
        if (assets.PracticeJson.Count != catalog.Rounds.Count || catalog.PracticeQuestions.Count != catalog.Rounds.Count * 100)
            throw new InvalidDataException("The exported practice catalog is incomplete.");

        Directory.CreateDirectory(output);
        foreach (var (relative, bytes) in expected)
        {
            var destination = Path.Combine(output, relative.Replace('/', Path.DirectorySeparatorChar));
            Directory.CreateDirectory(Path.GetDirectoryName(destination)!);
            File.WriteAllBytes(destination, bytes);
        }
        foreach (var (relative, bytes) in expected)
        {
            var written = File.ReadAllBytes(Path.Combine(output, relative.Replace('/', Path.DirectorySeparatorChar)));
            if (!written.AsSpan().SequenceEqual(bytes))
                throw new IOException("Static export verification failed.");
        }

        // Only remove stale files which the preflight identified as generated assets.
        // An immutable filename never changes its contents; current HTML uses the new hash.
        foreach (var file in existingFiles)
            if (!expected.ContainsKey(RelativePath(output, file))) File.Delete(file);

        var actual = InspectOutput(output).Select(file => RelativePath(output, file)).ToHashSet(StringComparer.Ordinal);
        if (!actual.SetEquals(expected.Keys))
            throw new IOException("Static output includes unexpected files.");
        Console.WriteLine($"Exported {catalog.Rounds.Count} rounds / {catalog.PracticeQuestions.Count} questions as {expected.Count} public files to {output}.");
    }

    private static string RelativePath(string output, string file) => Path.GetRelativePath(output, file).Replace('\\', '/');

    private static List<string> InspectOutput(string output)
    {
        var files = new List<string>();
        if (!Directory.Exists(output)) return files;
        var pending = new Queue<string>();
        pending.Enqueue(output);
        while (pending.TryDequeue(out var directory))
        {
            if ((File.GetAttributes(directory) & FileAttributes.ReparsePoint) != 0)
                throw new InvalidOperationException("The static output directory cannot contain symbolic links or junctions.");
            foreach (var entry in Directory.EnumerateFileSystemEntries(directory))
            {
                var attributes = File.GetAttributes(entry);
                if ((attributes & FileAttributes.ReparsePoint) != 0)
                    throw new InvalidOperationException("The static output directory cannot contain symbolic links or junctions.");
                if ((attributes & FileAttributes.Directory) != 0) pending.Enqueue(entry);
                else files.Add(entry);
            }
        }
        return files;
    }
}
