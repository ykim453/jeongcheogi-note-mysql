using System.Threading.RateLimiting;
using System.IO.Compression;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.ResponseCompression;

if (args is ["--export-static", var outputDirectory])
{
    StaticSiteExporter.Export(AppContext.BaseDirectory, outputDirectory);
    return;
}

if (args is ["--seed-catalog"])
{
    ExamCatalog.CreatePackagedDatabase(AppContext.BaseDirectory);
    return;
}

if (args is ["--crawl-cbt", var manifestPath])
{
    using var client = new HttpClient(CbtCatalogCrawler.CreateHandler());
    CbtCatalogCrawler.ConfigureClient(client, TimeSpan.FromSeconds(20));
    try
    {
        var count = await CbtCatalogCrawler.CrawlAsync(Directory.GetCurrentDirectory(), manifestPath, client);
        Console.WriteLine($"SQLite seed updated from {count} question pages.");
    }
    catch (Exception error) when (error is IOException or InvalidDataException or InvalidOperationException or HttpRequestException or
        TaskCanceledException or System.Text.Json.JsonException or Microsoft.Data.Sqlite.SqliteException or
        AngleSharp.Dom.DomException)
    {
        Console.Error.WriteLine($"CBT crawl failed: {error.Message}");
        Environment.ExitCode = 1;
    }
    return;
}

var builder = WebApplication.CreateBuilder(args);
builder.Configuration.AddJsonFile("appsettings.Local.json", optional: true, reloadOnChange: false).AddEnvironmentVariables();
if (int.TryParse(Environment.GetEnvironmentVariable("PORT"), out var port)) builder.WebHost.UseUrls($"http://0.0.0.0:{port}");
builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = 11_000_000);
var examCatalog = new ExamCatalog(builder.Environment.ContentRootPath);
builder.Services.AddSingleton(new ClientAssets(builder.Environment.ContentRootPath, examCatalog));
builder.Services.AddResponseCompression(options => {
    options.EnableForHttps = true;
    options.Providers.Add<BrotliCompressionProvider>();
    options.Providers.Add<GzipCompressionProvider>();
    options.MimeTypes = ["application/json", "text/javascript"];
});
builder.Services.Configure<BrotliCompressionProviderOptions>(options => options.Level = CompressionLevel.Optimal);
builder.Services.Configure<GzipCompressionProviderOptions>(options => options.Level = CompressionLevel.Optimal);
builder.Services.AddMemoryCache();
builder.Services.AddHttpClient(CbtCatalogCrawler.HttpClientName,
    client => CbtCatalogCrawler.ConfigureClient(client, TimeSpan.FromSeconds(3)))
    .ConfigurePrimaryHttpMessageHandler(CbtCatalogCrawler.CreateHandler);
builder.Services.AddSingleton(services => new CbtQuestionLookup(examCatalog, builder.Configuration["CBT_LIVE_SOURCES_JSON"],
    services.GetRequiredService<IHttpClientFactory>(),
    services.GetRequiredService<Microsoft.Extensions.Caching.Memory.IMemoryCache>(),
    services.GetRequiredService<ILogger<CbtQuestionLookup>>()));
