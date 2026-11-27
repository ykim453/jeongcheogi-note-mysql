using Microsoft.Data.Sqlite;

public sealed class ExamCatalog
{
    private const string DatabaseName = "exam-catalog.sqlite3";
    public IReadOnlyList<ExamRound> Rounds { get; }
    public bool PackagedDatabase { get; }

    public ExamCatalog(string root)
    {
        var database = Path.Combine(root, "Database", DatabaseName);
        PackagedDatabase = File.Exists(database);
        using var connection = Open(PackagedDatabase ? database : ":memory:",
            PackagedDatabase ? SqliteOpenMode.ReadOnly : SqliteOpenMode.Memory);
        if (!PackagedDatabase)
            ApplySeed(connection, root);

        using var query = connection.CreateCommand();
        query.CommandText = "SELECT year, round, title, exam_date, cbt_ref FROM exam_round ORDER BY year DESC, round DESC";
        using var reader = query.ExecuteReader();
        var rounds = new List<ExamRound>();
        while (reader.Read())
        {
            var year = reader.GetInt32(0);
            var round = reader.GetInt32(1);
            var kokRound = FormattableString.Invariant($"{year}-{round}");
            var id = FormattableString.Invariant($"{year}-{(year == 2020 && round == 1 ? 12 : round):00}");
            int? cbtRef = reader.IsDBNull(4) ? null : reader.GetInt32(4);
            var kind = year > 2022 || (year == 2022 && round == 3) ? "reconstructed" : "past";
            rounds.Add(new ExamRound(id, year, kokRound, reader.GetString(2), reader.GetString(3), cbtRef, kind,
                $"https://gichulkok.com/jeongbo-cheori-gisa/{kokRound}",
                cbtRef is int reference ? FormattableString.Invariant($"https://www.comcbt.com/cbt/page/{reference}/") : null));
        }

        if (rounds.Count == 0)
            throw new InvalidOperationException("The exam catalog is empty.");

        Rounds = rounds.AsReadOnly();
    }

    public static void CreatePackagedDatabase(string root)
    {
        var database = Path.Combine(root, "Database", DatabaseName);
        var buildFile = database + ".building";
        File.Delete(buildFile);
        try
        {
            using (var connection = Open(buildFile, SqliteOpenMode.ReadWriteCreate))
                ApplySeed(connection, root);
            File.Move(buildFile, database, overwrite: true);
        }
        finally
        {
            File.Delete(buildFile);
        }
    }

    private static SqliteConnection Open(string source, SqliteOpenMode mode)
    {
        var connection = new SqliteConnection(new SqliteConnectionStringBuilder
        {
            DataSource = source,
            Mode = mode,
            Pooling = false
        }.ToString());
        try
        {
            connection.Open();
            return connection;
        }
        catch
        {
            connection.Dispose();
            throw;
        }
    }

    private static void ApplySeed(SqliteConnection connection, string root)
    {
        using var transaction = connection.BeginTransaction();
        using var command = connection.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = File.ReadAllText(Path.Combine(root, "Database", "exam-catalog.sql"));
        command.ExecuteNonQuery();
        transaction.Commit();
    }
}

public sealed record ExamRound(string Id, int Year, string KokRound, string Title, string Date, int? Ref, string Kind,
    string Url, string? CbtUrl);
