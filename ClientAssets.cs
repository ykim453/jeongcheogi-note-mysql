using System.Text.RegularExpressions;
using System.Text.Json;
public sealed class ClientAssets
{
    public string Html { get; }
    public string Script { get; }
    public ClientAssets(string root, ExamCatalog catalog)
    {
        string Read(string name) => File.ReadAllText(Path.Combine(root, "Client", name));
        string[] files = ["catalog.js","capture.js","study-history.mjs","original-practice.js","app.js","import.js","cbt-paste.js","share.js","local-start.js","reset.js"];
        var rounds = JsonSerializer.Serialize(catalog.Rounds, JsonSerializerOptions.Web);
        var practiceCounts = JsonSerializer.Serialize(catalog.PracticeQuestions.GroupBy(q => q.Exam)
            .ToDictionary(group => group.Key, group => group.Count()), JsonSerializerOptions.Web);
        Script = $"(()=>{{\nconst exams = {rounds};\nconst practiceCounts = {practiceCounts};\n" +
            string.Join("\n", files.Select(f => Regex.Replace(Read(f), @"^export ", "", RegexOptions.Multiline))) + "\n})();";
        Html = Read("index.html").Replace("<!-- APP_SCRIPT -->", "<script src=\"/app.js\" defer></script>");
    }
}
