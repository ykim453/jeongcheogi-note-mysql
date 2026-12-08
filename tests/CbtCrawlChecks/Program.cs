using System.Net;
using System.Text;
using System.Text.Json;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging.Abstractions;

const string fixtureHost = "cbt-fixtures.example";
const string validPage = """
    <!doctype html>
    <html lang="ko"><body>
      <article>
        <h2 id="question">SQL &amp; 관계형 데이터베이스 연습</h2>
        <ol>
          <li class="option">SELECT</li>
          <li class="option"><strong class="answer">INSERT</strong></li>
          <li class="option">UPDATE</li>
          <li class="option">DELETE</li>
        </ol>
      </article>
    </body></html>
    """;
const string secondPage = """
    <h2 id="question">정렬 방향 연습</h2>
    <ol>
      <li class="option">ASC</li>
      <li class="option">DESC</li>
      <li class="option">ORDER</li>
      <li class="option">GROUP</li>
    </ol>
    <span class="answer">②</span>
    """;
const string malformedPage = """
    <h2 id="question">선택지가 모자란 문제</h2>
    <ol>
      <li class="option">하나</li>
      <li class="option">둘</li>
      <li class="option">셋</li>
    </ol>
    <span class="answer">2</span>
    """;

var root = Directory.CreateTempSubdirectory("jeongcheogi-cbt-crawl-");
try
{
    var databaseDirectory = Directory.CreateDirectory(Path.Combine(root.FullName, "Database"));
    File.Copy(Path.Combine(AppContext.BaseDirectory, "exam-catalog.sql"), Path.Combine(databaseDirectory.FullName, "exam-catalog.sql"));
    var practice = new PracticeQuestion("original:test:1", "original-test", "자체 제작 테스트", 1, 0,
        "검증", "검증용 질문", ["하나", "둘", "셋", "넷"], 2, "검증용 해설입니다.");
    File.WriteAllText(Path.Combine(databaseDirectory.FullName, "original-practice.json"),
        JsonSerializer.Serialize(new[] { practice }, JsonSerializerOptions.Web));
    var seedPath = Path.Combine(databaseDirectory.FullName, "cbt-question-seed.json");
    var manifestPath = Path.Combine(root.FullName, "crawl-manifest.json");
    var original = new CbtQuestion(15337, 2, "이전에 등록한 연습 문제", ["하나", "둘", "셋", "넷"], 4,
        "기존 연습 문제 출처", $"https://{fixtureHost}/original", $"https://{fixtureHost}/license");
    File.WriteAllText(seedPath, JsonSerializer.Serialize(new[] { original }, JsonSerializerOptions.Web));

    using var client = new HttpClient(new FixturePages(fixtureHost, new Dictionary<string, string>
    {
        ["/first"] = validPage,
        ["/second"] = secondPage,
        ["/malformed"] = malformedPage
    }));
    WriteManifest(manifestPath, fixtureHost, ("first", 15337, 1), ("second", 15337, 3));
    Check(await CbtCatalogCrawler.CrawlAsync(root.FullName, manifestPath, client) == 2, "The crawl should read both fixture questions.");

    var catalog = new ExamCatalog(root.FullName);
    Check(catalog.PracticeQuestions.Count == 1 && catalog.PracticeQuestions[0].Stem == practice.Stem &&
        catalog.PracticeQuestions[0].Answer == 2, "Original practice seed must survive SQLite storage.");
    var first = catalog.FindQuestion(15337, 1);
    var second = catalog.FindQuestion(15337, 3);
    Check(catalog.QuestionCount == 3, "Expected two crawled questions plus the original seed row.");
    Check(first?.Stem == "SQL & 관계형 데이터베이스 연습", "The Korean stem and its HTML entity should be preserved.");
    Check(first?.Options.SequenceEqual(["SELECT", "INSERT", "UPDATE", "DELETE"]) == true, "Choice order changed during ingestion.");
    Check(first?.Answer == 2 && second?.Answer == 2, "The nested answer marker and circled number should both resolve to 2.");
    Check(first?.SourceUrl == $"https://{fixtureHost}/first" && first?.LicenseUrl == $"https://{fixtureHost}/license", "Source or license link missing.");
    Check(catalog.FindQuestion(15337, 2)?.Stem == original.Stem, "The original seed row was overwritten.");

    var expectedSeed = File.ReadAllBytes(seedPath);
    await CbtCatalogCrawler.CrawlAsync(root.FullName, manifestPath, client);
    Check(expectedSeed.SequenceEqual(File.ReadAllBytes(seedPath)), "Retrying the same crawl changed the seed.");

    WriteManifest(manifestPath, fixtureHost, ("first", 15337, 4), ("malformed", 15337, 5));
    await ExpectRejectedAsync(() => CbtCatalogCrawler.CrawlAsync(root.FullName, manifestPath, client));
    Check(expectedSeed.SequenceEqual(File.ReadAllBytes(seedPath)), "A malformed page should leave the previous seed byte-for-byte unchanged.");

    WriteManifest(manifestPath, fixtureHost, ("first", 99999, 1));
    await ExpectRejectedAsync(() => CbtCatalogCrawler.CrawlAsync(root.FullName, manifestPath, client));
    Check(expectedSeed.SequenceEqual(File.ReadAllBytes(seedPath)), "An unknown CBT reference should leave the previous seed byte-for-byte unchanged.");

    ExamCatalog.CreatePackagedDatabase(root.FullName);
    var packaged = new ExamCatalog(root.FullName);
    Check(packaged.PracticeQuestions.Count == 1 && packaged.PracticeQuestions[0].Explanation == practice.Explanation,
        "Packaged SQLite must retain original practice explanations.");
    Check(packaged.PackagedDatabase && packaged.FindQuestion(15337, 1)?.Answer == 2,
        "The deployment SQLite packager must include the crawled question.");
    var packagedPath = Path.Combine(databaseDirectory.FullName, "exam-catalog.sqlite3");
    var expectedDatabase = File.ReadAllBytes(packagedPath);

    using var liveHandler = new FixturePages(fixtureHost, new Dictionary<string, string>
    {
        ["/live"] = validPage,
        ["/malformed"] = malformedPage
    });
    var clients = new FixtureClientFactory(liveHandler);
    using var cache = new MemoryCache(new MemoryCacheOptions());
    var logger = NullLogger<CbtQuestionLookup>.Instance;
    using var noSources = new CbtQuestionLookup(packaged, null, clients, cache, logger);
    var noSource = await noSources.LookupAsync(15337, 4);
    Check(noSources.ConfiguredQuestionCount == 0 && noSource.Question is null && !noSource.Unavailable,
        "A deployment without live sources should report a normal catalog miss.");
    Check(liveHandler.Requests.Count == 0, "A lookup without an approved source must make no HTTP requests.");

    var liveManifest = ManifestJson(fixtureHost, ("unused-seeded", 15337, 2), ("live", 15337, 4),
        ("missing", 15337, 5), ("malformed", 15337, 6));
    using var live = new CbtQuestionLookup(packaged, liveManifest, clients, cache, logger);
    Check(live.ConfiguredQuestionCount == 4, "The live lookup should load each explicit configured question.");
    var unknown = await live.LookupAsync(99999, 1);
    var unlisted = await live.LookupAsync(15337, 7);
    Check(unknown.Question is null && !unknown.Unavailable && unlisted.Question is null && !unlisted.Unavailable,
        "Unknown or unlisted questions should return a normal catalog miss.");
    var saved = await live.LookupAsync(15337, 2);
    Check(saved.Question?.Stem == original.Stem && !saved.Unavailable,
        "SQLite should remain the first source for a question already stored in the catalog.");
    Check(liveHandler.Requests.Count == 0, "Unlisted and locally seeded questions must make no HTTP requests.");

    var fetched = await live.LookupAsync(15337, 4);
    Check(fetched.Question is { ExamRef: 15337, Number: 4, Answer: 2 } && !fetched.Unavailable,
        "A titled source page should yield the requested live question and answer.");
    Check(fetched.Question?.Stem == "SQL & 관계형 데이터베이스 연습" &&
          fetched.Question.Options.SequenceEqual(["SELECT", "INSERT", "UPDATE", "DELETE"]),
        "Live lookup did not preserve the text or display order.");
    Check(fetched.Question?.SourceTitle == "테스트용 공개 연습 문제" &&
          fetched.Question.SourceUrl == $"https://{fixtureHost}/live" &&
          fetched.Question.LicenseUrl == $"https://{fixtureHost}/license",
        "Live lookup must retain attribution and license metadata.");
    var cached = await live.LookupAsync(15337, 4);
    Check(cached.Question?.Stem == fetched.Question?.Stem && !cached.Unavailable &&
          liveHandler.Requests.SequenceEqual(["/live"]),
        "A repeated lookup should use the cache without fetching the source again.");

    var missing = await live.LookupAsync(15337, 5);
    var repeatedMissing = await live.LookupAsync(15337, 5);
    var malformed = await live.LookupAsync(15337, 6);
    Check(missing.Question is null && missing.Unavailable &&
          repeatedMissing.Question is null && repeatedMissing.Unavailable &&
          malformed.Question is null && malformed.Unavailable,
        "A missing page or malformed question should return the source-unavailable result for the safe fallback.");
    Check(liveHandler.Requests.SequenceEqual(["/live", "/missing", "/malformed"]),
        "Each lookup should fetch just its approved page.");
    Check(expectedSeed.SequenceEqual(File.ReadAllBytes(seedPath)) &&
          expectedDatabase.SequenceEqual(File.ReadAllBytes(packagedPath)),
        "Live requests must not rewrite the seed or the packaged SQLite database.");
    Console.WriteLine("CBT crawler checks passed.");
}
finally
{
    root.Delete(recursive: true);
}

