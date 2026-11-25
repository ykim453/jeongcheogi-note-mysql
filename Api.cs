using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;

public sealed class ApiError(int status, string message, string code = "request_failed") : Exception(message)
{
    public int Status { get; } = status;
    public string Code { get; } = code;
}
public static class Api
{
    public static byte[] Hash(string value) => SHA256.HashData(Encoding.UTF8.GetBytes(value));
    public static string Text(JsonNode? node, int max = int.MaxValue)
    {
        var value = node is JsonValue v && v.TryGetValue<string>(out var s) ? s.Trim() : "";
        return value[..Math.Min(value.Length, max)];
    }
    public static int? Number(JsonNode? node) => node is JsonValue v && v.TryGetValue<int>(out var n) ? n : null;
    public static async Task<byte[]> Body(HttpRequest request, int limit)
    {
        if (request.ContentLength > limit) throw new ApiError(413, "파일이나 입력 내용이 너무 커요.");
        using var buffer = new MemoryStream();
        var bytes = new byte[16384];
        while (true)
        {
            var count = await request.Body.ReadAsync(bytes, request.HttpContext.RequestAborted);
            if (count == 0) break;
            if (buffer.Length + count > limit) throw new ApiError(413, "파일이나 입력 내용이 너무 커요.");
            buffer.Write(bytes, 0, count);
        }
        return buffer.ToArray();
    }
    public static async Task<JsonObject> Json(HttpRequest request, int limit)
    {
        if (!(request.ContentType?.StartsWith("application/json", StringComparison.OrdinalIgnoreCase) ?? false))
            throw new ApiError(415, "요청 형식이 올바르지 않아요.");
        try { return JsonNode.Parse(await Body(request, limit)) as JsonObject ?? throw new ApiError(400, "입력을 확인해 주세요."); }
        catch (System.Text.Json.JsonException) { throw new ApiError(400, "입력을 확인해 주세요."); }
    }
    public static string NormalizeId(string value)
    {
        var id = value.Normalize(NormalizationForm.FormKC).Trim().ToLowerInvariant();
        if (id.Length == 0) throw new ApiError(400, "아이디를 입력해 주세요.", "invalid_account_id");
        return id;
    }
    public static JsonObject EmptyNotebook() => new() { ["bank"] = new JsonObject(), ["records"] = new JsonObject(), ["studyHistory"] = new JsonObject() };
    public static string Notebook(JsonNode? node)
    {
        if (node is not JsonObject o || o["bank"] is not JsonObject || o["records"] is not JsonObject || o["studyHistory"] is not JsonObject)
            throw new ApiError(400, "학습 기록 형식이 올바르지 않아요.");
        var value = o.ToJsonString();
        if (Encoding.UTF8.GetByteCount(value) > 5_242_880) throw new ApiError(413, "학습 기록 저장 용량을 초과했어요.");
        return value;
    }
    public static bool ValidDocument(byte[] bytes, string mime) => mime switch
    {
        "application/pdf" => bytes.AsSpan().StartsWith("%PDF-"u8),
        "image/png" => bytes.AsSpan().StartsWith(new byte[] {137,80,78,71,13,10,26,10}),
        "image/jpeg" => bytes.AsSpan().StartsWith(new byte[] {255,216,255}),
        "image/webp" => bytes.Length >= 12 && bytes.AsSpan(0,4).SequenceEqual("RIFF"u8) && bytes.AsSpan(8,4).SequenceEqual("WEBP"u8),
        _ => false
    };
}