builder.Services.AddHttpClient<AiService>(client => client.Timeout = TimeSpan.FromSeconds(60));
builder.Services.AddRateLimiter(options => {
    options.RejectionStatusCode = 429;
    options.OnRejected = async (context, ct) => {
        context.HttpContext.Response.StatusCode = 429;
        await context.HttpContext.Response.WriteAsJsonAsync(new { error = "요청이 많아요. 잠시 후 다시 시도해 주세요.", code = "over_request_rate_limit" }, ct);
    };
    // A server-wide bound prevents password hashing / AI fan-out from exhausting a small instance.
    options.AddConcurrencyLimiter("ai", x => { x.PermitLimit = 4; x.QueueLimit = 0; });
});
var app = builder.Build();
app.UseRouting();
app.Use(async (ctx, next) => {
    ctx.Response.Headers.CacheControl = "no-store";
    ctx.Response.Headers.XContentTypeOptions = "nosniff";
    ctx.Response.Headers["Referrer-Policy"] = "strict-origin-when-cross-origin";
    ctx.Response.Headers.ContentSecurityPolicy = "default-src 'self'; connect-src 'self' https://mwkkfscqeedodbihzhnh.supabase.co; script-src 'self'; style-src 'unsafe-inline'; img-src 'self' blob: https://img.comcbt.com https://img.gichulkok.com; frame-src blob:; base-uri 'none'; object-src 'none'; form-action 'self'; frame-ancestors 'none'";
    try {
        if (ctx.Request.Path.StartsWithSegments("/api") && !HttpMethods.IsGet(ctx.Request.Method) && !HttpMethods.IsHead(ctx.Request.Method)) {
            var origin = builder.Configuration["PUBLIC_ORIGIN"] ?? builder.Configuration["RENDER_EXTERNAL_URL"] ?? $"{ctx.Request.Scheme}://{ctx.Request.Host}";
            var allowedOrigins = new[] {origin.TrimEnd('/'), "https://jeongcheogi-study.onrender.com"};
            if (!allowedOrigins.Contains(ctx.Request.Headers.Origin.ToString(), StringComparer.OrdinalIgnoreCase))
                throw new ApiError(403, "이 사이트에서 다시 시도해 주세요.", "invalid_origin");
        }
        await next();
    }
    catch (ApiError e) { if (!ctx.Response.HasStarted) { ctx.Response.StatusCode = e.Status; await ctx.Response.WriteAsJsonAsync(new { error = e.Message, code = e.Code }); } }
    catch (OperationCanceledException) when (ctx.RequestAborted.IsCancellationRequested) { }
    catch (Exception e) {
        app.Logger.LogWarning("Request failed ({Kind})", e.GetType().Name);
        if (!ctx.Response.HasStarted) { ctx.Response.StatusCode = 503; await ctx.Response.WriteAsJsonAsync(new { error = "서버 연결을 확인하고 있어요. 잠시 후 다시 시도해 주세요.", code = "service_unavailable" }); }
    }
});
// No user-supplied or AI content enters the compression branch, including HTTPS.
app.UseWhen(ctx => ctx.GetEndpoint()?.Metadata.GetMetadata<PublicAssetEndpoint>() is not null
    && (HttpMethods.IsGet(ctx.Request.Method) || HttpMethods.IsHead(ctx.Request.Method)),
    branch => branch.UseResponseCompression());
app.UseRateLimiter();
app.MapGet("/", (ClientAssets assets) => Results.Content(assets.Html, "text/html; charset=utf-8"));
app.MapMethods("/app.js", [HttpMethods.Get, HttpMethods.Head], (ClientAssets assets) => assets.ScriptResponse)
    .WithMetadata(PublicAssetEndpoint.Instance);
app.MapGet("/healthz", () => Results.Text("ok"));
app.MapGet("/api/catalog", (CbtQuestionLookup lookup) => Results.Json(new
{
    database = "SQLite",
    packagedDatabase = examCatalog.PackagedDatabase,
    total = examCatalog.Rounds.Count,
    questionCount = examCatalog.QuestionCount,
    originalPracticeCount = examCatalog.PracticeQuestions.Count,
    liveQuestionCount = lookup.ConfiguredQuestionCount,
    rounds = examCatalog.Rounds
}));
app.MapMethods("/api/practice/{roundId}", [HttpMethods.Get, HttpMethods.Head], (string roundId, ClientAssets assets) =>
{
    return assets.FindPractice(roundId) is { } response ? (IResult)response : Results.NotFound();
}).WithMetadata(PublicAssetEndpoint.Instance);
app.MapGet("/api/catalog/cbt/{examRef:int}/{number:int}", async (int examRef, int number,
    CbtQuestionLookup lookup, CancellationToken cancellationToken) =>
{
    var result = await lookup.LookupAsync(examRef, number, cancellationToken);
    if (result.Question is { } question)
        return Results.Ok(question);
    return result.Unavailable ? Results.StatusCode(StatusCodes.Status503ServiceUnavailable) : Results.NotFound();
});
app.MapGet("/api/tutor", (AiService ai) => Results.Json(new { enabled = ai.Enabled, provider = "gemini", label = "Gemini" }));
app.MapPost("/api/tutor", (HttpContext ctx, AiService ai) => ai.Tutor(ctx)).RequireRateLimiting("ai");
app.MapPost("/api/import", (HttpContext ctx, AiService ai) => ai.Extract(ctx)).RequireRateLimiting("ai");
await app.RunAsync();
