using MySqlConnector;
using System.Text.Json.Nodes;

public sealed record Member(string Id, string Username);
public sealed class NotebookDatabase(IConfiguration config, IWebHostEnvironment environment)
{
    public volatile bool Ready;
    public bool Configured => !string.IsNullOrWhiteSpace(config.GetConnectionString("MySql")) || !string.IsNullOrWhiteSpace(config["MYSQL_HOST"]);
    string ConnectionString()
    {
        if (!string.IsNullOrWhiteSpace(config.GetConnectionString("MySql"))) return config.GetConnectionString("MySql")!;
        if (!Configured) throw new ApiError(503, "데이터베이스 연결을 준비하고 있어요.");
        var builder = new MySqlConnectionStringBuilder {
            Server = config["MYSQL_HOST"], Port = uint.TryParse(config["MYSQL_PORT"], out var port) ? port : 3306,
            Database = config["MYSQL_DATABASE"] ?? "jeongcheogi_note", UserID = config["MYSQL_USER"], Password = config["MYSQL_PASSWORD"],
            ConnectionTimeout = 8, DefaultCommandTimeout = 15, MaximumPoolSize = 10, MinimumPoolSize = 0,
            SslMode = config["MYSQL_SSL_MODE"] == "None" ? MySqlSslMode.None : MySqlSslMode.VerifyFull
        };
        if (!string.IsNullOrEmpty(config["MYSQL_SSL_CA"])) builder.SslCa = config["MYSQL_SSL_CA"];
        return builder.ConnectionString;
    }
    public async Task<MySqlConnection> Open(CancellationToken ct = default)
    {
        var options = new MySqlConnectionStringBuilder(ConnectionString()) { GuidFormat = MySqlGuidFormat.None };
        var connection = new MySqlConnection(options.ConnectionString);
        try { await connection.OpenAsync(ct); return connection; }
        catch { await connection.DisposeAsync(); throw; }
    }
    public static MySqlCommand Command(MySqlConnection c, string sql, MySqlTransaction? tx = null, params (string, object?)[] values)
    {
        var cmd = new MySqlCommand(sql, c, tx);
        foreach (var (name, value) in values) cmd.Parameters.AddWithValue(name, value ?? DBNull.Value);
        return cmd;
    }
    public async Task Initialize(CancellationToken ct)
    {
        await using var c = await Open(ct);
        foreach (var sql in File.ReadAllText(Path.Combine(environment.ContentRootPath, "Database/schema.sql")).Split(';', StringSplitOptions.RemoveEmptyEntries))
        { if (string.IsNullOrWhiteSpace(sql)) continue; await using var cmd = Command(c, sql); await cmd.ExecuteNonQueryAsync(ct); }
        Ready = true;
    }
    public async Task Ping(CancellationToken ct)
    {
        await using var c = await Open(ct); await using var cmd = Command(c, "SELECT 1 FROM notebooks LIMIT 1"); await cmd.ExecuteScalarAsync(ct);
    }
    public async Task<(Member Member, string Hash)?> FindMember(string username, CancellationToken ct)
    {
        await using var c = await Open(ct);
        await using var cmd = Command(c, "SELECT id,username,password_hash FROM users WHERE username_hash=@hash", null, ("hash", Api.Hash(username)));
        await using var r = await cmd.ExecuteReaderAsync(ct);
        return await r.ReadAsync(ct) ? (new Member(r.GetString(0), r.GetString(1)), r.GetString(2)) : null;
    }
    public async Task<Member> CreateMember(string username, string passwordHash, CancellationToken ct)
    {
        var member = new Member(Guid.NewGuid().ToString(), username);
        await using var c = await Open(ct); await using var tx = await c.BeginTransactionAsync(ct);
        await using var cmd = Command(c, "INSERT INTO users(id,username_hash,username,password_hash) VALUES(@id,@hash,@name,@password)", tx,
            ("id", member.Id), ("hash", Api.Hash(username)), ("name", username), ("password", passwordHash));
        try { await cmd.ExecuteNonQueryAsync(ct); }
        catch (MySqlException e) when (e.Number == 1062) { throw new ApiError(409, "이미 사용 중인 아이디예요.", "user_already_exists"); }
        await using var notebook = Command(c, "INSERT INTO notebooks(user_id,payload,generation) VALUES(@id,@payload,@generation)", tx,
            ("id", member.Id), ("payload", Api.EmptyNotebook().ToJsonString()), ("generation", Guid.NewGuid().ToString()));
        await notebook.ExecuteNonQueryAsync(ct); await tx.CommitAsync(ct); return member;
    }
    public async Task CreateSession(Member member, string token, CancellationToken ct)
    {
        await using var c = await Open(ct);
        await using var cleanup = Command(c, "DELETE FROM sessions WHERE expires_at < UTC_TIMESTAMP() LIMIT 1000"); await cleanup.ExecuteNonQueryAsync(ct);
        await using var cmd = Command(c, "INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(@hash,@id,@expires)", null,
            ("hash", Api.Hash(token)), ("id", member.Id), ("expires", DateTime.UtcNow.AddDays(30))); await cmd.ExecuteNonQueryAsync(ct);
    }
    public async Task<Member?> SessionMember(string token, CancellationToken ct)
    {
        await using var c = await Open(ct);
        await using var cmd = Command(c, "SELECT u.id,u.username FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=@hash AND s.expires_at>UTC_TIMESTAMP()", null, ("hash", Api.Hash(token)));
        await using var r = await cmd.ExecuteReaderAsync(ct); return await r.ReadAsync(ct) ? new Member(r.GetString(0), r.GetString(1)) : null;
    }
    public async Task EndSession(string token, CancellationToken ct)
    {
        await using var c = await Open(ct); await using var cmd = Command(c, "DELETE FROM sessions WHERE token_hash=@hash", null, ("hash", Api.Hash(token))); await cmd.ExecuteNonQueryAsync(ct);
    }
    static async Task<JsonObject> ReadNotebook(MySqlConnection c, string id, MySqlTransaction? tx, CancellationToken ct)
    {
        await using var cmd = Command(c, "SELECT payload,revision,generation FROM notebooks WHERE user_id=@id" + (tx is null ? "" : " FOR UPDATE"), tx, ("id", id));
        await using var r = await cmd.ExecuteReaderAsync(ct);
        if (!await r.ReadAsync(ct)) throw new ApiError(404, "계정의 학습 기록을 찾지 못했어요.");
        return new JsonObject { ["payload"] = JsonNode.Parse(r.GetString(0)), ["revision"] = r.GetInt64(1), ["generation"] = r.GetString(2) };
    }
    public async Task<JsonObject> GetNotebook(string id, CancellationToken ct)
    { await using var c = await Open(ct); return await ReadNotebook(c, id, null, ct); }
    public async Task<JsonObject> SaveNotebook(string id, long revision, string generation, JsonNode? payload, CancellationToken ct)
    {
        var json = Api.Notebook(payload);
        await using var c = await Open(ct); await using var tx = await c.BeginTransactionAsync(ct);
        var row = await ReadNotebook(c, id, tx, ct);
        if (row["revision"]!.GetValue<long>() != revision || row["generation"]!.GetValue<string>() != generation)
        { row["saved"] = false; await tx.CommitAsync(ct); return row; }
        await using var cmd = Command(c, "UPDATE notebooks SET payload=@payload,revision=revision+1,updated_at=UTC_TIMESTAMP(6) WHERE user_id=@id", tx, ("payload", json), ("id", id));
        await cmd.ExecuteNonQueryAsync(ct); row = await ReadNotebook(c, id, tx, ct); row["saved"] = true; await tx.CommitAsync(ct); return row;
    }
    public async Task<JsonObject> ResetNotebook(string id, CancellationToken ct)
    {
        await using var c = await Open(ct); await using var tx = await c.BeginTransactionAsync(ct);
        await ReadNotebook(c, id, tx, ct);
        await using var cmd = Command(c, "UPDATE notebooks SET payload=@payload,revision=revision+1,generation=@generation,updated_at=UTC_TIMESTAMP(6) WHERE user_id=@id", tx,
            ("payload", Api.EmptyNotebook().ToJsonString()), ("generation", Guid.NewGuid().ToString()), ("id", id));
        await cmd.ExecuteNonQueryAsync(ct); var row = await ReadNotebook(c, id, tx, ct); await tx.CommitAsync(ct); return row;
    }
    public async Task SaveDocument(string id, string docId, string mime, byte[] body, CancellationToken ct)
    {
        if (docId.Length is 0 or > 200 || !Api.ValidDocument(body, mime) || body.Length > 8_000_000)
            throw new ApiError(400, "8MB 이하의 PDF·PNG·JPG·WEBP 원본을 선택해 주세요.");
        await using var c = await Open(ct); await using var tx = await c.BeginTransactionAsync(ct);
        await using var gate = Command(c, "SELECT id FROM users WHERE id=@id FOR UPDATE", tx, ("id", id)); await gate.ExecuteScalarAsync(ct);
        await using var quota = Command(c, "SELECT COALESCE(SUM(byte_size),0) FROM documents WHERE user_id=@id AND document_hash<>@hash", tx, ("id", id), ("hash", Api.Hash(docId)));
        if (Convert.ToInt64(await quota.ExecuteScalarAsync(ct)) + body.Length > 100_000_000) throw new ApiError(413, "계정의 원본 파일 저장 한도(100MB)에 도달했어요.");
        await using var cmd = Command(c, "INSERT INTO documents(user_id,document_hash,content_type,body,byte_size) VALUES(@id,@hash,@mime,@body,@size) ON DUPLICATE KEY UPDATE content_type=@mime,body=@body,byte_size=@size,updated_at=UTC_TIMESTAMP(6)", tx,
            ("id", id), ("hash", Api.Hash(docId)), ("mime", mime), ("body", body), ("size", body.Length));
        await cmd.ExecuteNonQueryAsync(ct); await tx.CommitAsync(ct);
    }
    public async Task<(string Mime, byte[] Body)> GetDocument(string id, string docId, CancellationToken ct)
    {
        await using var c = await Open(ct); await using var cmd = Command(c, "SELECT content_type,body FROM documents WHERE user_id=@id AND document_hash=@hash", null, ("id", id), ("hash", Api.Hash(docId)));
        await using var r = await cmd.ExecuteReaderAsync(ct); if (!await r.ReadAsync(ct)) throw new ApiError(404, "첨부 원본을 찾지 못했어요.");
        return (r.GetString(0), (byte[])r.GetValue(1));
    }
}
public sealed class DatabaseInitializer(NotebookDatabase db, ILogger<DatabaseInitializer> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!db.Configured) { log.LogWarning("MySQL is not configured. Account features are unavailable."); return; }
        while (!stoppingToken.IsCancellationRequested)
        {
            try { await db.Initialize(stoppingToken); log.LogInformation("MySQL schema ready."); return; }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { return; }
            catch { log.LogWarning("MySQL initialization unavailable; retrying in 15 seconds."); }
            await Task.Delay(TimeSpan.FromSeconds(15), stoppingToken);
        }
    }
}
