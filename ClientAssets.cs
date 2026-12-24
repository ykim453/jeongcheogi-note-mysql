using System.Text.RegularExpressions;
using System.Text.Json;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Unicode;
public sealed class ClientAssets
{
    private static readonly JsonSerializerOptions PracticeJsonOptions = new(JsonSerializerDefaults.Web)
    {
        // Keep Korean as UTF-8 rather than expanding every syllable to \uXXXX.
        // The default HTML-sensitive escaping remains enabled.
        Encoder = JavaScriptEncoder.Create(UnicodeRanges.All)
    };
    public string Html { get; }
    public string Script { get; }
    public string PracticeVersion { get; }
    public string ScriptPath { get; }
    public PublicAssetResponse ScriptResponse { get; }
    internal IReadOnlyDictionary<string, byte[]> PracticeJson { get; }
    private readonly IReadOnlyDictionary<string, PublicAssetResponse> _practiceResponses;

    public PublicAssetResponse? FindPractice(string roundId) => _practiceResponses.GetValueOrDefault(roundId);

    public ClientAssets(string root, ExamCatalog catalog, bool staticSite = false)
    {
        string Read(string name) => File.ReadAllText(Path.Combine(root, "Client", name));
        string[] files = ["catalog.js","cbt-button.js","gichulkok-button.js","capture.js","study-history.mjs","original-practice.js","backend.js","app.js","import.js","cbt-paste.js","share.js","local-start.js","reset.js","migration.js"];
        var questions = catalog.PracticeQuestions.OrderBy(question => question.Exam, StringComparer.Ordinal)
            .ThenBy(question => question.Number).ToArray();
        PracticeVersion = PublicAssetResponse.ContentHash(JsonSerializer.SerializeToUtf8Bytes(questions, PracticeJsonOptions));
        PracticeJson = catalog.Rounds.ToDictionary(round => round.Id, round =>
            JsonSerializer.SerializeToUtf8Bytes(
                questions.Where(question => question.Exam == $"original-{round.Id}"), PracticeJsonOptions), StringComparer.Ordinal);
        _practiceResponses = PracticeJson.ToDictionary(item => item.Key, item =>
            new PublicAssetResponse(item.Value, "application/json; charset=utf-8", PracticeVersion), StringComparer.Ordinal);
        var rounds = JsonSerializer.Serialize(catalog.Rounds, JsonSerializerOptions.Web);
        var practiceCounts = JsonSerializer.Serialize(catalog.PracticeQuestions.GroupBy(q => q.Exam)
            .ToDictionary(group => group.Key, group => group.Count()), JsonSerializerOptions.Web);
        const string routing = """
const studyStaticSiteOrigin = "https://jeongcheogi-study.onrender.com";
const studyLegacyOrigin = "https://jeongcheogi-note-mysql.onrender.com";
const practiceUrl = roundId => isStaticStudySite
  ? `/practice/${practiceVersion}/${encodeURIComponent(roundId)}.json`
  : `/api/practice/${encodeURIComponent(roundId)}?v=${encodeURIComponent(practiceVersion)}`;
""";
        Script = $"(()=>{{\nconst exams = {rounds};\nconst practiceCounts = {practiceCounts};\nconst practiceVersion = {JsonSerializer.Serialize(PracticeVersion)};\nconst isStaticStudySite = {(staticSite ? "true" : "false")};\n" +
            routing + "\n" + Read("visits.js") + "\n" + Read("insights.js") + "\n" + Read("visit-start.js") + "\n" +
            string.Join("\n", files.Select(f => Regex.Replace(Read(f), @"^export ", "", RegexOptions.Multiline))) + "\n})();";
        var scriptBytes = Encoding.UTF8.GetBytes(Script);
        ScriptResponse = new PublicAssetResponse(scriptBytes, "text/javascript; charset=utf-8", PublicAssetResponse.ContentHash(scriptBytes));
        ScriptPath = staticSite ? $"/assets/app.{ScriptResponse.Version}.js" : $"/app.js?v={ScriptResponse.Version}";
        Html = Read("index.html").Replace("<!-- APP_SCRIPT -->", $"<script src=\"{ScriptPath}\" defer></script>");
    }
}
