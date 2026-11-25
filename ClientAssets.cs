using System.Text.RegularExpressions;
public sealed class ClientAssets
{
    public string Html { get; }
    public string Script { get; }
    public ClientAssets(string root)
    {
        string Read(string name) => File.ReadAllText(Path.Combine(root, "Client", name));
        string[] files = ["catalog.js","capture.js","study-history.mjs","app.js","import.js","local-start.js","reset.js"];
        Script = "(()=>{\n" + string.Join("\n", files.Select(f => Regex.Replace(Read(f), @"^export ", "", RegexOptions.Multiline))) + "\n})();";
        Html = Read("index.html").Replace("<!-- APP_SCRIPT -->", "<script src=\"/app.js\" defer></script>");
    }
}
