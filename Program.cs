using System.Text.Json.Nodes;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;

var builder = WebApplication.CreateBuilder(args);
builder.Configuration.AddJsonFile("appsettings.Local.json", optional: true, reloadOnChange: false).AddEnvironmentVariables();
if (int.TryParse(Environment.GetEnvironmentVariable("PORT"), out var port)) builder.WebHost.UseUrls($"http://0.0.0.0:{port}");
builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = 11_000_000);
builder.Services.AddSingleton<NotebookDatabase>();
builder.Services.AddSingleton<AccountService>();
builder.Services.AddSingleton(new ClientAssets(builder.Environment.ContentRootPath));
builder.Services.AddHostedService<DatabaseInitializer>();
builder.Services.AddHttpClient<AiService>(client => client.Timeout = TimeSpan.FromSeconds(60));
builder.Services.AddRateLimiter(options => {
    options.RejectionStatusCode = 429;
    options.OnRejected = async (context, ct) => {
        context.HttpContext.Response.StatusCode = 429;
        await context.HttpContext.Response.WriteAsJsonAsync(new { error = "요청이 많아요. 잠시 후 다시 시도해 주세요.", code = "over_request_rate_limit" }, ct);
    };
    // A server-wide bound prevents password hashing / AI fan-out from exhausting a small instance.
    options.AddFixedWindowLimiter("auth", x => { x.PermitLimit = 40; x.Window = TimeSpan.FromMinutes(1); x.QueueLimit = 0; });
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
app.MapGet("/", (ClientAssets assets) => Results.Content(assets.Html, "text/html; charset=utf-8"));
app.MapGet("/app.js", (ClientAssets assets) => Results.Content(assets.Script, "text/javascript; charset=utf-8"));
app.MapGet("/healthz", () => Results.Text("ok"));
app.MapGet("/readyz", async (NotebookDatabase db, CancellationToken ct) => { await db.Ping(ct); return Results.Text("ok"); });
app.MapGet("/api/account-config", (NotebookDatabase db) => Results.Json(new { enabled = db.Ready, provider = "mysql" }));
app.MapGet("/api/auth/session", async (HttpContext ctx, AccountService auth) => { var member = await auth.Current(ctx); return Results.Json(new { user = member is null ? null : AccountService.User(member) }); });
app.MapPost("/api/auth/signup", (HttpContext ctx, AccountService auth) => auth.Authenticate(ctx, true)).RequireRateLimiting("auth");
app.MapPost("/api/auth/login", (HttpContext ctx, AccountService auth) => auth.Authenticate(ctx, false)).RequireRateLimiting("auth");
app.MapPost("/api/auth/logout", (HttpContext ctx, AccountService auth) => auth.Logout(ctx));
app.MapGet("/api/notebook", async (HttpContext ctx, AccountService auth, NotebookDatabase db) => {
    var member = await auth.Require(ctx); return Results.Json(await db.GetNotebook(member.Id, ctx.RequestAborted));
});
app.MapPut("/api/notebook", async (HttpContext ctx, AccountService auth, NotebookDatabase db) => {
    var member = await auth.Require(ctx); var body = await Api.Json(ctx.Request, 5_300_000);
    if (body["expectedRevision"] is not JsonValue n || !n.TryGetValue<long>(out var revision) || revision < 0) throw new ApiError(400, "학습 기록 버전을 확인해 주세요.");
    return Results.Json(await db.SaveNotebook(member.Id, revision, Api.Text(body["expectedGeneration"]), body["payload"], ctx.RequestAborted));
});
app.MapPost("/api/notebook/reset", async (HttpContext ctx, AccountService auth, NotebookDatabase db) => {
    var member = await auth.Require(ctx); return Results.Json(await db.ResetNotebook(member.Id, ctx.RequestAborted));
});
app.MapPut("/api/documents/{id}", async (string id, HttpContext ctx, AccountService auth, NotebookDatabase db) => {
    var member = await auth.Require(ctx); var body = await Api.Body(ctx.Request, 8_000_000);
    await db.SaveDocument(member.Id, id, ctx.Request.ContentType ?? "", body, ctx.RequestAborted); return Results.Json(new { ok = true });
});
app.MapGet("/api/documents/{id}", async (string id, HttpContext ctx, AccountService auth, NotebookDatabase db) => {
    var member = await auth.Require(ctx); var file = await db.GetDocument(member.Id, id, ctx.RequestAborted);
    return Results.File(file.Body, file.Mime, enableRangeProcessing: false);
});
app.MapGet("/api/tutor", (AiService ai) => Results.Json(new { enabled = ai.Enabled, provider = "gemini", label = "Gemini" }));
app.MapPost("/api/tutor", (HttpContext ctx, AiService ai) => ai.Tutor(ctx)).RequireRateLimiting("ai");
app.MapPost("/api/import", (HttpContext ctx, AiService ai) => ai.Extract(ctx)).RequireRateLimiting("ai");
await app.RunAsync();
