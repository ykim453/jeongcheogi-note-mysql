using System.Net;
using System.Text;
using System.Text.Json;
using Microsoft.Data.Sqlite;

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
    Check(packaged.PackagedDatabase && packaged.FindQuestion(15337, 1)?.Answer == 2,
        "The deployment SQLite packager must include the crawled question.");
    Console.WriteLine("CBT crawler checks passed.");
}
finally
{
    root.Delete(recursive: true);
}

static void WriteManifest(string path, string host, params (string Page, int ExamRef, int Number)[] pages)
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
    File.WriteAllText(path, JsonSerializer.Serialize(contents));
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
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        if (request.Method != HttpMethod.Get || request.RequestUri is not { Scheme: "https" } uri || uri.Host != host)
            throw new InvalidOperationException("The crawler requested an unexpected fixture address.");

        return Task.FromResult(pages.TryGetValue(uri.AbsolutePath, out var page)
            ? new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(page, Encoding.UTF8, "text/html") }
            : new HttpResponseMessage(HttpStatusCode.NotFound));
    }
}
