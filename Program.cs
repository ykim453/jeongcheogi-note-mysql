using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;

if (args is ["--seed-catalog"])
{
    ExamCatalog.CreatePackagedDatabase(AppContext.BaseDirectory);
    return;
}

if (args is ["--crawl-cbt", var manifestPath])
{
    using var handler = new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false };
    using var client = new HttpClient(handler)
    {
        Timeout = TimeSpan.FromSeconds(20),
        MaxResponseContentBufferSize = 2 * 1024 * 1024
    };
    client.DefaultRequestHeaders.UserAgent.ParseAdd("JeongcheogiNote-Catalog/1.0");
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
app.Use(async (ctx, next) => {
    ctx.Response.Headers.CacheControl = "no-store";
    ctx.Response.Headers.XContentTypeOptions = "nosniff";
    ctx.Response.Headers["Referrer-Policy"] = "strict-origin-when-cross-origin";
    ctx.Response.Headers.ContentSecurityPolicy = "default-src 'self'; connect-src 'self'; script-src 'self'; style-src 'unsafe-inline'; img-src 'self' blob: https://img.comcbt.com https://img.gichulkok.com; frame-src blob:; base-uri 'none'; object-src 'none'; form-action 'self'; frame-ancestors 'none'";
    try {
        if (ctx.Request.Path.StartsWithSegments("/api") && !HttpMethods.IsGet(ctx.Request.Method) && !HttpMethods.IsHead(ctx.Request.Method)) {
            var origin = builder.Configuration["PUBLIC_ORIGIN"] ?? builder.Configuration["RENDER_EXTERNAL_URL"] ?? $"{ctx.Request.Scheme}://{ctx.Request.Host}";
            if (!string.Equals(ctx.Request.Headers.Origin.ToString(), origin.TrimEnd('/'), StringComparison.OrdinalIgnoreCase))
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
app.UseRateLimiter();
app.MapGet("/extension.zip", () => Results.File(ExtensionPackage.Create(builder.Environment.ContentRootPath), "application/zip", "jeongcheogi-extension.zip"));
app.MapGet("/", (ClientAssets assets) => Results.Content(assets.Html, "text/html; charset=utf-8"));
app.MapGet("/app.js", (ClientAssets assets) => Results.Content(assets.Script, "text/javascript; charset=utf-8"));
app.MapGet("/healthz", () => Results.Text("ok"));
app.MapGet("/api/catalog", () => Results.Json(new
{
    database = "SQLite",
    packagedDatabase = examCatalog.PackagedDatabase,
    total = examCatalog.Rounds.Count,
    questionCount = examCatalog.QuestionCount,
    rounds = examCatalog.Rounds
}));
app.MapGet("/api/catalog/cbt/{examRef:int}/{number:int}", (int examRef, int number) =>
    examCatalog.FindQuestion(examRef, number) is { } question ? Results.Ok(question) : Results.NotFound());
app.MapGet("/api/tutor", (AiService ai) => Results.Json(new { enabled = ai.Enabled, provider = "gemini", label = "Gemini" }));
app.MapPost("/api/tutor", (HttpContext ctx, AiService ai) => ai.Tutor(ctx)).RequireRateLimiting("ai");
app.MapPost("/api/import", (HttpContext ctx, AiService ai) => ai.Extract(ctx)).RequireRateLimiting("ai");
await app.RunAsync();
