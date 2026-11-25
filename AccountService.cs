using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.Options;
using System.Security.Cryptography;

public sealed class AccountService(NotebookDatabase db, IWebHostEnvironment environment)
{
    const string Cookie = "jeongcheogi_session";
    readonly PasswordHasher<string> hasher = new(Options.Create(new PasswordHasherOptions { IterationCount = 210_000 }));
    readonly SemaphoreSlim hashGate = new(4);
    readonly string dummyHash = new PasswordHasher<string>(Options.Create(new PasswordHasherOptions { IterationCount = 210_000 })).HashPassword("dummy", Convert.ToHexString(RandomNumberGenerator.GetBytes(32)));
    public static object User(Member m) => new { id = m.Id, user_metadata = new { username = m.Username } };
    CookieOptions CookieSettings() => new() { HttpOnly = true, Secure = !environment.IsDevelopment(), SameSite = SameSiteMode.Lax, Path = "/", IsEssential = true, MaxAge = TimeSpan.FromDays(30) };
    public async Task<Member?> Current(HttpContext ctx)
    {
        var token = ctx.Request.Cookies[Cookie];
        if (token?.Length != 43) return null;
        return await db.SessionMember(token, ctx.RequestAborted);
    }
    public async Task<Member> Require(HttpContext ctx)
    {
        var user = await Current(ctx) ?? throw new ApiError(401, "로그인이 필요해요.", "unauthenticated");
        if (ctx.Request.Headers["X-Account-Id"].ToString() != user.Id) throw new ApiError(409, "다른 탭에서 계정이 바뀌었어요. 새로고침해 주세요.", "account_changed");
        return user;
    }
    public async Task<IResult> Authenticate(HttpContext ctx, bool signup)
    {
        if (!db.Ready) throw new ApiError(503, "로그인 서버 연결을 확인하고 있어요. 잠시 후 다시 시도해 주세요.");
        var body = await Api.Json(ctx.Request, 65_536);
        var username = Api.NormalizeId(Api.Text(body["username"]));
        string password;
        try { password = body["password"]?.GetValue<string>() ?? ""; } catch { throw new ApiError(400, "비밀번호를 입력해 주세요.", "empty_password"); }
        if (password.Length == 0) throw new ApiError(400, "비밀번호를 입력해 주세요.", "empty_password");
        Member user;
        if (!await hashGate.WaitAsync(TimeSpan.FromSeconds(2), ctx.RequestAborted)) throw new ApiError(429, "잠시 후 다시 시도해 주세요.", "over_request_rate_limit");
        try
        {
            if (signup) user = await db.CreateMember(username, hasher.HashPassword(username, password), ctx.RequestAborted);
            else
            {
                var found = await db.FindMember(username, ctx.RequestAborted);
                var valid = hasher.VerifyHashedPassword(username, found?.Hash ?? dummyHash, password);
                if (found is null || valid == PasswordVerificationResult.Failed) throw new ApiError(401, "아이디 또는 비밀번호를 확인해 주세요.", "invalid_credentials");
                user = found.Value.Member;
            }
        }
        finally { hashGate.Release(); }
        var token = WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));
        await db.CreateSession(user, token, ctx.RequestAborted);
        ctx.Response.Cookies.Append(Cookie, token, CookieSettings());
        return Results.Json(new { user = User(user) });
    }
    public async Task<IResult> Logout(HttpContext ctx)
    {
        var token = ctx.Request.Cookies[Cookie];
        if (token?.Length == 43) await db.EndSession(token, ctx.RequestAborted);
        ctx.Response.Cookies.Delete(Cookie, CookieSettings()); return Results.Json(new { ok = true });
    }
}
