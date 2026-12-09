using System.Security.Cryptography;

/// <summary>Public, startup-built bytes with content-based caching and revalidation.</summary>
public sealed class PublicAssetResponse(byte[] content, string contentType, string version) : IResult
{
    public string Version { get; } = version;
    // Compression changes representation bytes, so use a weak validator for the
    // shared semantic content rather than one strong ETag for every encoding.
    private readonly string _entityTag = $"W/\"{ContentHash(content)}\"";

    public static string ContentHash(ReadOnlySpan<byte> content) => Convert.ToHexStringLower(SHA256.HashData(content));

    public async Task ExecuteAsync(HttpContext context)
    {
        var response = context.Response;
        var exactVersion = context.Request.Query.TryGetValue("v", out var requestedVersions)
            && requestedVersions.Count == 1
            && string.Equals(requestedVersions[0], Version, StringComparison.Ordinal);
        response.Headers.CacheControl = exactVersion
            ? "public, max-age=31536000, immutable"
            : "public, no-cache";
        response.Headers.ETag = _entityTag;
        response.Headers.Vary = "Accept-Encoding";

        var unchanged = context.Request.Headers.IfNoneMatch.Any(value => value is not null
            && value.Split(',').Any(tag => tag.Trim() is var candidate
                && (candidate == "*" || candidate == _entityTag || candidate == _entityTag[2..])));
        if (unchanged)
        {
            response.StatusCode = StatusCodes.Status304NotModified;
            return;
        }

        response.ContentType = contentType;
        response.ContentLength = content.Length;
        if (!HttpMethods.IsHead(context.Request.Method))
            await response.Body.WriteAsync(content, context.RequestAborted);
    }
}

/// <summary>Only explicitly marked public endpoints may use response compression.</summary>
public sealed class PublicAssetEndpoint
{
    public static PublicAssetEndpoint Instance { get; } = new();
    private PublicAssetEndpoint() { }
}