static void WriteManifest(string path, string host, params (string Page, int ExamRef, int Number)[] pages)
{
    File.WriteAllText(path, ManifestJson(host, pages));
}

static string ManifestJson(string host, params (string Page, int ExamRef, int Number)[] pages)
{
    var contents = new
    {
        sources = new[]
        {
            new
            {
                title = "테스트용 공개 연습 문제",
                licenseUrl = $"https://{host}/license",
                stemSelector = "#question",
                choiceSelector = ".option",
                answerSelector = ".answer",
                pages = pages.Select(p => new { url = $"https://{host}/{p.Page}", examRef = p.ExamRef, number = p.Number })
            }
        }
    };
    return JsonSerializer.Serialize(contents);
}

static async Task ExpectRejectedAsync(Func<Task<int>> crawl)
{
    try
    {
        await crawl();
    }
    catch (Exception error) when (error is InvalidDataException or SqliteException)
    {
        return;
    }
    throw new InvalidOperationException("Expected the invalid crawl to be rejected.");
}

static void Check(bool passed, string message)
{
    if (!passed)
        throw new InvalidOperationException(message);
}

sealed class FixturePages(string host, IReadOnlyDictionary<string, string> pages) : HttpMessageHandler
{
    public List<string> Requests { get; } = [];

    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        if (request.Method != HttpMethod.Get || request.RequestUri is not { Scheme: "https" } uri || uri.Host != host)
            throw new InvalidOperationException("The crawler requested an unexpected fixture address.");

        Requests.Add(uri.AbsolutePath);
        return Task.FromResult(pages.TryGetValue(uri.AbsolutePath, out var page)
            ? new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(page, Encoding.UTF8, "text/html") }
            : new HttpResponseMessage(HttpStatusCode.NotFound));
    }
}

sealed class FixtureClientFactory(HttpMessageHandler handler) : IHttpClientFactory
{
    public HttpClient CreateClient(string name) => new(handler, disposeHandler: false);
}
