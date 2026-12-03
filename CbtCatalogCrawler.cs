using AngleSharp.Dom;
using AngleSharp.Html.Parser;
using System.Text.Json;

public static class CbtCatalogCrawler
{
    public static async Task<int> CrawlAsync(string root, string manifestPath, HttpClient client,
        CancellationToken cancellationToken = default)
    {
        var databaseFolder = Path.Combine(root, "Database");
        var seed = Path.Combine(databaseFolder, "cbt-question-seed.json");
        var document = await File.ReadAllTextAsync(manifestPath, cancellationToken);
        var pages = PlanPages(document, new ExamCatalog(root));
        if (pages.Count == 0)
            throw new InvalidDataException("The crawl manifest must contain at least one question page.");
        var fetched = new List<CbtQuestion>(pages.Count);
        foreach (var target in pages.Values)
        {
            if (fetched.Count > 0)
                await Task.Delay(TimeSpan.FromSeconds(1), cancellationToken);
            fetched.Add(await FetchQuestionAsync(client, target, cancellationToken));
        }

        using var seedLock = new FileStream(Path.Combine(databaseFolder, ".cbt-crawl.lock"),
            FileMode.OpenOrCreate, FileAccess.Write, FileShare.None);
        var rows = ExamCatalog.ReadQuestionSeed(root).ToDictionary(row => (row.ExamRef, row.Number));
        foreach (var row in fetched)
            rows[(row.ExamRef, row.Number)] = row;
        var merged = rows.Values.OrderBy(row => row.ExamRef).ThenBy(row => row.Number).ToArray();
        ExamCatalog.ValidateQuestionSeed(root, merged);

        var stagedSeed = seed + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            var json = JsonSerializer.Serialize(merged, new JsonSerializerOptions(JsonSerializerOptions.Web) { WriteIndented = true });
            await File.WriteAllTextAsync(stagedSeed, json + "\n", cancellationToken);
            cancellationToken.ThrowIfCancellationRequested();
            File.Move(stagedSeed, seed, overwrite: true);
        }
        finally
        {
            File.Delete(stagedSeed);
        }
        return fetched.Count;
    }

    internal const string HttpClientName = "cbt-questions";

    internal static HttpClientHandler CreateHandler() => new() { AllowAutoRedirect = false, UseCookies = false };

    internal static void ConfigureClient(HttpClient client, TimeSpan timeout)
    {
        client.Timeout = timeout;
        client.MaxResponseContentBufferSize = 2 * 1024 * 1024;
        client.DefaultRequestHeaders.UserAgent.ParseAdd("JeongcheogiNote-Catalog/1.0");
    }

    internal static IReadOnlyDictionary<(int ExamRef, int Number), CrawlTarget> PlanPages(string json, ExamCatalog catalog)
    {
        var manifest = JsonSerializer.Deserialize<CrawlManifest>(json, JsonSerializerOptions.Web);
        if (manifest?.Sources is null)
            throw new InvalidDataException("The crawl manifest must contain a sources array.");
        var examRefs = catalog.Rounds.Select(round => round.Ref).ToHashSet();
        var pages = new Dictionary<(int, int), CrawlTarget>();
        foreach (var source in manifest.Sources)
        {
            if (source is null || string.IsNullOrWhiteSpace(source.Title) || source.Title.Length > 250 ||
                !ExamCatalog.PublicHttpsUrl(source.LicenseUrl) ||
                string.IsNullOrWhiteSpace(source.StemSelector) || string.IsNullOrWhiteSpace(source.ChoiceSelector) ||
                string.IsNullOrWhiteSpace(source.AnswerSelector) || source.Pages is not { Length: > 0 })
                throw new InvalidDataException("Each source requires a title, license URL, field selectors and question pages.");
            foreach (var page in source.Pages)
            {
                if (page is null || !ExamCatalog.PublicHttpsUrl(page.Url))
                    throw new InvalidDataException("Each question page requires a public HTTPS URL.");
                if (!examRefs.Contains(page.ExamRef) || page.Number is < 1 or > 100)
                    throw InvalidPage(page, "The CBT question does not belong to a catalogued round.");
                if (!pages.TryAdd((page.ExamRef, page.Number), new CrawlTarget(source, page)))
                    throw InvalidPage(page, "The CBT question appears more than once in the manifest.");
            }
        }
        return pages;
    }

    internal static async Task<CbtQuestion> FetchQuestionAsync(HttpClient client, CrawlTarget target,
        CancellationToken cancellationToken)
    {
        var (source, page) = target;
        using var response = await client.GetAsync(page.Url, cancellationToken);
        if (!response.IsSuccessStatusCode)
            throw new HttpRequestException($"Question {page.ExamRef}/{page.Number} returned HTTP {(int)response.StatusCode}.");
        var mediaType = response.Content.Headers.ContentType?.MediaType;
        if (!string.Equals(mediaType, "text/html", StringComparison.OrdinalIgnoreCase) &&
            !string.Equals(mediaType, "application/xhtml+xml", StringComparison.OrdinalIgnoreCase))
            throw InvalidPage(page, "The server did not return HTML.");
        var html = await response.Content.ReadAsStringAsync(cancellationToken);
        using var parsed = await new HtmlParser().ParseDocumentAsync(html, cancellationToken);
        var question = ReadQuestion(parsed, source, page);
        ExamCatalog.ValidateQuestion(question);
        return question;
    }

    private static CbtQuestion ReadQuestion(IDocument document, CrawlSource source, CrawlPage page)
    {
        var stems = document.QuerySelectorAll(source.StemSelector);
        var choices = document.QuerySelectorAll(source.ChoiceSelector);
        var answers = document.QuerySelectorAll(source.AnswerSelector);
        if (stems.Length != 1 || choices.Length != 4 || answers.Length != 1)
            throw InvalidPage(page, "Expected one stem, four choices and one answer.");

        var answerElement = answers[0];
        var matches = choices
            .Select((choice, index) => new { Choice = choice, Number = index + 1 })
            .Where(item => item.Choice == answerElement || item.Choice.Contains(answerElement))
            .Select(item => item.Number).ToArray();
        var answer = matches.Length == 1 ? matches[0] : answerElement.TextContent.Trim() switch
        {
            "1" or "①" => 1, "2" or "②" => 2, "3" or "③" => 3, "4" or "④" => 4,
            _ => 0
        };
        if (matches.Length > 1 || answer == 0)
            throw InvalidPage(page, "The correct answer could not be identified.");

        var stem = ReadText(document, stems[0], page);
        var options = choices.Select(choice => ReadText(document, choice, page)).ToArray();
        return new CbtQuestion(page.ExamRef, page.Number, stem, options, answer, source.Title.Trim(), page.Url, source.LicenseUrl);
    }

    private static string ReadText(IDocument document, IElement element, CrawlPage page)
    {
        const string unsupported = "img, picture, svg, table, math, iframe, canvas, video, audio, object, script, style";
        if (element.Matches(unsupported) || element.QuerySelector(unsupported) is not null)
            throw InvalidPage(page, "The question contains content that requires the original page.");
        var textElement = (IElement)element.Clone(deep: true);
        foreach (var lineBreak in textElement.QuerySelectorAll("br"))
            lineBreak.Replace(document.CreateTextNode("\n"));
        foreach (var block in textElement.QuerySelectorAll("p, div, pre, li, blockquote"))
            block.After(document.CreateTextNode("\n"));
        return textElement.TextContent.Trim();
    }

    private static InvalidDataException InvalidPage(CrawlPage page, string reason) =>
        new($"CBT {page.ExamRef}/{page.Number}: {reason}");

    private sealed record CrawlManifest(CrawlSource[] Sources);
    internal sealed record CrawlSource(string Title, string LicenseUrl, string StemSelector, string ChoiceSelector,
        string AnswerSelector, CrawlPage[] Pages);
    internal sealed record CrawlPage(string Url, int ExamRef, int Number);
    internal sealed record CrawlTarget(CrawlSource Source, CrawlPage Page);
}
