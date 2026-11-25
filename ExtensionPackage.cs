using System.IO.Compression;
public static class ExtensionPackage
{
    public static byte[] Create(string root)
    {
        using var stream = new MemoryStream();
        using (var zip = new ZipArchive(stream, ZipArchiveMode.Create, leaveOpen: true))
        {
            var directory = Path.Combine(root, "extension");
            foreach (var file in Directory.GetFiles(directory).Order())
                zip.CreateEntryFromFile(file, Path.GetFileName(file), CompressionLevel.Optimal);
        }
        return stream.ToArray();
    }
}
